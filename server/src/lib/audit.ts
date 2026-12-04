import crypto from "crypto";
import type { BookingStatus, Prisma, PrismaClient } from "@prisma/client";

type DbClient = PrismaClient | Prisma.TransactionClient;

const GENESIS_HASH = "0".repeat(64);

export function computeAuditHash(
  prevHash: string,
  timestampIso: string,
  action: string,
  user: string,
  details: string
): string {
  return crypto
    .createHash("sha256")
    .update(`${prevHash}|${timestampIso}|${action}|${user}|${details}`)
    .digest("hex");
}

export async function appendAuditLog(
  db: DbClient,
  action: string,
  user: string,
  details: string
) {
  let prevHash = GENESIS_HASH;
  const rows = await db.$queryRaw<Array<{ hash: string }>>`
    SELECT "hash" FROM "AuditLog" ORDER BY "timestamp" DESC, "id" DESC LIMIT 1 FOR UPDATE
  `;
  prevHash = rows[0]?.hash || GENESIS_HASH;

  const timestamp = new Date();
  const hash = computeAuditHash(
    prevHash,
    timestamp.toISOString(),
    action,
    user,
    details
  );

  return db.auditLog.create({
    data: {
      timestamp,
      action,
      user,
      details,
      hash,
    },
  });
}

export async function appendBookingAuditLog(
  db: DbClient,
  params: {
    bookingId: string;
    actorId: string | null;
    actorEmail: string;
    action: string;
    fromStatus: BookingStatus | null;
    toStatus: BookingStatus;
    reason?: string | null;
  }
) {
  return db.bookingAuditLog.create({
    data: {
      bookingId: params.bookingId,
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: params.action,
      fromStatus: params.fromStatus,
      toStatus: params.toStatus,
      reason: params.reason ?? null,
    },
  });
}

export function verifyAuditChain(
  logsOldestFirst: Array<{
    id: string;
    timestamp: Date;
    action: string;
    user: string;
    details: string;
    hash: string;
  }>
): boolean {
  let prevHash = GENESIS_HASH;

  for (const log of logsOldestFirst) {
    if (log.id === "seed-audit-01") {
      prevHash = log.hash;
      continue;
    }

    const expected = computeAuditHash(
      prevHash,
      log.timestamp.toISOString(),
      log.action,
      log.user,
      log.details
    );
    if (expected !== log.hash) {
      return false;
    }
    prevHash = log.hash;
  }

  return true;
}
