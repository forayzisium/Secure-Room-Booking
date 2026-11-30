import crypto from "crypto";
import fs from "fs";
import path from "path";
import { Router } from "express";
import type { Request, Response } from "express";
import type { RoomStatus, RoomType } from "@prisma/client";
import multer from "multer";
import { appendAuditLog } from "../lib/audit";
import { BLOCKING_STATUSES, expireStaleBookings } from "../lib/bookingState";
import { prisma } from "../lib/prisma";
import { TransactionRetryExhaustedError, withBookingTx } from "../lib/tx";
import { requireAdmin, verifyToken } from "../middleware/auth";

const router = Router();
const VALID_TYPES = new Set<RoomType>(["CLASSROOM", "LAB", "SEMINAR"]);
const VALID_STATUSES = new Set<RoomStatus>([
  "AVAILABLE",
  "UNAVAILABLE",
  "MAINTENANCE",
]);

const UPLOAD_DIR = path.resolve(__dirname, "../../uploads/rooms");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
});

class RoomRuleError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function sanitizeText(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/<[^>]*>/g, "").replace(/[<>]/g, "").trim();
}

function sanitizeFacilities(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    const clean = sanitizeText(item).slice(0, 40);
    if (clean && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      result.push(clean);
    }
  }
  return result.slice(0, 20);
}

function sanitizeImageUrl(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw !== "string") {
    throw new RoomRuleError(400, "Invalid imageUrl format");
  }
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith("/uploads/rooms/") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://")
  ) {
    return trimmed.slice(0, 190);
  }
  throw new RoomRuleError(
    400,
    "imageUrl must start with https://, http://, or /uploads/rooms/"
  );
}

function detectImageExtension(
  buffer: Buffer,
  mimetype: string,
  originalName: string
): "jpg" | "png" | "webp" | null {
  const ext = path.extname(originalName).toLowerCase();
  const isJpeg =
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;
  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;
  const isWebp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP";

  if (isJpeg && mimetype === "image/jpeg" && [".jpg", ".jpeg"].includes(ext)) {
    return "jpg";
  }
  if (isPng && mimetype === "image/png" && ext === ".png") {
    return "png";
  }
  if (isWebp && mimetype === "image/webp" && ext === ".webp") {
    return "webp";
  }
  return null;
}

router.use(verifyToken, requireAdmin);

router.get("/", async (req: Request, res: Response): Promise<void> => {
  try {
    await expireStaleBookings(prisma);
    const includeArchived = req.query.includeArchived === "true";
    const now = new Date();

    const rooms = await prisma.room.findMany({
      where: includeArchived ? {} : { isArchived: false },
      include: {
        _count: {
          select: { bookings: true },
        },
        bookings: {
          where: {
            status: { in: BLOCKING_STATUSES },
            endAt: { gt: now },
          },
          select: {
            id: true,
            participantCount: true,
            status: true,
          },
        },
      },
      orderBy: [{ isArchived: "asc" }, { name: "asc" }],
    });

    res.json({
      rooms: rooms.map((r) => ({
        id: r.id,
        name: r.name,
        type: r.type,
        floor: r.floor,
        capacity: r.capacity,
        building: r.building,
        isActive: r.isActive,
        status: r.status,
        isArchived: r.isArchived,
        archivedAt: r.archivedAt,
        facilities: Array.isArray(r.facilities) ? r.facilities : [],
        imageUrl: r.imageUrl,
        activeBookingCount: r.bookings.length,
        totalBookingCount: r._count.bookings,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      })),
    });
  } catch (err) {
    console.error("Admin get rooms error:", err);
    res.status(500).json({ message: "Failed to fetch rooms" });
  }
});

