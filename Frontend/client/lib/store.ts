import { AuditLog, Booking, Room } from "./types";

const BOOKINGS_KEY = "pu_roomvault_bookings";
const AUDIT_KEY = "pu_roomvault_audit_logs";

const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

export function getTodayDate(now: Date = new Date()): string {
  const dhaka = new Date(now.getTime() + DHAKA_OFFSET_MS);
  const y = dhaka.getUTCFullYear();
  const m = String(dhaka.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dhaka.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export const MOCK_ROOMS: Room[] = [
  {
    id: "room-101",
    name: "CSE-101 Lecture Hall",
    type: "CLASSROOM",
    floor: "1st Floor",
    capacity: 60,
    building: "Academic Block A",
  },
  {
    id: "room-204",
    name: "Cybersecurity & Networks Lab",
    type: "LAB",
    floor: "2nd Floor",
    capacity: 36,
    building: "Engineering Wing",
  },
  {
    id: "room-302",
    name: "AI & Robotics Lab",
    type: "LAB",
    floor: "3rd Floor",
    capacity: 30,
    building: "Engineering Wing",
  },
  {
    id: "room-401",
    name: "Central Seminar Hall",
    type: "SEMINAR",
    floor: "4th Floor",
    capacity: 120,
    building: "Admin & Library Tower",
  },
  {
    id: "room-105",
    name: "EEE-105 Smart Classroom",
    type: "CLASSROOM",
    floor: "1st Floor",
    capacity: 45,
    building: "Academic Block B",
  },
  {
    id: "room-210",
    name: "Executive Conference Room",
    type: "SEMINAR",
    floor: "2nd Floor",
    capacity: 24,
    building: "Admin & Library Tower",
  },
];

function getInitialBookings(): Booking[] {
  const today = getTodayDate();
  return [
    {
      id: "bk-1001",
      roomId: "room-101",
      roomName: "CSE-101 Lecture Hall",
      roomType: "CLASSROOM",
      userId: "student-1",
      userName: "Student One",
      userEmail: "student1@pu.edu.bd",
      date: today,
      startTime: "09:00",
      endTime: "10:30",
      purpose: "Data Structures & Algorithms Extra Session",
      status: "APPROVED",
      checkInOtp: "482910",
      checkedIn: false,
      createdAt: new Date(Date.now() - 7200_000).toISOString(),
    },
    {
      id: "bk-1002",
      roomId: "room-101",
      roomName: "CSE-101 Lecture Hall",
      roomType: "CLASSROOM",
      userId: "student-2",
      userName: "Ayesha Rahman",
      userEmail: "ayesha@pu.edu.bd",
      date: today,
      startTime: "11:00",
      endTime: "12:30",
      purpose: "Software Engineering Sprint Review",
      status: "PENDING",
      createdAt: new Date(Date.now() - 3600_000).toISOString(),
    },
    {
      id: "bk-1003",
      roomId: "room-204",
      roomName: "Cybersecurity & Networks Lab",
      roomType: "LAB",
      userId: "student-1",
      userName: "Student One",
      userEmail: "student1@pu.edu.bd",
      date: today,
      startTime: "14:00",
      endTime: "16:00",
      purpose: "Penetration Testing Lab Practice",
      status: "PENDING",
      createdAt: new Date(Date.now() - 1800_000).toISOString(),
    },
    {
      id: "bk-1004",
      roomId: "room-401",
      roomName: "Central Seminar Hall",
      roomType: "SEMINAR",
      userId: "student-3",
      userName: "Tanvir Hasan",
      userEmail: "tanvir@pu.edu.bd",
      date: today,
      startTime: "10:00",
      endTime: "12:00",
      purpose: "IEEE Student Branch Tech Talk",
      status: "APPROVED",
      checkInOtp: "739204",
      checkedIn: true,
      createdAt: new Date(Date.now() - 10800_000).toISOString(),
    },
  ];
}

function getInitialAuditLogs(): AuditLog[] {
  return [
    {
      id: "log-1",
      timestamp: new Date(Date.now() - 10800_000).toISOString(),
      action: "BOOKING_APPROVED",
      user: "admin@pu.edu.bd",
      details: "Approved Central Seminar Hall (10:00–12:00) • OTP issued",
      hash: "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
    },
    {
      id: "log-2",
      timestamp: new Date(Date.now() - 7200_000).toISOString(),
      action: "BOOKING_APPROVED",
      user: "admin@pu.edu.bd",
      details: "Approved CSE-101 Lecture Hall (09:00–10:30) • OTP issued",
      hash: "4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a",
    },
    {
      id: "log-3",
      timestamp: new Date(Date.now() - 3600_000).toISOString(),
      action: "OTP_CHECKIN_VERIFIED",
      user: "tanvir@pu.edu.bd",
      details: "Checked in to Central Seminar Hall with 6-digit OTP",
      hash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    },
    {
      id: "log-4",
      timestamp: new Date(Date.now() - 1800_000).toISOString(),
      action: "BOOKING_REQUESTED",
      user: "student1@pu.edu.bd",
      details: "Requested Cybersecurity & Networks Lab (14:00–16:00)",
      hash: "2c26b46b68ffc68ff99b453c1d30413413422d706483bfa0f98a5e886266e7ae",
    },
  ];
}

export function getBookings(): Booking[] {
  if (typeof window === "undefined") return getInitialBookings();
  const raw = localStorage.getItem(BOOKINGS_KEY);
  if (!raw) {
    const initial = getInitialBookings();
    localStorage.setItem(BOOKINGS_KEY, JSON.stringify(initial));
    return initial;
  }
  try {
    return JSON.parse(raw) as Booking[];
  } catch {
    return getInitialBookings();
  }
}

export function saveBookings(bookings: Booking[]): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(BOOKINGS_KEY, JSON.stringify(bookings));
}

export function getAuditLogs(): AuditLog[] {
  if (typeof window === "undefined") return getInitialAuditLogs();
  const raw = localStorage.getItem(AUDIT_KEY);
  if (!raw) {
    const initial = getInitialAuditLogs();
    localStorage.setItem(AUDIT_KEY, JSON.stringify(initial));
    return initial;
  }
  try {
    return JSON.parse(raw) as AuditLog[];
  } catch {
    return getInitialAuditLogs();
  }
}

export async function generateSha256Hash(payload: string): Promise<string> {
  if (typeof window !== "undefined" && window.crypto?.subtle) {
    const encoded = new TextEncoder().encode(payload);
    const digest = await window.crypto.subtle.digest("SHA-256", encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  let hash = 0;
  for (let i = 0; i < payload.length; i++) {
    hash = (hash * 31 + payload.charCodeAt(i)) >>> 0;
  }
  return hash.toString(16).padStart(64, "a");
}

export async function appendAuditLog(
  action: string,
  user: string,
  details: string
): Promise<AuditLog[]> {
  const logs = getAuditLogs();
  const timestamp = new Date().toISOString();
  const prevHash = logs[0]?.hash || "0".repeat(64);
  const hash = await generateSha256Hash(`${prevHash}|${timestamp}|${action}|${user}|${details}`);
  const entry: AuditLog = {
    id: `log-${Date.now()}`,
    timestamp,
    action,
    user,
    details,
    hash,
  };
  const updated = [entry, ...logs];
  if (typeof window !== "undefined") {
    localStorage.setItem(AUDIT_KEY, JSON.stringify(updated));
  }
  return updated;
}

export function toMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

export function fromMinutes(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function getActiveRoomBookings(
  bookings: Booking[],
  roomId: string,
  date: string
): Booking[] {
  return bookings
    .filter(
      (b) =>
        b.roomId === roomId &&
        b.date === date &&
        (b.status === "APPROVED" || b.status === "PENDING")
    )
    .sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));
}

export function findOverlappingBooking(
  bookings: Booking[],
  roomId: string,
  date: string,
  startTime: string,
  endTime: string
): Booking | undefined {
  const reqStart = toMinutes(startTime);
  const reqEnd = toMinutes(endTime);
  const active = getActiveRoomBookings(bookings, roomId, date);
  return active.find((b) => {
    const bStart = toMinutes(b.startTime);
    const bEnd = toMinutes(b.endTime);
    return reqStart < bEnd && reqEnd > bStart;
  });
}

export function suggestNextFreeSlot(
  bookings: Booking[],
  roomId: string,
  date: string,
  startTime: string,
  endTime: string
): { startTime: string; endTime: string } | null {
  const duration = Math.max(30, toMinutes(endTime) - toMinutes(startTime));
  const active = getActiveRoomBookings(bookings, roomId, date);
  let candidateStart = Math.max(toMinutes(startTime), 8 * 60);
  const dayEnd = 21 * 60;

  for (const slot of active) {
    const slotStart = toMinutes(slot.startTime);
    const slotEnd = toMinutes(slot.endTime);
    if (candidateStart + duration <= slotStart) {
      return {
        startTime: fromMinutes(candidateStart),
        endTime: fromMinutes(candidateStart + duration),
      };
    }
    if (candidateStart < slotEnd) {
      candidateStart = slotEnd;
    }
  }

  if (candidateStart + duration <= dayEnd) {
    return {
      startTime: fromMinutes(candidateStart),
      endTime: fromMinutes(candidateStart + duration),
    };
  }
  return null;
}

export function generateOtp(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}
