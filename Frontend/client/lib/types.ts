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
  mustChangePassword?: boolean;
  status?: AccountStatus;
  createdAt?: string;
  studentProfile?: {
    studentId: string;
    department: string;
    program: string;
    batch: string;
  } | null;
  facultyStaffProfile?: {
    employeeId?: string | null;
    department: string;
    designation: string;
  } | null;
  organizationMembership?: Array<{
    position: string;
    representativeId?: string | null;
    membershipStatus: string;
    organization: {
      organizationName: string;
      facultyAdvisor?: string | null;
      verificationStatus: string;
    };
  }>;
  otherMemberProfile?: {
    memberId?: string | null;
    departmentOrOffice: string;
    memberCategory: string;
  } | null;
}

export type RoomType = "CLASSROOM" | "LAB" | "SEMINAR";
export type RoomStatus = "AVAILABLE" | "UNAVAILABLE" | "MAINTENANCE";

export interface Room {
  id: string;
  name: string;
  type: RoomType;
  floor: string;
  capacity: number;
  building: string;
  isActive?: boolean;
  status?: RoomStatus;
  isArchived?: boolean;
  facilities?: string[];
}

export type BookingStatus =
  | "PENDING"
  | "APPROVED"
  | "REJECTED"
  | "CANCELLED"
  | "EXPIRED"
  | "NO_SHOW";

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