router.post("/", async (req: Request, res: Response): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const name = sanitizeText(body.name);
    const floor = sanitizeText(body.floor);
    const building = sanitizeText(body.building);
    const type = String(body.type || "").trim().toUpperCase() as RoomType;
    const status = (String(body.status || "AVAILABLE")
      .trim()
      .toUpperCase()) as RoomStatus;
    const capacity = Number(body.capacity);
    const facilities = sanitizeFacilities(body.facilities);
    const imageUrl = sanitizeImageUrl(body.imageUrl);

    if (!name || !floor || !building) {
      res.status(400).json({ message: "Name, floor, and building are required" });
      return;
    }
    if (!VALID_TYPES.has(type)) {
      res.status(400).json({ message: "Invalid room category" });
      return;
    }
    if (!VALID_STATUSES.has(status)) {
      res.status(400).json({ message: "Invalid room status" });
      return;
    }
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 5000) {
      res.status(400).json({ message: "Capacity must be a positive integer (1–5000)" });
      return;
    }

    const adminId = req.user.id;
    const adminEmail = req.user.email;

    const room = await withBookingTx(async (tx) => {
      const dup = await tx.room.findUnique({ where: { name } });
      if (dup) {
        throw new RoomRuleError(409, `Room "${name}" already exists`);
      }

      const created = await tx.room.create({
        data: {
          name,
          type,
          floor,
          building,
          capacity,
          status,
          isActive: status === "AVAILABLE",
          isArchived: false,
          facilities,
          imageUrl,
        },
      });

      await appendAuditLog(
        tx,
        "ROOM_CREATED",
        adminEmail,
        `Admin(${adminId}) created Room(${created.id}) "${created.name}" [${created.type}, cap=${created.capacity}, status=${created.status}]`
      );

      return created;
    });

    res.status(201).json({ room });
  } catch (err) {
    if (err instanceof RoomRuleError) {
      res.status(err.status).json({ message: err.message });
      return;
    }
    if (err instanceof TransactionRetryExhaustedError) {
      res.status(503).json({ message: err.message });
      return;
    }
    console.error("Create room error:", err);
    res.status(500).json({ message: "Failed to create room" });
  }
});

router.patch("/:id", async (req: Request, res: Response): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const roomId = String(req.params.id);
    const body = (req.body || {}) as Record<string, unknown>;
    const adminId = req.user.id;
    const adminEmail = req.user.email;

    const result = await withBookingTx(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          name: string;
          type: RoomType;
          floor: string;
          building: string;
          capacity: number;
          status: RoomStatus;
          isArchived: number | boolean;
        }>
      >`
        SELECT id, name, type, floor, building, capacity, status, isArchived
        FROM Room WHERE id = ${roomId} FOR UPDATE
      `;

      const existing = locked[0];
      if (!existing) {
        throw new RoomRuleError(404, "Room not found");
      }

      const nextName = body.name !== undefined ? sanitizeText(body.name) : existing.name;
      const nextFloor = body.floor !== undefined ? sanitizeText(body.floor) : existing.floor;
      const nextBuilding =
        body.building !== undefined ? sanitizeText(body.building) : existing.building;
      const nextType =
        body.type !== undefined
          ? (String(body.type).trim().toUpperCase() as RoomType)
          : existing.type;
      const nextStatus =
        body.status !== undefined
          ? (String(body.status).trim().toUpperCase() as RoomStatus)
          : existing.status;
      const nextCapacity =
        body.capacity !== undefined ? Number(body.capacity) : existing.capacity;

      if (!nextName || !nextFloor || !nextBuilding) {
        throw new RoomRuleError(400, "Name, floor, and building cannot be empty");
      }
      if (!VALID_TYPES.has(nextType)) {
        throw new RoomRuleError(400, "Invalid room category");
      }
      if (!VALID_STATUSES.has(nextStatus)) {
        throw new RoomRuleError(400, "Invalid room status");
      }
      if (!Number.isInteger(nextCapacity) || nextCapacity < 1 || nextCapacity > 5000) {
        throw new RoomRuleError(400, "Capacity must be a positive integer (1–5000)");
      }

      if (nextName !== existing.name) {
        const dup = await tx.room.findUnique({ where: { name: nextName } });
        if (dup && dup.id !== roomId) {
          throw new RoomRuleError(409, `Room "${nextName}" already exists`);
        }
      }

      await expireStaleBookings(tx);

      const activeBookings = await tx.booking.findMany({
        where: {
          roomId,
          status: { in: BLOCKING_STATUSES },
          endAt: { gt: new Date() },
        },
        select: { id: true, participantCount: true },
      });

      if (nextCapacity < existing.capacity && activeBookings.length > 0) {
        const maxRequired = Math.max(
          ...activeBookings.map((b) => b.participantCount)
        );
        if (nextCapacity < maxRequired) {
          throw new RoomRuleError(
            409,
            `Cannot reduce capacity to ${nextCapacity}: an active booking requires ${maxRequired} participants`
          );
        }
      }

      const nextFacilities =
        body.facilities !== undefined
          ? sanitizeFacilities(body.facilities)
          : undefined;
      const nextImageUrl =
        body.imageUrl !== undefined ? sanitizeImageUrl(body.imageUrl) : undefined;

      const isArchived = Boolean(existing.isArchived);
      const nextIsActive = !isArchived && nextStatus === "AVAILABLE";

      const updated = await tx.room.update({
        where: { id: roomId },
        data: {
          name: nextName,
          type: nextType,
          floor: nextFloor,
          building: nextBuilding,
          capacity: nextCapacity,
          status: nextStatus,
          isActive: nextIsActive,
          ...(nextFacilities !== undefined ? { facilities: nextFacilities } : {}),
          ...(nextImageUrl !== undefined ? { imageUrl: nextImageUrl } : {}),
        },
      });

      if (nextStatus !== existing.status) {
        await appendAuditLog(
          tx,
          "ROOM_STATUS_CHANGED",
          adminEmail,
          `Admin(${adminId}) changed Room(${roomId}) "${updated.name}" status ${existing.status} -> ${nextStatus} (activeBookings=${activeBookings.length})`
        );
      }

      await appendAuditLog(
        tx,
        "ROOM_UPDATED",
        adminEmail,
        `Admin(${adminId}) updated Room(${roomId}) "${updated.name}" [cap: ${existing.capacity}->${updated.capacity}, status: ${existing.status}->${updated.status}]`
      );

      return { room: updated, activeBookingCount: activeBookings.length };
    });

    res.json(result);
  } catch (err) {
    if (err instanceof RoomRuleError) {
      res.status(err.status).json({ message: err.message });
      return;
    }
    if (err instanceof TransactionRetryExhaustedError) {
      res.status(503).json({ message: err.message });
      return;
    }
    console.error("Update room error:", err);
    res.status(500).json({ message: "Failed to update room" });
  }
});

