import { Router } from "express";
import type { Request, Response } from "express";
import type { BookingStatus } from "@prisma/client";
import { appendAuditLog, appendBookingAuditLog } from "../lib/audit";
import {
  BLOCKING_STATUSES,
  CHECKIN_GRACE_PERIOD_MS,
  canTransitionBookingStatus,
  expireStaleBookings,
} from "../lib/bookingState";
import { prisma } from "../lib/prisma";
import {
  getDhakaTodayDate,
  isValidDateString,
  parseBookingWindowUtc,
} from "../lib/time";
import { TransactionRetryExhaustedError, withBookingTx } from "../lib/tx";
import { verifyToken } from "../middleware/auth";

const router = Router();

class BookingConflictError extends Error {
  alternativeRooms: Array<{
    id: string;
    name: string;
    type: string;
    floor: string;
    capacity: number;
    building: string;
  }>;

  constructor(
    alternativeRooms: Array<{
      id: string;
      name: string;
      type: string;
      floor: string;
      capacity: number;
      building: string;
    }>
  ) {
    super("Room already booked for this time slot");
    this.alternativeRooms = alternativeRooms;
  }
}

class BookingRuleError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function sanitizePurpose(raw: string): string {
  return raw.replace(/<[^>]*>/g, "").replace(/[<>]/g, "").trim();
}

