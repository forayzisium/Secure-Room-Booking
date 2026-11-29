import "dotenv/config";
import express from "express";
import cors from "cors";
import authRouter from "./routes/auth";
import { requireAdmin, verifyToken } from "./middleware/auth";

const app = express();
const PORT = process.env.PORT || 5000;

app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:3000",
    credentials: true,
  })
);
app.use(express.json({ limit: "16kb" }));

app.get("/", (_req, res) => {
  res.json({ ok: true, service: "Boshen API" });
});

app.use("/api/auth", authRouter);

app.get("/api/admin/ping", verifyToken, requireAdmin, (req, res) => {
  res.json({
    ok: true,
    message: "Admin RBAC verified",
    user: req.user,
  });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
