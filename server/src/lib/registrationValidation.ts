import { validatePasswordPolicy } from "./passwordPolicy";

export type AllowedAccountCategory =
  | "STUDENT"
  | "FACULTY_STAFF"
  | "CLUB_ORG"
  | "OTHER_MEMBER";

const ALLOWED_CATEGORIES = new Set<AllowedAccountCategory>([
  "STUDENT",
  "FACULTY_STAFF",
  "CLUB_ORG",
  "OTHER_MEMBER",
]);

export interface ValidatedRegistration {
  accountCategory: AllowedAccountCategory;
  name: string;
  email: string;
  phone: string | null;
  password: string;
  studentProfile?: {
    studentId: string;
    department: string;
    program: string;
    batch: string;
  };
  facultyStaffProfile?: {
    employeeId: string | null;
    department: string;
    designation: string;
  };
  clubOrgProfile?: {
    organizationName: string;
    position: string;
    representativeId: string | null;
    facultyAdvisor: string | null;
  };
  otherMemberProfile?: {
    memberId: string | null;
    departmentOrOffice: string;
    memberCategory: string;
  };
}

function cleanText(val: unknown): string {
  return typeof val === "string" ? val.trim() : "";
}

export function validateRegistrationPayload(
  body: Record<string, unknown>
): { valid: true; data: ValidatedRegistration } | { valid: false; message: string } {
  const category = cleanText(body.accountCategory) as AllowedAccountCategory;
  if (!ALLOWED_CATEGORIES.has(category)) {
    return {
      valid: false,
      message: "Invalid or unsupported account category.",
    };
  }

  const name = cleanText(body.name);
  const email = cleanText(body.email).toLowerCase();
  const phone = cleanText(body.phone) || null;
  const password = typeof body.password === "string" ? body.password : "";

  if (!name) {
    return { valid: false, message: "Full name is required." };
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { valid: false, message: "A valid university email is required." };
  }

  const passwordCheck = validatePasswordPolicy(password);
  if (!passwordCheck.valid) {
    return {
      valid: false,
      message: passwordCheck.message || "Password does not meet security policy.",
    };
  }

  if (category === "STUDENT") {
    const studentId = cleanText(body.studentId);
    const department = cleanText(body.department);
    const program = cleanText(body.program);
    const batch = cleanText(body.batch);

    if (!studentId || !/^[A-Za-z0-9-]{4,20}$/.test(studentId)) {
      return { valid: false, message: "A valid Student ID is required." };
    }
    if (!department || !program || !batch) {
      return {
        valid: false,
        message: "Department, program, and batch are required for Student accounts.",
      };
    }

    return {
      valid: true,
      data: {
        accountCategory: category,
        name,
        email,
        phone,
        password,
        studentProfile: { studentId, department, program, batch },
      },
    };
  }

  if (category === "FACULTY_STAFF") {
    const employeeId = cleanText(body.employeeId) || null;
    const department = cleanText(body.department);
    const designation = cleanText(body.designation);

    if (!department || !designation) {
      return {
        valid: false,
        message: "Department and designation are required for Faculty & Staff accounts.",
      };
    }

    return {
      valid: true,
      data: {
        accountCategory: category,
        name,
        email,
        phone,
        password,
        facultyStaffProfile: { employeeId, department, designation },
      },
    };
  }

  if (category === "CLUB_ORG") {
    const organizationName = cleanText(body.organizationName);
    const position = cleanText(body.position);
    const representativeId = cleanText(body.representativeId) || null;
    const facultyAdvisor = cleanText(body.facultyAdvisor) || null;

    if (!organizationName || !position) {
      return {
        valid: false,
        message:
          "Club / Organization name and representative position are required.",
      };
    }

    return {
      valid: true,
      data: {
        accountCategory: category,
        name,
        email,
        phone,
        password,
        clubOrgProfile: {
          organizationName,
          position,
          representativeId,
          facultyAdvisor,
        },
      },
    };
  }

  const memberId = cleanText(body.memberId) || null;
  const departmentOrOffice = cleanText(body.departmentOrOffice);
  const memberCategory = cleanText(body.memberCategory);

  if (!departmentOrOffice || !memberCategory) {
    return {
      valid: false,
      message:
        "Department / Office and member category are required for Other University Members.",
    };
  }

  return {
    valid: true,
    data: {
      accountCategory: category,
      name,
      email,
      phone,
      password,
      otherMemberProfile: { memberId, departmentOrOffice, memberCategory },
    },
  };
}
