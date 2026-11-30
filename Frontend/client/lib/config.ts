export interface DepartmentOption {
  code: string;
  name: string;
}

export const AUTH_CONFIG = {
  brandName: "BoShen",
  platformSubtitle: "Smart Scheduling & Access Platform",
  studentIdPattern: /^[A-Za-z0-9-]{4,20}$/,
  studentIdHint: "4–20 alphanumeric characters or hyphens",
  requireEmployeeId: false,
  departments: [
    { code: "CSE", name: "Computer Science & Engineering" },
    { code: "EEE", name: "Electrical & Electronic Engineering" },
    { code: "BBA", name: "Business Administration" },
    { code: "ENG", name: "English & Humanities" },
    { code: "LAW", name: "Law & Justice" },
    { code: "GEN", name: "General / Other Department" },
  ] as DepartmentOption[],
  programs: [
    "B.Sc.",
    "B.A.",
    "BBA",
    "LL.B.",
    "M.Sc.",
    "MBA",
    "M.A.",
    "Ph.D.",
    "Other",
  ],
  designations: [
    "Lecturer",
    "Assistant Professor",
    "Associate Professor",
    "Professor",
    "Dean",
    "Department Head / Chairperson",
    "Administrative Officer",
    "Administrative Staff",
    "Other",
  ],
  organizationPositions: [
    "President",
    "Vice President",
    "General Secretary",
    "Treasurer",
    "Event Coordinator",
    "Authorized Representative",
    "Other",
  ],
  otherMemberCategories: [
    "Research Fellow",
    "Visiting Scholar",
    "Alumni Member",
    "External Collaborator",
    "Other",
  ],
};
