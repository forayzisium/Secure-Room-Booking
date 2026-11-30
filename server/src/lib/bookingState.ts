import type { BookingStatus, Prisma, PrismaClient } from "@prisma/client";
import { appendAuditLog, appendBookingAuditLog } from "./audit";
import { prisma } from "./prisma";
import { withBookingTx } from "./tx";

type DbClient = PrismaClient | Prisma.TransactionClient;

export const BLOCKING_STATUSES: BookingStatus[] = ["PENDING", "APPROVED"];
export const NON_BLOCKING_STATUSES: BookingStatus[] = ["REJECTED", "CANCELLED", "EXPIRED"];

const ALLOWED_TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  PENDING: ["APPROVED", "REJECTED", "CANCELLED", "EXPIRED"],
  APPROVED: ["CANCELLED", "EXPIRED"],
  REJECTED: [],
  CANCELLED: [],
  EXPIRED: [],
};

export function canTransitionBookingStatus(
  from: BookingStatus,
  to: BookingStatus
): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

async function expireSingleBookingInTx(
  tx: Prisma.TransactionClient,
  bookingId: string,
  nowUtc: Date
): Promise<boolean> {
  const locked = await tx.$queryRaw<
    Array<{
      id: string;
      status: BookingStatus;
      checkedIn: number | boolean;
      endAt: Date;
      date: string;
      startTime: string;
      endTime: string;
      roomName: string;
      userEmail: string;
    }>
  >`
    SELECT b.id, b.status, b.checkedIn, b.endAt, b.date, b.startTime, b.endTime,
           r.name AS roomName, u.email AS userEmail
    FROM Booking b
    JOIN Room r ON r.id = b.roomId
    JOIN User u ON u.id = b.userId
    WHERE b.id = ${bookingId}
    FOR UPDATE
  `;

  const row = locked[0];
  if (!row) return false;
  if (!BLOCKING_STATUSES.includes(row.status)) return false;
  if (Boolean(row.checkedIn)) return false;
  if (new Date(row.endAt).getTime() > nowUtc.getTime()) return false;
  if (!canTransitionBookingStatus(row.status, "EXPIRED")) return false;

  await tx.booking.update({
    where: { id: row.id },
    data: { status: "EXPIRED" },
  });

  await appendBookingAuditLog(tx, {
    bookingId: row.id,
    actorId: null,
    actorEmail: "system@boshen.local",
    action: "BOOKING_EXPIRED",
    fromStatus: row.status,
    toStatus: "EXPIRED",
    reason: "Booking window elapsed without check-in/approval",
  });

  await appendAuditLog(
    tx,
    "BOOKING_EXPIRED",
    row.userEmail,
    `Expired ${row.roomName} (${row.date} ${row.startTime}-${row.endTime})`
  );

  return true;
}

export async function expireStaleBookings(
  db: DbClient = prisma,
  nowUtc: Date = new Date()
): Promise<number> {
  const candidates = await db.booking.findMany({
    where: {
      status: { in: BLOCKING_STATUSES },
      checkedIn: false,
      endAt: { lte: nowUtc },
    },
    select: { id: true },
    take: 100,
  });

  if (candidates.length === 0) return 0;

  let expiredCount = 0;
  const isRootClient = "$transaction" in db;

  for (const item of candidates) {
    if (isRootClient) {
      const changed = await withBookingTx((tx) =>
        expireSingleBookingInTx(tx, item.id, nowUtc)
      );
      if (changed) expiredCount += 1;
    } else {
      const changed = await expireSingleBookingInTx(
        db as Prisma.TransactionClient,
        item.id,
        nowUtc
      );
      if (changed) expiredCount += 1;
    }
  }

  return expiredCount;
}

let schedulerRunning = false;

export function startExpirationScheduler(intervalMs = 60_000): () => void {
  const runSweep = async () => {
    if (schedulerRunning) return;
    schedulerRunning = true;
    try {
      await expireStaleBookings(prisma);
    } catch (err) {
      console.error("Expiration scheduler error:", err);
    } finally {
      schedulerRunning = false;
    }
  };

  const timer = setInterval(() => {
    void runSweep();
  }, intervalMs);

  if (typeof timer.unref === "function") {
    timer.unref();
  }

  return () => clearInterval(timer);
}