router.post("/", verifyToken, async (req: Request, res: Response): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const { roomId, date, startTime, endTime, purpose, participantCount } =
      req.body as {
        roomId?: string;
        date?: string;
        startTime?: string;
        endTime?: string;
        purpose?: string;
        participantCount?: number | string;
      };

    if (!roomId || !date || !startTime || !endTime || !purpose) {
      res.status(400).json({
        message: "roomId, date, startTime, endTime, and purpose are required",
      });
      return;
    }

    let windowUtc: { startAt: Date; endAt: Date };
    try {
      windowUtc = parseBookingWindowUtc(date.trim(), startTime.trim(), endTime.trim());
    } catch (err) {
      res.status(400).json({
        message: err instanceof Error ? err.message : "Invalid booking date/time",
      });
      return;
    }

    if (windowUtc.startAt.getTime() < Date.now()) {
      res.status(400).json({
        message: "Cannot create a booking for a past date or time (Asia/Dhaka)",
      });
      return;
    }

    const parsedParticipants =
      participantCount === undefined || participantCount === null || participantCount === ""
        ? 1
        : Number(participantCount);

    if (!Number.isInteger(parsedParticipants) || parsedParticipants < 1) {
      res.status(400).json({
        message: "participantCount must be a positive integer",
      });
      return;
    }

    const cleanPurpose = sanitizePurpose(purpose);
    if (!cleanPurpose) {
      res.status(400).json({ message: "Valid booking purpose is required" });
      return;
    }

    const userId = req.user.id;
    const userEmail = req.user.email;
    const isAdmin = req.user.role === "ADMIN";

    const booking = await withBookingTx(async (tx) => {
      const requester = await tx.user.findUnique({
        where: { id: userId },
        select: { id: true, accountStatus: true, accountCategory: true, role: true },
      });

      if (!requester || requester.accountStatus !== "ACTIVE") {
        throw new BookingRuleError(403, "Account must be ACTIVE to request a room");
      }

      if (
        !isAdmin &&
        !["STUDENT", "FACULTY_STAFF", "CLUB_ORG"].includes(requester.accountCategory)
      ) {
        throw new BookingRuleError(
          403,
          "Only students, faculty/staff, and authorized club representatives can book rooms"
        );
      }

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
        FROM "Room" WHERE "id" = ${roomId} FOR UPDATE
      `;

      const room = lockedRooms[0];
      if (!room) {
        throw new BookingRuleError(404, "Room not found");
      }
      if (Boolean(room.isArchived)) {
        throw new BookingRuleError(400, "Archived rooms cannot accept bookings");
      }
      if (room.status === "MAINTENANCE") {
        throw new BookingRuleError(400, "Room is currently under maintenance");
      }
      if (room.status !== "AVAILABLE" || !Boolean(room.isActive)) {
        throw new BookingRuleError(400, "Room is currently unavailable");
      }
      if (parsedParticipants > room.capacity) {
        throw new BookingRuleError(
          400,
          `Participant count (${parsedParticipants}) exceeds room capacity (${room.capacity})`
        );
      }

      await expireStaleBookings(tx);

      if (!isAdmin) {
        const activeCount = await tx.booking.count({
          where: {
            userId,
            date: date.trim(),
            status: { in: BLOCKING_STATUSES },
          },
        });
        if (activeCount >= 3) {
          throw new BookingRuleError(
            429,
            "Daily booking quota reached (maximum 3 active bookings per day)"
          );
        }
      }

      const nowUtc = new Date();
      const overlaps = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "Booking"
        WHERE "roomId" = ${roomId}
          AND "status" IN ('PENDING', 'APPROVED')
          AND "endAt" > ${nowUtc}
          AND "startAt" < ${windowUtc.endAt}
          AND "endAt" > ${windowUtc.startAt}
        LIMIT 1
        FOR UPDATE
      `;

      if (overlaps.length > 0) {
        const alternativeRooms = await tx.room.findMany({
          where: {
            id: { not: roomId },
            isArchived: false,
            isActive: true,
            status: "AVAILABLE",
            capacity: { gte: parsedParticipants },
            bookings: {
              none: {
                status: { in: BLOCKING_STATUSES },
                startAt: { lt: windowUtc.endAt },
                endAt: {
                  gt: new Date(
                    Math.max(nowUtc.getTime(), windowUtc.startAt.getTime())
                  ),
                },
              },
            },
          },
          select: {
            id: true,
            name: true,
            type: true,
            floor: true,
            capacity: true,
            building: true,
          },
          orderBy: { name: "asc" },
        });
        throw new BookingConflictError(alternativeRooms);
      }

      const created = await tx.booking.create({
        data: {
          roomId,
          userId,
          date: date.trim(),
          startTime: startTime.trim(),
          endTime: endTime.trim(),
          startAt: windowUtc.startAt,
          endAt: windowUtc.endAt,
          purpose: cleanPurpose,
          participantCount: parsedParticipants,
          status: "PENDING",
        },
        include: { room: true },
      });

      await appendBookingAuditLog(tx, {
        bookingId: created.id,
        actorId: userId,
        actorEmail: userEmail,
        action: "BOOKING_CREATED",
        fromStatus: null,
        toStatus: "PENDING",
      });

      await appendAuditLog(
        tx,
        "BOOKING_REQUESTED",
        userEmail,
        `Requested ${room.name} on ${date.trim()} (${startTime.trim()}-${endTime.trim()}, ${parsedParticipants} pax)`
      );

      return created;
    });

    res.status(201).json({
      booking: {
        ...booking,
        checkInCode: booking.checkInOtp,
        isCheckedIn: booking.checkedIn,
      },
    });
  } catch (err) {
    if (err instanceof BookingConflictError) {
      res.status(409).json({
        message: err.message,
        conflict: true,
        alternativeRooms: err.alternativeRooms,
      });
      return;
    }
    if (err instanceof BookingRuleError) {
      res.status(err.status).json({ message: err.message });
      return;
    }
    if (err instanceof TransactionRetryExhaustedError) {
      res.status(503).json({ message: err.message });
      return;
    }
    console.error("Create booking error:", err);
    res.status(500).json({ message: "Failed to create booking" });
  }
});

router.get("/calendar", verifyToken, async (req: Request, res: Response): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    await expireStaleBookings(prisma);

    const startDate =
      typeof req.query.startDate === "string" && isValidDateString(req.query.startDate.trim())
        ? req.query.startDate.trim()
        : getDhakaTodayDate();
    const endDate =
      typeof req.query.endDate === "string" && isValidDateString(req.query.endDate.trim())
        ? req.query.endDate.trim()
        : startDate;
    const roomId =
      typeof req.query.roomId === "string" && req.query.roomId.trim()
        ? req.query.roomId.trim()
        : undefined;

    if (endDate < startDate) {
      res.status(400).json({ message: "endDate must be on or after startDate" });
      return;
    }

    const isAdmin = req.user.role === "ADMIN";
    const bookings = await prisma.booking.findMany({
      where: {
        date: { gte: startDate, lte: endDate },
        status: { in: BLOCKING_STATUSES },
        endAt: { gt: new Date() },
        room: { isArchived: false },
        ...(roomId ? { roomId } : {}),
      },
      include: {
        room: {
          select: { id: true, name: true, type: true, status: true },
        },
        ...(isAdmin
          ? {
              user: { select: { name: true, email: true } },
            }
          : {}),
      },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
    });

    res.json({
      startDate,
      endDate,
      bookings: bookings.map((b) => ({
        id: b.id,
        roomId: b.roomId,
        roomName: b.room.name,
        roomType: b.room.type,
        date: b.date,
        startTime: b.startTime,
        endTime: b.endTime,
        status: b.status,
        ...(isAdmin && "user" in b ? { purpose: b.purpose, user: b.user } : {}),
      })),
    });
  } catch (err) {
    console.error("Calendar fetch error:", err);
    res.status(500).json({ message: "Failed to load calendar bookings" });
  }
});

