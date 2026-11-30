import { Router } from "express";
import type { Request, Response } from "express";
import type { RoomType } from "@prisma/client";
import { BLOCKING_STATUSES, expireStaleBookings } from "../lib/bookingState";
import { prisma } from "../lib/prisma";
import {
  getUtcTodayDate,
  isValidDateString,
  parseBookingWindowUtc,
} from "../lib/time";
import { requireAdmin, verifyToken } from "../middleware/auth";

const router = Router();
const VALID_TYPES = new Set<RoomType>(["CLASSROOM", "LAB", "SEMINAR"]);

router.get("/live", async (req: Request, res: Response): Promise<void> => {
  try {
    await expireStaleBookings(prisma);
    const dateParam =
      typeof req.query.date === "string" ? req.query.date.trim() : "";
    const date = dateParam && isValidDateString(dateParam) ? dateParam : getUtcTodayDate();

    const rooms = await prisma.room.findMany({
      where: { isArchived: false },
      include: {
        bookings: {
          where: {
            date,
            status: "APPROVED",
            endAt: { gt: new Date() },
          },
          orderBy: { startAt: "asc" },
          select: {
            id: true,
            date: true,
            startTime: true,
            endTime: true,
            startAt: true,
            endAt: true,
            status: true,
            purpose: true,
          },
        },
      },
      orderBy: { name: "asc" },
    });

    res.json({
      date,
      rooms: rooms.map((r) => ({
        ...r,
        facilities: Array.isArray(r.facilities) ? r.facilities : [],
      })),
    });
  } catch (err) {
    console.error("Get live rooms error:", err);
    res.status(500).json({ message: "Failed to fetch live room status" });
  }
});

router.get("/", verifyToken, async (req: Request, res: Response): Promise<void> => {
  try {
    await expireStaleBookings(prisma);

    const search =
      typeof req.query.search === "string" ? req.query.search.trim() : "";
    const typeParam =
      typeof req.query.type === "string"
        ? req.query.type.trim().toUpperCase()
        : "ALL";
    const dateParam =
      typeof req.query.date === "string" ? req.query.date.trim() : "";
    const date = dateParam || getUtcTodayDate();

    if (!isValidDateString(date)) {
      res.status(400).json({ message: "Invalid date format (expected YYYY-MM-DD)" });
      return;
    }

    const startTime =
      typeof req.query.startTime === "string" ? req.query.startTime.trim() : "";
    const endTime =
      typeof req.query.endTime === "string" ? req.query.endTime.trim() : "";

    let requestedWindow: { startAt: Date; endAt: Date } | null = null;
    if (startTime || endTime) {
      if (!startTime || !endTime) {
        res.status(400).json({ message: "Both startTime and endTime are required" });
        return;
      }
      try {
        requestedWindow = parseBookingWindowUtc(date, startTime, endTime);
      } catch (err) {
        res.status(400).json({
          message: err instanceof Error ? err.message : "Invalid time window",
        });
        return;
      }
    }

    const includeInactive =
      req.query.includeInactive === "true" && req.user?.role === "ADMIN";

    const typeFilter = VALID_TYPES.has(typeParam as RoomType)
      ? (typeParam as RoomType)
      : undefined;

    const rooms = await prisma.room.findMany({
      where: {
        isArchived: false,
        ...(typeFilter ? { type: typeFilter } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search } },
                { building: { contains: search } },
              ],
            }
          : {}),
      },
      include: {
        bookings: {
          where: {
            date,
            status: { in: BLOCKING_STATUSES },
            endAt: { gt: new Date() },
          },
          orderBy: { startAt: "asc" },
          select: {
            id: true,
            date: true,
            startTime: true,
            endTime: true,
            startAt: true,
            endAt: true,
            status: true,
          },
        },
      },
      orderBy: { name: "asc" },
    });

    const result = rooms.map((room) => {
      const isBusy = requestedWindow
        ? room.bookings.some(
            (b) =>
              requestedWindow!.startAt < b.endAt &&
              requestedWindow!.endAt > b.startAt
          )
        : false;

      return {
        id: room.id,
        name: room.name,
        type: room.type,
        floor: room.floor,
        capacity: room.capacity,
        building: room.building,
        isActive: room.isActive,
        status: room.status,
        isArchived: room.isArchived,
        facilities: Array.isArray(room.facilities) ? room.facilities : [],
        imageUrl: room.imageUrl,
        bookings: room.bookings,
        isBusy,
      };
    });

    const activeRooms = result.filter((r) => r.isActive);
    const busyRooms = activeRooms.filter((r) => r.isBusy).length;

    res.json({
      date,
      rooms: result,
      stats: {
        totalRooms: result.length,
        activeRooms: activeRooms.length,
        freeRooms: activeRooms.length - busyRooms,
        busyRooms,
      },
    });
  } catch (err) {
    console.error("Get rooms error:", err);
    res.status(500).json({ message: "Failed to fetch rooms" });
  }
});

router.get("/:id", verifyToken, async (req: Request, res: Response): Promise<void> => {
  try {
    await expireStaleBookings(prisma);
    const roomId = String(req.params.id);
    const dateParam =
      typeof req.query.date === "string" ? req.query.date.trim() : "";
    const date = dateParam && isValidDateString(dateParam) ? dateParam : getUtcTodayDate();

    const room = await prisma.room.findUnique({
      where: { id: roomId },
      include: {
        bookings: {
          where: {
            date,
            status: { in: BLOCKING_STATUSES },
            endAt: { gt: new Date() },
          },
          orderBy: { startAt: "asc" },
          select: {
            id: true,
            date: true,
            startTime: true,
            endTime: true,
            startAt: true,
            endAt: true,
            status: true,
          },
        },
      },
    });

    if (!room || (!room.isActive && req.user?.role !== "ADMIN")) {
      res.status(404).json({ message: "Room not found" });
      return;
    }

    res.json({ date, room });
  } catch (err) {
    console.error("Get room detail error:", err);
    res.status(500).json({ message: "Failed to fetch room details" });
  }
});

router.patch(
  "/:id/status",
  verifyToken,
  requireAdmin,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const roomId = String(req.params.id);
      const { isActive } = req.body as { isActive?: boolean };

      if (typeof isActive !== "boolean") {
        res.status(400).json({ message: "isActive boolean is required" });
        return;
      }

      const existing = await prisma.room.findUnique({ where: { id: roomId } });
      if (!existing) {
        res.status(404).json({ message: "Room not found" });
        return;
      }

      const room = await prisma.room.update({
        where: { id: roomId },
        data: { isActive },
      });

      res.json({ room });
    } catch (err) {
      console.error("Update room status error:", err);
      res.status(500).json({ message: "Failed to update room status" });
    }
  }
);

export default router;
