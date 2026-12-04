import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

export class TransactionRetryExhaustedError extends Error {
  constructor(message = "Database is busy due to concurrent requests. Please try again.") {
    super(message);
  }
}

function isRetryableTxError(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2034") return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("Deadlock found") ||
    msg.includes("deadlock detected") ||
    msg.includes("could not serialize access") ||
    msg.includes("Lock wait timeout exceeded") ||
    msg.includes("40001") ||
    msg.includes("40P01") ||
    msg.includes("1213") ||
    msg.includes("1205")
  );
}

export async function withBookingTx<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  maxAttempts = 3
): Promise<T> {
  let attempt = 0;
  while (true) {
    attempt += 1;
    try {
      return await prisma.$transaction(fn, {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        maxWait: 5000,
        timeout: 10000,
      });
    } catch (err) {
      if (!isRetryableTxError(err)) {
        throw err;
      }
      if (attempt >= maxAttempts) {
        throw new TransactionRetryExhaustedError();
      }
      const jitterMs = 30 + Math.floor(Math.random() * 50) * attempt;
      await new Promise((resolve) => setTimeout(resolve, jitterMs));
    }
  }
}
