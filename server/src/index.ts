import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { startExpirationScheduler } from "./lib/bookingState";
import { verifyResendConnection } from "./lib/mailer";
import { prisma } from "./lib/prisma";
import { getJwtSecret } from "./middleware/auth";
import adminRouter from "./routes/admin";
import adminRoomsRouter from "./routes/adminRooms";
import authRouter from "./routes/auth";
import bookingsRouter from "./routes/bookings";
import roomsRouter from "./routes/rooms";

getJwtSecret();

const app = express();
const PORT = process.env.PORT || 5000;

app.set("trust proxy", 1);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);

const PRODUCTION_FRONTEND_ORIGIN = "https://boshen-ashen.vercel.app";

function normalizeOrigin(raw: string): string | null {
  const cleaned = raw.trim().replace(/^["']|["']$/g, "");
  if (!cleaned) return null;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function isLocalhostOrigin(origin: string): boolean {
  try {
    const { hostname } = new URL(origin);
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname === "[::1]";
  } catch {
    return false;
  }
}

function buildAllowedOrigins(): Set<string> {
  const isProd = process.env.NODE_ENV === "production";
  const configured = (process.env.FRONTEND_URL || "")
    .split(",")
    .map(normalizeOrigin)
    .filter((origin): origin is string => Boolean(origin));

  const origins = new Set<string>();
  for (const origin of configured) {
    if (isProd && isLocalhostOrigin(origin)) {
      continue;
    }
    origins.add(origin);
  }

  if (isProd) {
    origins.add(PRODUCTION_FRONTEND_ORIGIN);
  } else {
    origins.add("http://localhost:3000");
    origins.add("http://127.0.0.1:3000");
  }

  return origins;
}

const allowedOrigins = buildAllowedOrigins();

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, true);
        return;
      }
      const normalized = normalizeOrigin(origin);
      if (normalized && allowedOrigins.has(normalized)) {
        callback(null, true);
      } else {
        console.warn("CORS rejected origin:", {
          origin: normalized || origin,
          allowedOrigins: Array.from(allowedOrigins),
        });
        callback(new Error("Not allowed by CORS"));
      }
    },
    credentials: true,
    methods: ["GET", "HEAD", "PUT", "PATCH", "POST", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    optionsSuccessStatus: 204,
  })
);
app.use(express.json({ limit: "16kb" }));

const authStrictLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many authentication attempts, please try again later." },
});

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many requests, please slow down." },
});

app.get("/", (_req, res) => {
  res.json({ ok: true, service: "Boshen API" });
});

app.get("/health", (_req, res) => {
  res.json({ ok: true, status: "healthy" });
});

app.get("/health/email", async (_req, res) => {
  const status = await verifyResendConnection();
  res.status(status.connected ? 200 : 503).json(status);
});

app.use("/api/auth/login", authStrictLimiter);
app.use("/api/auth/register", authStrictLimiter);
app.use("/api/auth/forgot-password", authStrictLimiter);
app.use("/api/auth/reset-password", authStrictLimiter);
app.use("/api", apiLimiter);

app.use("/api/auth", authRouter);
app.use("/api/rooms", roomsRouter);
app.use("/api/bookings", bookingsRouter);
app.use("/api/admin/rooms", adminRoomsRouter);
app.use("/api/admin", adminRouter);

const stopScheduler = startExpirationScheduler(15_000);
const server = app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});

async function shutdown(signal: string) {
  console.log(`Received ${signal}, shutting down gracefully...`);
  stopScheduler();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
