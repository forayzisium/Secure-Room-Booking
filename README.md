# BoShen — Smart Room Booking & Access Platform

BoShen is a full-stack, role-based room reservation and scheduling platform built for universities and organizations. It provides real-time room availability, conflict-checked booking workflows, an interactive booking calendar, a live kiosk board, automated booking expiration, transactional email notifications, and an administrative approval console—all synchronized to the `Asia/Dhaka` (`UTC+06:00`) timezone.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Lucide Icons |
| **Backend** | Node.js, Express 5, TypeScript |
| **Database & ORM** | MySQL, Prisma ORM 6 |
| **Authentication & Security** | JWT (`Authorization: Bearer`), `bcryptjs`, Helmet, `express-rate-limit`, CORS |
| **Email Delivery** | Resend |
| **Deployment Target** | Vercel (Frontend), Render (Backend), Cloud MySQL / Aiven |

---

## Key Features

- **Role-Based Authentication & Account Verification**
  - Registration supporting multiple account categories (`STUDENT`, `FACULTY_STAFF`, `CLUB_ORG`, `OTHER_MEMBER`).
  - Email verification flow (`/verify-email`), password reset (`/forgot-password`, `/reset-password`), and authenticated password updates (`/profile`).
  - JWT-protected endpoints with token versioning and strict rate limiting on auth routes.
- **Room Discovery & Booking Conflict Detection**
  - Search and filter active rooms by availability, time window, and capacity from the dashboard (`/dashboard`).
  - Backend and frontend overlap checks (`PENDING` and `APPROVED` bookings block overlapping time slots).
  - Consistent `Asia/Dhaka` date/time validation that prevents past-date or past-time bookings while allowing valid future slots on the same day.
- **Booking Calendar & History**
  - Calendar endpoint and UI showing booked vs. available time slots with booking statuses, keeping other users' private details hidden from standard users.
  - Personal booking history (`/my-bookings`) displaying current and past reservations, participant counts, rejection/cancellation details, check-in, and cancellation actions.
- **Automatic Booking Expiration**
  - Built-in background scheduler (`startExpirationScheduler(15_000)`) runs every 15 seconds in the Express server to transition `PENDING` and `APPROVED` bookings whose end time has passed to `EXPIRED`, preserving historical records and audit trails.
- **Admin Console & Audit Logs**
  - Approve or reject booking requests with optional rejection reasons (`/admin`).
  - Automatic Resend email notifications on booking approval and rejection (email failures are handled safely without rolling back booking status updates).
  - Manage rooms (create, update, archive, restore) and review system audit logs.
- **Live Kiosk Board**
  - Public live room status view (`/kiosk`) powered by `/api/rooms/live`.

---

## Project Structure

```text
secure-room-booking/
├── Frontend/
│   └── client/                 # Next.js frontend application
│       ├── app/                # App Router pages (dashboard, admin, kiosk, my-bookings, auth pages)
│       ├── components/         # Reusable UI components (Navbar, AuthGuard, AuthShell)
│       ├── lib/                # API helpers, auth utilities, config, types
│       └── .env.example        # Frontend environment template
├── server/                     # Express + TypeScript backend API
│   ├── prisma/
│   │   ├── migrations/         # Prisma SQL migrations
│   │   ├── schema.prisma       # MySQL database schema
│   │   └── seed.ts             # Sample seed script
│   ├── src/
│   │   ├── lib/                # Prisma client, time utils, mailer, booking expiration, audit logger
│   │   ├── middleware/         # JWT auth & rate limiters
│   │   ├── routes/             # auth, rooms, bookings, admin, adminRooms
│   │   └── index.ts            # Express app entry point & expiration scheduler
│   └── .env.example            # Backend environment template
├── .gitignore
└── README.md
```

---

## Environment Configuration

Copy the `.env.example` templates to `.env` before running locally. **Never commit real `.env` files or credentials.**

### Backend (`server/.env`)

Based on [`server/.env.example`](server/.env.example):

```env
DATABASE_URL="mysql://USER:PASSWORD@HOST:PORT/DATABASE?ssl-mode=REQUIRED"
JWT_SECRET="replace-with-a-long-random-secret"
PORT=5000
FRONTEND_URL="http://localhost:3000"

RESEND_API_KEY="re_your_resend_api_key"
RESEND_FROM_EMAIL="Boshen <onboarding@resend.dev>"

# Development-only testing restriction
RESEND_TEST_MODE=true
RESEND_TEST_RECIPIENT_EMAIL="your-resend-account@gmail.com"
```

