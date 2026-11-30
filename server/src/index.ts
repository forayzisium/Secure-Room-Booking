import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { startExpirationScheduler } from "./lib/bookingState";
import { verifySmtpConnection } from "./lib/mailer";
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

const allowedOrigins = new Set(
  [
    process.env.FRONTEND_URL || "http://localhost:3000",
    ...(process.env.NODE_ENV !== "production"
      ? ["http://localhost:3000", "http://127.0.0.1:3000"]
      : []),
  ].map((o) => o.replace(/\/+$/, ""))
);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.has(origin.replace(/\/+$/, ""))) {
        callback(null, true);
      } else {
        callback(new Error("Not allowed by CORS"));
      }
    },
    credentials: true,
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
  const status = await verifySmtpConnection();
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
