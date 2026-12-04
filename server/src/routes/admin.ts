import crypto from "crypto";
import bcrypt from "bcryptjs";
import { Router } from "express";
import type { Request, Response } from "express";
import type { BookingStatus } from "@prisma/client";
import {
  appendAuditLog,
  appendBookingAuditLog,
  verifyAuditChain,
} from "../lib/audit";
import {
  canTransitionBookingStatus,
  expireStaleBookings,
} from "../lib/bookingState";
import {
  getMailerConfigError,
  isMailerConfigured,
  sendBookingStatusNotification,
} from "../lib/mailer";
import { prisma } from "../lib/prisma";
import { TransactionRetryExhaustedError, withBookingTx } from "../lib/tx";
import { requireAdmin, verifyToken } from "../middleware/auth";
import { createRateLimiter } from "../middleware/rateLimit";

const adminResetLimiter = createRateLimiter(20, 15 * 60 * 1000);

function generateSecureTemporaryPassword(length = 14): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const special = "!@#$%^&*-_";
  const all = upper + lower + digits + special;

  const chars: string[] = [
    upper[crypto.randomInt(0, upper.length)]!,
    lower[crypto.randomInt(0, lower.length)]!,
    digits[crypto.randomInt(0, digits.length)]!,
    special[crypto.randomInt(0, special.length)]!,
  ];

  while (chars.length < length) {
    chars.push(all[crypto.randomInt(0, all.length)]!);
  }

  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = chars[i]!;
    chars[i] = chars[j]!;
    chars[j] = tmp;
  }

  return chars.join("");
}

const router = Router();
const VALID_STATUSES = new Set<BookingStatus>([
  "PENDING",
  "APPROVED",
  "REJECTED",
  "CANCELLED",
  "EXPIRED",
]);

class AdminRuleError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function sanitizeText(raw: string): string {
  return raw.replace(/<[^>]*>/g, "").replace(/[<>]/g, "").trim();
}

router.use(verifyToken, requireAdmin);

router.get("/ping", (req: Request, res: Response) => {
  res.json({
    ok: true,
    message: "Admin RBAC verified",
    user: req.user,
  });
});

router.get("/bookings", async (req: Request, res: Response): Promise<void> => {
  try {
    await expireStaleBookings(prisma);

    const statusParam =
      typeof req.query.status === "string"
        ? req.query.status.trim().toUpperCase()
        : "";
    const statusFilter = VALID_STATUSES.has(statusParam as BookingStatus)
      ? (statusParam as BookingStatus)
      : undefined;

    const [bookings, groupedCounts] = await Promise.all([
      prisma.booking.findMany({
        ...(statusFilter ? { where: { status: statusFilter } } : {}),
        include: {
          room: true,
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
              accountCategory: true,
            },
          },
          reviewer: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
        orderBy: [{ createdAt: "desc" }],
      }),
      prisma.booking.groupBy({
        by: ["status"],
        _count: { _all: true },
      }),
    ]);

    const stats = {
      total: 0,
      pending: 0,
      approved: 0,
      rejected: 0,
      cancelled: 0,
      expired: 0,
    };
    for (const row of groupedCounts) {
      const count = row._count._all;
      stats.total += count;
      if (row.status === "PENDING") stats.pending = count;
      if (row.status === "APPROVED") stats.approved = count;
      if (row.status === "REJECTED") stats.rejected = count;
      if (row.status === "CANCELLED") stats.cancelled = count;
      if (row.status === "EXPIRED") stats.expired = count;
    }

    res.json({
      stats,
      bookings: bookings.map((b) => ({
        ...b,
        checkInCode: b.checkInOtp,
        isCheckedIn: b.checkedIn,
      })),
    });
  } catch (err) {
    console.error("Admin get bookings error:", err);
    res.status(500).json({ message: "Failed to fetch bookings" });
  }
});