router.patch("/:id/archive", async (req: Request, res: Response): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const roomId = String(req.params.id);
    const adminId = req.user.id;
    const adminEmail = req.user.email;

    const room = await withBookingTx(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{ id: string; name: string; isArchived: number | boolean }>
      >`
        SELECT id, name, isArchived FROM Room WHERE id = ${roomId} FOR UPDATE
      `;

      const existing = locked[0];
      if (!existing) {
        throw new RoomRuleError(404, "Room not found");
      }
      if (Boolean(existing.isArchived)) {
        throw new RoomRuleError(400, "Room is already archived");
      }

      await expireStaleBookings(tx);

      const activeCount = await tx.booking.count({
        where: {
          roomId,
          status: { in: BLOCKING_STATUSES },
          endAt: { gt: new Date() },
        },
      });

      if (activeCount > 0) {
        throw new RoomRuleError(
          409,
          `Cannot archive room while ${activeCount} active PENDING/APPROVED booking(s) exist`
        );
      }

      const archived = await tx.room.update({
        where: { id: roomId },
        data: {
          isArchived: true,
          isActive: false,
          archivedAt: new Date(),
        },
      });

      await appendAuditLog(
        tx,
        "ROOM_ARCHIVED",
        adminEmail,
        `Admin(${adminId}) archived Room(${roomId}) "${archived.name}"`
      );

      return archived;
    });

    res.json({ room });
  } catch (err) {
    if (err instanceof RoomRuleError) {
      res.status(err.status).json({ message: err.message });
      return;
    }
    if (err instanceof TransactionRetryExhaustedError) {
      res.status(503).json({ message: err.message });
      return;
    }
    console.error("Archive room error:", err);
    res.status(500).json({ message: "Failed to archive room" });
  }
});