router.get("/my", verifyToken, async (req: Request, res: Response): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    await expireStaleBookings(prisma);

    const statusParam =
      typeof req.query.status === "string" ? req.query.status.trim().toUpperCase() : "";
    const validStatuses = new Set<BookingStatus>([
      "PENDING",
      "APPROVED",
      "REJECTED",
      "CANCELLED",
      "EXPIRED",
    ]);
    const statusFilter = validStatuses.has(statusParam as BookingStatus)
      ? (statusParam as BookingStatus)
      : undefined;

    const page = Math.max(1, Number(req.query.page) || 1);
    const hasPagination = req.query.page !== undefined || req.query.limit !== undefined;
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));

    const where = {
      userId: req.user.id,
      ...(statusFilter ? { status: statusFilter } : {}),
    };

    const [total, bookings] = await Promise.all([
      prisma.booking.count({ where }),
      prisma.booking.findMany({
        where,
        include: {
          room: true,
          reviewer: {
            select: { id: true, name: true, email: true },
          },
        },
        orderBy: [{ startAt: "desc" }, { createdAt: "desc" }],
        ...(hasPagination ? { skip: (page - 1) * limit, take: limit } : {}),
      }),
    ]);

    res.json({
      bookings: bookings.map((b) => ({
        ...b,
        checkInCode: b.checkInOtp,
        isCheckedIn: b.checkedIn,
      })),
      pagination: {
        page,
        limit: hasPagination ? limit : total || 10,
        total,
        totalPages: hasPagination ? Math.max(1, Math.ceil(total / limit)) : 1,
      },
    });
  } catch (err) {
    console.error("Get my bookings error:", err);
    res.status(500).json({ message: "Failed to fetch bookings" });
  }
});