router.patch(
  "/bookings/:id/approve",
  async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ message: "Unauthorized" });
        return;
      }

      const bookingId = String(req.params.id);
      const adminId = req.user.id;
      const adminEmail = req.user.email || "admin";

      const preCheck = await prisma.booking.findUnique({
        where: { id: bookingId },
        select: { id: true, roomId: true },
      });

      if (!preCheck) {
        res.status(404).json({ message: "Booking not found" });
        return;
      }

      const checkInCode = String(crypto.randomInt(100000, 1000000));

      const updated = await withBookingTx(async (tx) => {
        const lockedRooms = await tx.$queryRaw<
          Array<{
            id: string;
            name: string;
            capacity: number;
            isActive: number | boolean;
            status: string;
            isArchived: number | boolean;
          }>
        >`
          SELECT "id", "name", "capacity", "isActive", "status", "isArchived"
          FROM "Room" WHERE "id" = ${preCheck.roomId} FOR UPDATE
        `;
        const room = lockedRooms[0];
        if (!room) {
          throw new AdminRuleError(404, "Room not found");
        }
        if (Boolean(room.isArchived)) {
          throw new AdminRuleError(400, "Cannot approve booking for an archived room");
        }
        if (room.status !== "AVAILABLE" || !Boolean(room.isActive)) {
          throw new AdminRuleError(
            400,
            `Cannot approve booking while room status is ${room.status}`
          );
        }

        const lockedBookings = await tx.$queryRaw<
          Array<{
            id: string;
            roomId: string;
            userId: string;
            status: BookingStatus;
            startAt: Date;
            endAt: Date;
            participantCount: number;
            date: string;
            startTime: string;
            endTime: string;
          }>
        >`
          SELECT "id", "roomId", "userId", "status", "startAt", "endAt", "participantCount", "date", "startTime", "endTime"
          FROM "Booking" WHERE "id" = ${bookingId} FOR UPDATE
        `;

        const existing = lockedBookings[0];
        if (!existing) {
          throw new AdminRuleError(404, "Booking not found");
        }

        if (existing.userId === adminId) {
          throw new AdminRuleError(
            403,
            "Forbidden: Reviewers cannot approve their own booking requests"
          );
        }

        if (!canTransitionBookingStatus(existing.status, "APPROVED")) {
          throw new AdminRuleError(
            400,
            `Booking cannot be approved from status ${existing.status}`
          );
        }

        if (new Date(existing.endAt).getTime() <= Date.now()) {
          await tx.booking.update({
            where: { id: bookingId },
            data: { status: "EXPIRED" },
          });
          await appendBookingAuditLog(tx, {
            bookingId,
            actorId: adminId,
            actorEmail: adminEmail,
            action: "BOOKING_EXPIRED",
            fromStatus: existing.status,
            toStatus: "EXPIRED",
            reason: "Booking window already elapsed",
          });
          throw new AdminRuleError(400, "Booking window has already expired");
        }

        if (existing.participantCount > room.capacity) {
          throw new AdminRuleError(
            400,
            `Participant count (${existing.participantCount}) exceeds room capacity (${room.capacity})`
          );
        }

        const conflictingApproved = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "Booking"
          WHERE "id" <> ${bookingId}
            AND "roomId" = ${existing.roomId}
            AND "status" = 'APPROVED'
            AND "startAt" < ${existing.endAt}
            AND "endAt" > ${existing.startAt}
          LIMIT 1
          FOR UPDATE
        `;

        if (conflictingApproved.length > 0) {
          throw new AdminRuleError(
            409,
            "Conflict: Another approved booking already overlaps this time slot"
          );
        }

        const saved = await tx.booking.update({
          where: { id: bookingId },
          data: {
            status: "APPROVED",
            checkInOtp: checkInCode,
            reviewedById: adminId,
            reviewedAt: new Date(),
            rejectionReason: null,
          },
          include: {
            room: true,
            user: { select: { id: true, name: true, email: true } },
            reviewer: { select: { id: true, name: true, email: true } },
          },
        });

        await appendBookingAuditLog(tx, {
          bookingId,
          actorId: adminId,
          actorEmail: adminEmail,
          action: "BOOKING_APPROVED",
          fromStatus: existing.status,
          toStatus: "APPROVED",
        });

        await appendAuditLog(
          tx,
          "BOOKING_APPROVED",
          adminEmail,
          `Approved ${room.name} for ${saved.user.email} (${existing.date} ${existing.startTime}-${existing.endTime})`
        );

        return saved;
      });

      if (isMailerConfigured()) {
        try {
          await sendBookingStatusNotification({
            toEmail: updated.user.email,
            roomName: updated.room.name,
            date: updated.date,
            startTime: updated.startTime,
            endTime: updated.endTime,
            status: "APPROVED",
            checkInCode: updated.checkInOtp,
          });
        } catch (mailErr) {
          console.error("Approval notification email failed:", mailErr);
        }
      } else {
        console.error(
          "Approval notification email skipped:",
          getMailerConfigError()
        );
      }

      res.json({
        booking: {
          ...updated,
          checkInCode: updated.checkInOtp,
          isCheckedIn: updated.checkedIn,
        },
      });
    } catch (err) {
      if (err instanceof AdminRuleError) {
        res.status(err.status).json({ message: err.message });
        return;
      }
      if (err instanceof TransactionRetryExhaustedError) {
        res.status(503).json({ message: err.message });
        return;
      }
      console.error("Approve booking error:", err);
      res.status(500).json({ message: "Failed to approve booking" });
    }
  }
);

router.patch(
  "/bookings/:id/reject",
  async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ message: "Unauthorized" });
        return;
      }

      const bookingId = String(req.params.id);
      const adminId = req.user.id;
      const adminEmail = req.user.email || "admin";
      const body = (req.body || {}) as { reason?: string; rejectionReason?: string };
      const rawReason = body.reason ?? body.rejectionReason ?? "";
      const cleanReason = sanitizeText(rawReason) || "Rejected by administrator";

      const preCheck = await prisma.booking.findUnique({
        where: { id: bookingId },
        select: { id: true, roomId: true },
      });

      if (!preCheck) {
        res.status(404).json({ message: "Booking not found" });
        return;
      }

      const updated = await withBookingTx(async (tx) => {
        await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "Room" WHERE "id" = ${preCheck.roomId} FOR UPDATE
        `;

        const lockedBookings = await tx.$queryRaw<
          Array<{
            id: string;
            status: BookingStatus;
            date: string;
            startTime: string;
            endTime: string;
          }>
        >`
          SELECT "id", "status", "date", "startTime", "endTime"
          FROM "Booking" WHERE "id" = ${bookingId} FOR UPDATE
        `;

        const existing = lockedBookings[0];
        if (!existing) {
          throw new AdminRuleError(404, "Booking not found");
        }

        if (!canTransitionBookingStatus(existing.status, "REJECTED")) {
          throw new AdminRuleError(
            400,
            `Booking cannot be rejected from status ${existing.status}`
          );
        }

        const saved = await tx.booking.update({
          where: { id: bookingId },
          data: {
            status: "REJECTED",
            reviewedById: adminId,
            reviewedAt: new Date(),
            rejectionReason: cleanReason,
          },
          include: {
            room: true,
            user: { select: { id: true, name: true, email: true } },
            reviewer: { select: { id: true, name: true, email: true } },
          },
        });

        await appendBookingAuditLog(tx, {
          bookingId,
          actorId: adminId,
          actorEmail: adminEmail,
          action: "BOOKING_REJECTED",
          fromStatus: existing.status,
          toStatus: "REJECTED",
          reason: cleanReason,
        });

        await appendAuditLog(
          tx,
          "BOOKING_REJECTED",
          adminEmail,
          `Rejected ${saved.room.name} request from ${saved.user.email} (${existing.date} ${existing.startTime}-${existing.endTime}): ${cleanReason}`
        );

        return saved;
      });

      if (isMailerConfigured()) {
        try {
          await sendBookingStatusNotification({
            toEmail: updated.user.email,
            roomName: updated.room.name,
            date: updated.date,
            startTime: updated.startTime,
            endTime: updated.endTime,
            status: "REJECTED",
            rejectionReason: updated.rejectionReason,
          });
        } catch (mailErr) {
          console.error("Rejection notification email failed:", mailErr);
        }
      } else {
        console.error(
          "Rejection notification email skipped:",
          getMailerConfigError()
        );
      }

      res.json({
        booking: {
          ...updated,
          checkInCode: updated.checkInOtp,
          isCheckedIn: updated.checkedIn,
        },
      });
    } catch (err) {
      if (err instanceof AdminRuleError) {
        res.status(err.status).json({ message: err.message });
        return;
      }
      if (err instanceof TransactionRetryExhaustedError) {
        res.status(503).json({ message: err.message });
        return;
      }
      console.error("Reject booking error:", err);
      res.status(500).json({ message: "Failed to reject booking" });
    }
  }
);