router.patch("/:id/restore", async (req: Request, res: Response): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const roomId = String(req.params.id);
    const adminId = req.user.id;
    const adminEmail = req.user.email;

    const room = await withBookingTx(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          name: string;
          status: RoomStatus;
          isArchived: number | boolean;
        }>
      >`
        SELECT id, name, status, isArchived FROM Room WHERE id = ${roomId} FOR UPDATE
      `;

      const existing = locked[0];
      if (!existing) {
        throw new RoomRuleError(404, "Room not found");
      }
      if (!Boolean(existing.isArchived)) {
        throw new RoomRuleError(400, "Room is not archived");
      }

      const restored = await tx.room.update({
        where: { id: roomId },
        data: {
          isArchived: false,
          archivedAt: null,
          isActive: existing.status === "AVAILABLE",
        },
      });

      await appendAuditLog(
        tx,
        "ROOM_RESTORED",
        adminEmail,
        `Admin(${adminId}) restored Room(${roomId}) "${restored.name}" (status=${restored.status})`
      );

      return restored;
    });

    res.json({ room });
  } catch (err) {
    if (err instanceof RoomRuleError) {
      res.status(err.status).json({ message: err.message });
      return;
    }
    if (err instanceof TransactionRetryExhaustedError) {
      res.status(503).json({ message: err.message });
      return;
    }
    console.error("Restore room error:", err);
    res.status(500).json({ message: "Failed to restore room" });
  }
});

router.post(
  "/:id/image",
  (req: Request, res: Response, next) => {
    upload.single("image")(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          res.status(400).json({ message: "Image size must not exceed 2 MB" });
          return;
        }
        res.status(400).json({ message: err.message });
        return;
      }
      if (err) {
        res.status(400).json({ message: "Invalid image upload" });
        return;
      }
      next();
    });
  },
  async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ message: "Unauthorized" });
        return;
      }

      const roomId = String(req.params.id);
      const file = req.file;
      if (!file) {
        res.status(400).json({ message: "Image file is required" });
        return;
      }

      const ext = detectImageExtension(
        file.buffer,
        file.mimetype,
        file.originalname
      );
      if (!ext) {
        res.status(400).json({
          message: "Only valid JPEG, PNG, and WebP images are allowed",
        });
        return;
      }

      const safeFilename = `room-${crypto.randomUUID()}.${ext}`;
      const targetPath = path.resolve(UPLOAD_DIR, safeFilename);
      if (!targetPath.startsWith(UPLOAD_DIR + path.sep)) {
        res.status(400).json({ message: "Invalid file path" });
        return;
      }

      fs.writeFileSync(targetPath, file.buffer);
      const publicUrl = `/uploads/rooms/${safeFilename}`;
      const adminId = req.user.id;
      const adminEmail = req.user.email;

      const updated = await withBookingTx(async (tx) => {
        const locked = await tx.$queryRaw<
          Array<{ id: string; name: string; imageUrl: string | null }>
        >`
          SELECT id, name, imageUrl FROM Room WHERE id = ${roomId} FOR UPDATE
        `;

        const existing = locked[0];
        if (!existing) {
          fs.unlinkSync(targetPath);
          throw new RoomRuleError(404, "Room not found");
        }

        const saved = await tx.room.update({
          where: { id: roomId },
          data: { imageUrl: publicUrl },
        });

        await appendAuditLog(
          tx,
          "ROOM_UPDATED",
          adminEmail,
          `Admin(${adminId}) updated image for Room(${roomId}) "${saved.name}"`
        );

        if (
          existing.imageUrl &&
          existing.imageUrl.startsWith("/uploads/rooms/")
        ) {
          const oldName = path.basename(existing.imageUrl);
          const oldPath = path.resolve(UPLOAD_DIR, oldName);
          if (oldPath.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(oldPath)) {
            fs.unlinkSync(oldPath);
          }
        }

        return saved;
      });

      res.json({ room: updated, imageUrl: publicUrl });
    } catch (err) {
      if (err instanceof RoomRuleError) {
        res.status(err.status).json({ message: err.message });
        return;
      }
      console.error("Upload room image error:", err);
      res.status(500).json({ message: "Failed to upload room image" });
    }
  }
);

export default router;
