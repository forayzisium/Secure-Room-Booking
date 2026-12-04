import type { BookingStatus, Prisma, PrismaClient } from "@prisma/client";
import { appendAuditLog, appendBookingAuditLog } from "./audit";
import { prisma } from "./prisma";
import { withBookingTx } from "./tx";

type DbClient = PrismaClient | Prisma.TransactionClient;

export const CHECKIN_GRACE_PERIOD_MS = 10 * 60 * 1000;
export const BLOCKING_STATUSES: BookingStatus[] = ["PENDING", "APPROVED"];
export const NON_BLOCKING_STATUSES: BookingStatus[] = [
  "REJECTED",
  "CANCELLED",
  "EXPIRED",
  "NO_SHOW",
];

const ALLOWED_TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  PENDING: ["APPROVED", "REJECTED", "CANCELLED", "EXPIRED"],
  APPROVED: ["CANCELLED", "EXPIRED", "NO_SHOW"],
  REJECTED: [],
  CANCELLED: [],
  EXPIRED: [],
  NO_SHOW: [],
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
    SELECT b."id", b."status", b."checkedIn", b."endAt", b."date", b."startTime", b."endTime",
           r."name" AS "roomName", u."email" AS "userEmail"
    FROM "Booking" b
    JOIN "Room" r ON r."id" = b."roomId"
    JOIN "User" u ON u."id" = b."userId"
    WHERE b."id" = ${bookingId}
    FOR UPDATE OF b
  `;

  const row = locked[0];
  if (!row) return false;
  if (!BLOCKING_STATUSES.includes(row.status)) return false;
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
    reason: "Reservation end time reached",
  });

  await appendAuditLog(
    tx,
    "BOOKING_EXPIRED",
    row.userEmail,
    `Expired ${row.roomName} (${row.date} ${row.startTime}-${row.endTime})`
  );

  return true;
}

async function markNoShowBookingInTx(
  tx: Prisma.TransactionClient,
  bookingId: string,
  nowUtc: Date
): Promise<boolean> {
  const locked = await tx.$queryRaw<
    Array<{
      id: string;
      status: BookingStatus;
      checkedIn: number | boolean;
      startAt: Date;
      date: string;
      startTime: string;
      endTime: string;
      roomName: string;
      userEmail: string;
    }>
  >`
    SELECT b."id", b."status", b."checkedIn", b."startAt", b."date", b."startTime", b."endTime",
           r."name" AS "roomName", u."email" AS "userEmail"
    FROM "Booking" b
    JOIN "Room" r ON r."id" = b."roomId"
    JOIN "User" u ON u."id" = b."userId"
    WHERE b."id" = ${bookingId}
    FOR UPDATE OF b
  `;

  const row = locked[0];
  if (!row) return false;
  if (row.status !== "APPROVED") return false;
  if (Boolean(row.checkedIn)) return false;

  const deadlineMs = new Date(row.startAt).getTime() + CHECKIN_GRACE_PERIOD_MS;
  if (nowUtc.getTime() < deadlineMs) return false;
  if (!canTransitionBookingStatus(row.status, "NO_SHOW")) return false;

  await tx.booking.update({
    where: { id: row.id },
    data: { status: "NO_SHOW" },
  });

  await appendBookingAuditLog(tx, {
    bookingId: row.id,
    actorId: null,
    actorEmail: "system@boshen.local",
    action: "BOOKING_NO_SHOW",
    fromStatus: row.status,
    toStatus: "NO_SHOW",
    reason: "Check-in grace period (10 minutes) expired without OTP check-in",
  });

  await appendAuditLog(
    tx,
    "BOOKING_NO_SHOW",
    row.userEmail,
    `No-show for ${row.roomName} (${row.date} ${row.startTime}-${row.endTime})`
  );

  return true;
}

export async function expireStaleBookings(
  db: DbClient = prisma,
  nowUtc: Date = new Date()
): Promise<number> {
  const isRootClient = "$transaction" in db;
  let updatedCount = 0;

  const noShowCutoff = new Date(nowUtc.getTime() - CHECKIN_GRACE_PERIOD_MS);
  const noShowCandidates = await db.booking.findMany({
    where: {
      status: "APPROVED",
      checkedIn: false,
      startAt: { lte: noShowCutoff },
    },
    select: { id: true },
    take: 100,
  });

  for (const item of noShowCandidates) {
    if (isRootClient) {
      const changed = await withBookingTx((tx) =>
        markNoShowBookingInTx(tx, item.id, nowUtc)
      );
      if (changed) updatedCount += 1;
    } else {
      const changed = await markNoShowBookingInTx(
        db as Prisma.TransactionClient,
        item.id,
        nowUtc
      );
      if (changed) updatedCount += 1;
    }
  }

  const candidates = await db.booking.findMany({
    where: {
      status: { in: BLOCKING_STATUSES },
      endAt: { lte: nowUtc },
    },
    select: { id: true },
    take: 100,
  });

  for (const item of candidates) {
    if (isRootClient) {
      const changed = await withBookingTx((tx) =>
        expireSingleBookingInTx(tx, item.id, nowUtc)
      );
      if (changed) updatedCount += 1;
    } else {
      const changed = await expireSingleBookingInTx(
        db as Prisma.TransactionClient,
        item.id,
        nowUtc
      );
      if (changed) updatedCount += 1;
    }
  }

  return updatedCount;
}

let schedulerRunning = false;

export function startExpirationScheduler(intervalMs = 15_000): () => void {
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

  void runSweep();
  const timer = setInterval(() => {
    void runSweep();
  }, intervalMs);

  if (typeof timer.unref === "function") {
    timer.unref();
  }

  return () => clearInterval(timer);
}
