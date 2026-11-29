export type UserRole = "STUDENT" | "ADMIN";
export type AccountCategory =
  | "STUDENT"
  | "FACULTY_STAFF"
  | "CLUB_ORG"
  | "OTHER_MEMBER";
export type AccountStatus =
  | "ACTIVE"
  | "PENDING"
  | "PENDING_VERIFICATION"
  | "SUSPENDED";

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  accountCategory?: AccountCategory;
  accountStatus?: AccountStatus;
  studentId?: string;
  department?: string;
  phone?: string;
  emailVerified?: boolean;
  status?: AccountStatus;
}

export type RoomType = "CLASSROOM" | "LAB" | "SEMINAR";

export interface Room {
  id: string;
  name: string;
  type: RoomType;
  floor: string;
  capacity: number;
  building: string;
}

export type BookingStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";

export interface Booking {
  id: string;
  roomId: string;
  roomName: string;
  roomType: RoomType;
  userId: string;
  userName: string;
  userEmail: string;
  date: string;
  startTime: string;
  endTime: string;
  purpose: string;
  status: BookingStatus;
  checkInOtp?: string;
  checkedIn?: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  action: string;
  user: string;
  details: string;
  hash: string;
}