router.get("/audit-logs", async (_req: Request, res: Response): Promise<void> => {
  try {
    const [oldestFirst, bookingLogs] = await Promise.all([
      prisma.auditLog.findMany({
        orderBy: [{ timestamp: "asc" }, { id: "asc" }],
      }),
      prisma.bookingAuditLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 100,
        include: {
          booking: {
            select: {
              id: true,
              date: true,
              startTime: true,
              endTime: true,
              room: { select: { name: true } },
            },
          },
        },
      }),
    ]);

    const chainValid = verifyAuditChain(oldestFirst);
    const logs = [...oldestFirst].reverse();

    res.json({ chainValid, logs, bookingLogs });
  } catch (err) {
    console.error("Audit logs error:", err);
    res.status(500).json({ message: "Failed to fetch audit logs" });
  }
});

router.get("/users", async (req: Request, res: Response): Promise<void> => {
  try {
    const query = typeof req.query.q === "string" ? req.query.q.trim() : "";

    const users = await prisma.user.findMany({
      ...(query
        ? {
            where: {
              OR: [
                { name: { contains: query } },
                { email: { contains: query } },
              ],
            },
          }
        : {}),
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        accountCategory: true,
        accountStatus: true,
        mustChangePassword: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    res.json({ users });
  } catch (err) {
    console.error("Admin users list error:", err);
    res.status(500).json({ message: "Failed to fetch users" });
  }
});

router.post(
  "/users/:id/reset-password",
  adminResetLimiter,
  async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ message: "Unauthorized" });
        return;
      }

      const targetUserId = String(req.params.id || "").trim();
      if (!targetUserId || targetUserId.length > 64) {
        res.status(400).json({ message: "Invalid user ID." });
        return;
      }

      const target = await prisma.user.findUnique({
        where: { id: targetUserId },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          accountStatus: true,
        },
      });

      if (!target) {
        res.status(404).json({ message: "User not found." });
        return;
      }

      if (target.role === "ADMIN" || target.id === req.user.id) {
        res.status(403).json({
          message: "Password reset is not permitted for administrator accounts.",
        });
        return;
      }

      const temporaryPassword = generateSecureTemporaryPassword(14);
      const hashedPassword = await bcrypt.hash(temporaryPassword, 10);
      const actingAdminEmail = req.user.email;
      const actingAdminId = req.user.id;

      const updatedUser = await prisma.$transaction(async (tx) => {
        const saved = await tx.user.update({
          where: { id: target.id },
          data: {
            password: hashedPassword,
            mustChangePassword: true,
            tokenVersion: { increment: 1 },
          },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            accountCategory: true,
            accountStatus: true,
            mustChangePassword: true,
          },
        });

        await tx.securityAuditLog.create({
          data: {
            action: "ADMIN_PASSWORD_RESET_INITIATED",
            userEmail: target.email,
            details: `Admin(${actingAdminId}, ${actingAdminEmail}) initiated password reset for User(${target.id})`,
          },
        });

        return saved;
      });

      res.json({
        temporaryPassword,
        user: updatedUser,
      });
    } catch (err) {
      console.error("Admin reset password error:", err);
      res.status(500).json({ message: "Failed to reset user password" });
    }
  }
);

export default router;