> **Note:** In production (`NODE_ENV=production`), `JWT_SECRET` is mandatory, and `RESEND_TEST_MODE` / `onboarding@resend.dev` are blocked by [`server/src/lib/mailer.ts`](server/src/lib/mailer.ts) — configure a verified Resend sender domain for production email delivery.

### Frontend (`Frontend/client/.env.example` → `Frontend/client/.env.local`)

Based on [`Frontend/client/.env.example`](Frontend/client/.env.example):

```env
NEXT_PUBLIC_API_URL="http://localhost:5000/api"
```

---

## Getting Started (Local Development)

### Prerequisites

- Node.js (v20+ recommended)
- npm
- MySQL 8.x (local instance or Cloud MySQL)
- A [Resend](https://resend.com/) API key (for email verification, password resets, and booking notifications)

### 1. Clone the repository

```bash
git clone <your-repository-url>
cd secure-room-booking
```

### 2. Setup the Backend (`server`)

```bash
cd server
npm install
```

Create `server/.env` using `server/.env.example`, then apply Prisma migrations and start the development server:

```bash
npx prisma migrate deploy
npx prisma generate
npm run dev
```

*(Optional)* Seed sample users, rooms, and bookings for local testing:

```bash
npx prisma db seed
```

The API server runs by default at `http://localhost:5000`.

### 3. Setup the Frontend (`Frontend/client`)

Open a new terminal from the repository root:

```bash
cd Frontend/client
npm install
```

Create `Frontend/client/.env.local` (or `.env`) with `NEXT_PUBLIC_API_URL="http://localhost:5000/api"`, then start Next.js:

```bash
npm run dev
```

The frontend runs at `http://localhost:3000`.

---

## Available Scripts

### Backend (`server/`)

| Script | Command | Description |
| --- | --- | --- |
| `npm run dev` | `ts-node-dev --respawn --transpile-only src/index.ts` | Start backend in watch mode |
| `npm run build` | `prisma generate && tsc` | Generate Prisma Client and compile TypeScript to `dist/` |
| `npm start` | `node dist/index.js` | Run compiled production server |
| `npm run prisma:deploy` | `prisma migrate deploy` | Apply pending database migrations |

### Frontend (`Frontend/client/`)

| Script | Command | Description |
| --- | --- | --- |
| `npm run dev` | `next dev` | Start Next.js development server |
| `npm run build` | `next build` | Build production Next.js bundle |
| `npm start` | `next start` | Start Next.js production server |
| `npm run lint` | `eslint` | Run ESLint checks |

---

## API Overview

| Prefix | Purpose |
| --- | --- |
| `GET /health` | Service health check (`{ ok: true, status: "healthy" }`) |
| `GET /health/email` | Resend email configuration & connectivity check |
| `/api/auth/*` | Registration, login, email verification, password reset, `/me`, password change |
| `/api/rooms/*` | Room search/availability, room details, live kiosk feed (`/live`), status updates |
| `/api/bookings/*` | Create booking, calendar slots (`/calendar`), user history (`/my`), cancel, check-in |
| `/api/admin/*` | Booking queue, approve/reject bookings, audit logs |
| `/api/admin/rooms/*` | Admin room creation, editing, archiving, and restoration |

---

## Production Deployment Notes

- **Frontend (Vercel):** Set Root Directory to `Frontend/client` and configure `NEXT_PUBLIC_API_URL` to point to your deployed backend URL (e.g., `https://your-service.onrender.com/api`).
- **Backend (Render):** Set Root Directory to `server`:
  - Build command: `npm install && npm run build`
  - Pre-deploy / Migration command: `npm run prisma:deploy`
  - Start command: `npm start`
  - Health check path: `/health`
  - Required env vars: `NODE_ENV=production`, `DATABASE_URL` (with SSL enabled), `JWT_SECRET`, `FRONTEND_URL` (your Vercel origin for CORS), `RESEND_API_KEY`, and verified `RESEND_FROM_EMAIL`.
- **Database (Aiven / Cloud MySQL):** Use `prisma migrate deploy` for schema updates (avoid destructive commands such as `migrate reset` in production).
