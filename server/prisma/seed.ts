import bcrypt from "bcryptjs";
import { PrismaClient, BookingStatus, RoomType } from "@prisma/client";

const prisma = new PrismaClient();

function getTodayDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

async function main() {
  const passwordHash = await bcrypt.hash("123456", 10);

  const student1 = await prisma.user.upsert({
    where: { email: "student1@pu.edu.bd" },
    update: {},
    create: {
      name: "Student One",
      email: "student1@pu.edu.bd",
      password: passwordHash,
      role: "STUDENT",
      accountCategory: "STUDENT",
      accountStatus: "ACTIVE",
      emailVerified: true,
      emailVerifiedAt: new Date(),
      studentProfile: {
        create: {
          studentId: "2023-1-60-001",
          department: "CSE",
          program: "B.Sc.",
          batch: "Spring 2023",
        },
      },
    },
  });

  const student2 = await prisma.user.upsert({
    where: { email: "ayesha@pu.edu.bd" },
    update: {},
    create: {
      name: "Ayesha Rahman",
      email: "ayesha@pu.edu.bd",
      password: passwordHash,
      role: "STUDENT",
      accountCategory: "STUDENT",
      accountStatus: "ACTIVE",
      emailVerified: true,
      emailVerifiedAt: new Date(),
      studentProfile: {
        create: {
          studentId: "2023-1-60-014",
          department: "CSE",
          program: "B.Sc.",
          batch: "Spring 2023",
        },
      },
    },
  });

  const faculty1 = await prisma.user.upsert({
    where: { email: "faculty1@pu.edu.bd" },
    update: {},
    create: {
      name: "Dr. Mahmudul Haque",
      email: "faculty1@pu.edu.bd",
      password: passwordHash,
      role: "STUDENT",
      accountCategory: "FACULTY_STAFF",
      accountStatus: "ACTIVE",
      emailVerified: true,
      emailVerifiedAt: new Date(),
      facultyStaffProfile: {
        create: {
          employeeId: "EMP-1008",
          department: "CSE",
          designation: "Associate Professor",
        },
      },
    },
  });

  const admin = await prisma.user.upsert({
    where: { email: "admin@pu.edu.bd" },
    update: {},
    create: {
      name: "System Admin",
      email: "admin@pu.edu.bd",
      password: passwordHash,
      role: "ADMIN",
      accountCategory: "FACULTY_STAFF",
      accountStatus: "ACTIVE",
      emailVerified: true,
      emailVerifiedAt: new Date(),
    },
  });

  const roomSeedData: {
    name: string;
    type: RoomType;
    floor: string;
    capacity: number;
    building: string;
  }[] = [
    { name: "CSE-101 Lecture Hall", type: "CLASSROOM", floor: "1st Floor", capacity: 60, building: "Academic Block A" },
    { name: "CSE-102 Smart Classroom", type: "CLASSROOM", floor: "1st Floor", capacity: 50, building: "Academic Block A" },
    { name: "EEE-105 Lecture Room", type: "CLASSROOM", floor: "1st Floor", capacity: 45, building: "Academic Block B" },
    { name: "BBA-201 Case Room", type: "CLASSROOM", floor: "2nd Floor", capacity: 55, building: "Business Tower" },
    { name: "Cybersecurity & Networks Lab", type: "LAB", floor: "2nd Floor", capacity: 36, building: "Engineering Wing" },
    { name: "AI & Robotics Lab", type: "LAB", floor: "3rd Floor", capacity: 30, building: "Engineering Wing" },
    { name: "Embedded Systems Lab", type: "LAB", floor: "2nd Floor", capacity: 32, building: "Engineering Wing" },
    { name: "Database & Cloud Lab", type: "LAB", floor: "3rd Floor", capacity: 40, building: "Engineering Wing" },
    { name: "Central Seminar Hall", type: "SEMINAR", floor: "4th Floor", capacity: 120, building: "Admin & Library Tower" },
    { name: "Executive Conference Room", type: "SEMINAR", floor: "2nd Floor", capacity: 24, building: "Admin & Library Tower" },
    { name: "Faculty Research Colloquium", type: "SEMINAR", floor: "5th Floor", capacity: 40, building: "Admin & Library Tower" },
    { name: "Auditorium Annex B", type: "SEMINAR", floor: "Ground Floor", capacity: 180, building: "Central Complex" },
  ];

  const rooms = [];
  for (const r of roomSeedData) {
    const room = await prisma.room.upsert({
      where: { name: r.name },
      update: {},
      create: r,
    });
    rooms.push(room);
  }

  const today = getTodayDate();
  const bookingSeeds: {
    id: string;
    roomIdx: number;
    userId: string;
    startTime: string;
    endTime: string;
    purpose: string;
    status: BookingStatus;
    checkInOtp?: string;
    checkedIn?: boolean;
  }[] = [
    { id: "seed-bk-01", roomIdx: 0, userId: student1.id, startTime: "09:00", endTime: "10:30", purpose: "Data Structures & Algorithms Review", status: "APPROVED", checkInOtp: "482910", checkedIn: false },
    { id: "seed-bk-02", roomIdx: 0, userId: student2.id, startTime: "11:00", endTime: "12:30", purpose: "Software Engineering Sprint Demo", status: "PENDING" },
    { id: "seed-bk-03", roomIdx: 1, userId: faculty1.id, startTime: "10:00", endTime: "11:30", purpose: "Operating Systems Makeup Class", status: "APPROVED", checkInOtp: "194820", checkedIn: true },
    { id: "seed-bk-04", roomIdx: 2, userId: student1.id, startTime: "13:00", endTime: "14:30", purpose: "Digital Logic Study Group", status: "PENDING" },
    { id: "seed-bk-05", roomIdx: 3, userId: student2.id, startTime: "09:30", endTime: "11:00", purpose: "Business Case Competition Prep", status: "APPROVED", checkInOtp: "558201", checkedIn: false },
    { id: "seed-bk-06", roomIdx: 4, userId: student1.id, startTime: "14:00", endTime: "16:00", purpose: "Penetration Testing Lab Practice", status: "PENDING" },
    { id: "seed-bk-07", roomIdx: 4, userId: faculty1.id, startTime: "10:00", endTime: "12:00", purpose: "Network Forensics Workshop", status: "APPROVED", checkInOtp: "774120", checkedIn: false },
    { id: "seed-bk-08", roomIdx: 5, userId: student2.id, startTime: "15:00", endTime: "17:00", purpose: "Computer Vision Capstone Training", status: "APPROVED", checkInOtp: "339012", checkedIn: false },
    { id: "seed-bk-09", roomIdx: 6, userId: student1.id, startTime: "11:00", endTime: "12:30", purpose: "Microcontroller Firmware Testing", status: "REJECTED" },
    { id: "seed-bk-10", roomIdx: 7, userId: faculty1.id, startTime: "14:00", endTime: "15:30", purpose: "Distributed SQL Indexing Seminar", status: "APPROVED", checkInOtp: "662194", checkedIn: true },
    { id: "seed-bk-11", roomIdx: 8, userId: student2.id, startTime: "10:00", endTime: "12:00", purpose: "IEEE Student Branch Tech Talk", status: "APPROVED", checkInOtp: "739204", checkedIn: true },
    { id: "seed-bk-12", roomIdx: 8, userId: student1.id, startTime: "16:00", endTime: "18:00", purpose: "Programming Contest Orientation", status: "PENDING" },
    { id: "seed-bk-13", roomIdx: 9, userId: admin.id, startTime: "09:00", endTime: "10:00", purpose: "Departmental Scheduling Review", status: "APPROVED", checkInOtp: "881034", checkedIn: true },
    { id: "seed-bk-14", roomIdx: 10, userId: faculty1.id, startTime: "13:30", endTime: "15:00", purpose: "AI Ethics Faculty Colloquium", status: "PENDING" },
    { id: "seed-bk-15", roomIdx: 11, userId: student2.id, startTime: "11:30", endTime: "13:00", purpose: "Cultural Club Rehearsal", status: "CANCELLED" },
    { id: "seed-bk-16", roomIdx: 11, userId: student1.id, startTime: "15:00", endTime: "17:00", purpose: "Annual Hackathon Kickoff", status: "APPROVED", checkInOtp: "910283", checkedIn: false },
  ];

  for (const b of bookingSeeds) {
    const room = rooms[b.roomIdx];
    if (!room) continue;
    await prisma.booking.upsert({
      where: { id: b.id },
      update: {},
      create: {
        id: b.id,
        roomId: room.id,
        userId: b.userId,
        date: today,
        startTime: b.startTime,
        endTime: b.endTime,
        purpose: b.purpose,
        status: b.status,
        checkInOtp: b.checkInOtp ?? null,
        checkedIn: b.checkedIn ?? false,
      },
    });
  }

  await prisma.auditLog.upsert({
    where: { id: "seed-audit-01" },
    update: {},
    create: {
      id: "seed-audit-01",
      action: "DATABASE_SEEDED",
      user: admin.email,
      details: "Seeded 4 users, 12 rooms, and 16 bookings",
      hash: "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
    },
  });

  console.log("Seed completed: users, 12 rooms, 16 bookings.");
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
