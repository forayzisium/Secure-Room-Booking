import bcrypt from "bcryptjs";
import { PrismaClient, BookingStatus, RoomType } from "@prisma/client";
import { parseBookingWindowUtc, getUtcTodayDate } from "../src/lib/time";

const prisma = new PrismaClient();

function getUtcDateOffset(days: number): string {
  const now = new Date();
  now.setUTCDate(now.getUTCDate() + days);
  return getUtcTodayDate(now);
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

  const clubOrg = await prisma.organization.upsert({
    where: { organizationName: "PU Computer Club" },
    update: {},
    create: {
      organizationName: "PU Computer Club",
      organizationType: "CLUB",
      facultyAdvisor: "Dr. Mahmudul Haque",
      verificationStatus: "VERIFIED",
    },
  });

  const club1 = await prisma.user.upsert({
    where: { email: "club1@pu.edu.bd" },
    update: {},
    create: {
      name: "PU Computer Club Rep",
      email: "club1@pu.edu.bd",
      password: passwordHash,
      role: "STUDENT",
      accountCategory: "CLUB_ORG",
      accountStatus: "ACTIVE",
      emailVerified: true,
      emailVerifiedAt: new Date(),
      organizationMembership: {
        create: {
          organizationId: clubOrg.id,
          position: "President",
          representativeId: "CLUB-2026-001",
          membershipStatus: "VERIFIED",
        },
      },
    },
  });
  void club1;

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
    const defaultFacilities =
      r.type === "LAB"
        ? ["AC", "Computers", "Projector", "Wi-Fi"]
        : r.type === "SEMINAR"
          ? ["AC", "Projector", "Sound System", "Wi-Fi"]
          : ["AC", "Projector", "Whiteboard", "Wi-Fi"];

    const room = await prisma.room.upsert({
      where: { name: r.name },
      update: {
        isActive: true,
        status: "AVAILABLE",
        isArchived: false,
        facilities: defaultFacilities,
      },
      create: {
        ...r,
        isActive: true,
        status: "AVAILABLE",
        isArchived: false,
        facilities: defaultFacilities,
      },
    });
    rooms.push(room);
  }

  const targetDate = getUtcDateOffset(1);
  const bookingSeeds: {
    id: string;
    roomIdx: number;
    userId: string;
    startTime: string;
    endTime: string;
    purpose: string;
    participantCount: number;
    status: BookingStatus;
    checkInOtp?: string;
    checkedIn?: boolean;
    rejectionReason?: string;
  }[] = [
    // 9 APPROVED (non-overlapping per room)
    { id: "seed-bk-01", roomIdx: 0, userId: student1.id, startTime: "09:00", endTime: "10:30", purpose: "Data Structures & Algorithms Review", participantCount: 35, status: "APPROVED", checkInOtp: "482910", checkedIn: false },
    { id: "seed-bk-03", roomIdx: 1, userId: faculty1.id, startTime: "10:00", endTime: "11:30", purpose: "Operating Systems Makeup Class", participantCount: 40, status: "APPROVED", checkInOtp: "194820", checkedIn: true },
    { id: "seed-bk-05", roomIdx: 3, userId: student2.id, startTime: "09:30", endTime: "11:00", purpose: "Business Case Competition Prep", participantCount: 25, status: "APPROVED", checkInOtp: "558201", checkedIn: false },
    { id: "seed-bk-07", roomIdx: 4, userId: faculty1.id, startTime: "10:00", endTime: "12:00", purpose: "Network Forensics Workshop", participantCount: 28, status: "APPROVED", checkInOtp: "774120", checkedIn: false },
    { id: "seed-bk-08", roomIdx: 5, userId: student2.id, startTime: "15:00", endTime: "17:00", purpose: "Computer Vision Capstone Training", participantCount: 18, status: "APPROVED", checkInOtp: "339012", checkedIn: false },
    { id: "seed-bk-10", roomIdx: 7, userId: faculty1.id, startTime: "14:00", endTime: "15:30", purpose: "Distributed SQL Indexing Seminar", participantCount: 30, status: "APPROVED", checkInOtp: "662194", checkedIn: true },
    { id: "seed-bk-11", roomIdx: 8, userId: student2.id, startTime: "10:00", endTime: "12:00", purpose: "IEEE Student Branch Tech Talk", participantCount: 95, status: "APPROVED", checkInOtp: "739204", checkedIn: true },
    { id: "seed-bk-13", roomIdx: 9, userId: faculty1.id, startTime: "09:00", endTime: "10:00", purpose: "Departmental Scheduling Review", participantCount: 14, status: "APPROVED", checkInOtp: "881034", checkedIn: true },
    { id: "seed-bk-16", roomIdx: 11, userId: student1.id, startTime: "15:00", endTime: "17:00", purpose: "Annual Hackathon Kickoff", participantCount: 120, status: "APPROVED", checkInOtp: "910283", checkedIn: false },

    // 7 PENDING (non-overlapping with any APPROVED or other PENDING on same room)
    { id: "seed-bk-02", roomIdx: 0, userId: student2.id, startTime: "11:00", endTime: "12:30", purpose: "Software Engineering Sprint Demo", participantCount: 30, status: "PENDING" },
    { id: "seed-bk-04", roomIdx: 2, userId: student1.id, startTime: "13:00", endTime: "14:30", purpose: "Digital Logic Study Group", participantCount: 22, status: "PENDING" },
    { id: "seed-bk-06", roomIdx: 4, userId: student1.id, startTime: "14:00", endTime: "16:00", purpose: "Penetration Testing Lab Practice", participantCount: 20, status: "PENDING" },
    { id: "seed-bk-12", roomIdx: 8, userId: student1.id, startTime: "16:00", endTime: "18:00", purpose: "Programming Contest Orientation", participantCount: 80, status: "PENDING" },
    { id: "seed-bk-14", roomIdx: 10, userId: faculty1.id, startTime: "13:30", endTime: "15:00", purpose: "AI Ethics Faculty Colloquium", participantCount: 24, status: "PENDING" },
    { id: "seed-bk-17", roomIdx: 1, userId: student2.id, startTime: "13:00", endTime: "14:30", purpose: "Database Normalization Clinic", participantCount: 32, status: "PENDING" },
    { id: "seed-bk-18", roomIdx: 6, userId: student1.id, startTime: "14:00", endTime: "15:30", purpose: "IoT Sensor Calibration Session", participantCount: 16, status: "PENDING" },

    // 4 REJECTED (non-blocking)
    { id: "seed-bk-09", roomIdx: 6, userId: student1.id, startTime: "11:00", endTime: "12:30", purpose: "Microcontroller Firmware Testing", participantCount: 18, status: "REJECTED", rejectionReason: "Lab reserved for hardware maintenance" },
    { id: "seed-bk-19", roomIdx: 2, userId: student2.id, startTime: "09:00", endTime: "10:30", purpose: "Unscheduled Quiz Session", participantCount: 40, status: "REJECTED", rejectionReason: "Requires faculty sponsor approval" },
    { id: "seed-bk-20", roomIdx: 5, userId: student1.id, startTime: "10:00", endTime: "11:30", purpose: "Drone Assembly Meetup", participantCount: 22, status: "REJECTED", rejectionReason: "Safety clearance required for robotics bay" },
    { id: "seed-bk-21", roomIdx: 9, userId: student2.id, startTime: "14:00", endTime: "15:30", purpose: "External Sponsor Pitch", participantCount: 12, status: "REJECTED", rejectionReason: "Executive room restricted to faculty committees" },
  ];

  for (const b of bookingSeeds) {
    const room = rooms[b.roomIdx];
    if (!room) continue;
    const { startAt, endAt } = parseBookingWindowUtc(targetDate, b.startTime, b.endTime);
    const isReviewed = b.status === "APPROVED" || b.status === "REJECTED";

    await prisma.booking.upsert({
      where: { id: b.id },
      update: {
        date: targetDate,
        startTime: b.startTime,
        endTime: b.endTime,
        startAt,
        endAt,
        participantCount: b.participantCount,
        status: b.status,
        checkInOtp: b.checkInOtp ?? null,
        checkedIn: b.checkedIn ?? false,
        reviewedById: isReviewed ? admin.id : null,
        reviewedAt: isReviewed ? new Date() : null,
        rejectionReason: b.rejectionReason ?? null,
      },
      create: {
        id: b.id,
        roomId: room.id,
        userId: b.userId,
        date: targetDate,
        startTime: b.startTime,
        endTime: b.endTime,
        startAt,
        endAt,
        purpose: b.purpose,
        participantCount: b.participantCount,
        status: b.status,
        checkInOtp: b.checkInOtp ?? null,
        checkedIn: b.checkedIn ?? false,
        reviewedById: isReviewed ? admin.id : null,
        reviewedAt: isReviewed ? new Date() : null,
        rejectionReason: b.rejectionReason ?? null,
      },
    });
  }

  // Backfill any pre-existing bookings that have default startAt == endAt
  const legacyBookings = await prisma.booking.findMany({
    select: { id: true, date: true, startTime: true, endTime: true, startAt: true, endAt: true },
  });
  for (const lb of legacyBookings) {
    if (lb.endAt.getTime() <= lb.startAt.getTime()) {
      try {
        const { startAt, endAt } = parseBookingWindowUtc(lb.date, lb.startTime, lb.endTime);
        await prisma.booking.update({
          where: { id: lb.id },
          data: { startAt, endAt },
        });
      } catch {
        // Ignore malformed legacy rows
      }
    }
  }

  await prisma.auditLog.upsert({
    where: { id: "seed-audit-01" },
    update: {},
    create: {
      id: "seed-audit-01",
      action: "DATABASE_SEEDED",
      user: admin.email,
      details: "Seeded 4 users, 12 rooms, and 20 bookings (7 pending, 9 approved, 4 rejected)",
      hash: "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
    },
  });

  console.log("Seed completed: 4 users, 12 rooms, 20 bookings (7 PENDING, 9 APPROVED, 4 REJECTED).");
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