router.patch("/:id/cancel", verifyToken, async (req: Request, res: Response): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const bookingId = String(req.params.id);
    const preCheck = await prisma.booking.findUnique({
      where: { id: bookingId },
      select: { id: true, roomId: true },
    });

    if (!preCheck) {
      res.status(404).json({ message: "Booking not found" });
      return;
    }

    const userId = req.user.id;
    const userEmail = req.user.email;
    const isAdmin = req.user.role === "ADMIN";

    const updated = await withBookingTx(async (tx) => {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "Room" WHERE "id" = ${preCheck.roomId} FOR UPDATE
      `;

      const lockedRows = await tx.$queryRaw<
        Array<{
          id: string;
          userId: string;
          status: BookingStatus;
          checkedIn: number | boolean;
          date: string;
          startTime: string;
          endTime: string;
        }>
      >`
        SELECT "id", "userId", "status", "checkedIn", "date", "startTime", "endTime"
        FROM "Booking" WHERE "id" = ${bookingId} FOR UPDATE
      `;

      const existing = lockedRows[0];
      if (!existing) {
        throw new BookingRuleError(404, "Booking not found");
      }

      if (existing.userId !== userId && !isAdmin) {
        throw new BookingRuleError(403, "Forbidden: Not allowed to cancel this booking");
      }

      if (Boolean(existing.checkedIn)) {
        throw new BookingRuleError(400, "Cannot cancel a booking that is already checked in");
      }

      if (!canTransitionBookingStatus(existing.status, "CANCELLED")) {
        throw new BookingRuleError(400, `Cannot cancel booking with status ${existing.status}`);
      }

      const saved = await tx.booking.update({
        where: { id: bookingId },
        data: {
          status: "CANCELLED",
          cancelledAt: new Date(),
        },
        include: { room: true },
      });

      await appendBookingAuditLog(tx, {
        bookingId,
        actorId: userId,
        actorEmail: userEmail,
        action: "BOOKING_CANCELLED",
        fromStatus: existing.status,
        toStatus: "CANCELLED",
      });

      await appendAuditLog(
        tx,
        "BOOKING_CANCELLED",
        userEmail,
        `Cancelled ${saved.room.name} (${existing.date} ${existing.startTime}-${existing.endTime})`
      );

      return saved;
    });

    res.json({
      booking: {
        ...updated,
        checkInCode: updated.checkInOtp,
        isCheckedIn: updated.checkedIn,
      },
    });
  } catch (err) {
    if (err instanceof BookingRuleError) {
      res.status(err.status).json({ message: err.message });
      return;
    }
    if (err instanceof TransactionRetryExhaustedError) {
      res.status(503).json({ message: err.message });
      return;
    }
    console.error("Cancel booking error:", err);
    res.status(500).json({ message: "Failed to cancel booking" });
  }
});

router.post("/:id/checkin", verifyToken, async (req: Request, res: Response): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const bookingId = String(req.params.id);
    const { code } = req.body as { code?: string };

    if (!code || !code.trim()) {
      res.status(400).json({ message: "Check-in code is required" });
      return;
    }

    const userId = req.user.id;
    const userEmail = req.user.email;

    const updated = await withBookingTx(async (tx) => {
      const lockedRows = await tx.$queryRaw<
        Array<{
          id: string;
          userId: string;
          status: BookingStatus;
          checkedIn: number | boolean;
          checkInOtp: string | null;
          startAt: Date;
          endAt: Date;
        }>
      >`
        SELECT "id", "userId", "status", "checkedIn", "checkInOtp", "startAt", "endAt"
        FROM "Booking" WHERE "id" = ${bookingId} FOR UPDATE
      `;

      const existing = lockedRows[0];
      if (!existing) {
        throw new BookingRuleError(404, "Booking not found");
      }
      if (existing.userId !== userId) {
        throw new BookingRuleError(403, "Forbidden: Booking belongs to another user");
      }
      if (existing.status !== "APPROVED") {
        throw new BookingRuleError(400, "Only APPROVED bookings can be checked in");
      }
      if (Boolean(existing.checkedIn)) {
        throw new BookingRuleError(400, "Booking is already checked in");
      }

      const nowMs = Date.now();
      const startMs = new Date(existing.startAt).getTime();
      const deadlineMs = startMs + CHECKIN_GRACE_PERIOD_MS;
      if (nowMs < startMs) {
        throw new BookingRuleError(
          400,
          "Check-in opens at the scheduled booking start time."
        );
      }
      if (nowMs >= deadlineMs) {
        throw new BookingRuleError(
          400,
          "Check-in grace period (10 minutes) has expired."
        );
      }

      if (existing.checkInOtp !== code.trim()) {
        throw new BookingRuleError(400, "Invalid 6-digit check-in code");
      }

      const saved = await tx.booking.update({
        where: { id: bookingId },
        data: { checkedIn: true },
        include: { room: true },
      });

      await appendBookingAuditLog(tx, {
        bookingId,
        actorId: userId,
        actorEmail: userEmail,
        action: "OTP_CHECKIN_VERIFIED",
        fromStatus: "APPROVED",
        toStatus: "APPROVED",
      });

      await appendAuditLog(
        tx,
        "OTP_CHECKIN_VERIFIED",
        userEmail,
        `Checked in to ${saved.room.name} with 6-digit OTP`
      );

      return saved;
    });

    res.json({
      booking: {
        ...updated,
        checkInCode: updated.checkInOtp,
        isCheckedIn: updated.checkedIn,
      },
    });
  } catch (err) {
    if (err instanceof BookingRuleError) {
      res.status(err.status).json({ message: err.message });
      return;
    }
    if (err instanceof TransactionRetryExhaustedError) {
      res.status(503).json({ message: err.message });
      return;
    }
    console.error("Check-in error:", err);
    res.status(500).json({ message: "Failed to check in" });
  }
});

export default router;
