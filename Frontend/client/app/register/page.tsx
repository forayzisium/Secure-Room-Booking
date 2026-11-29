"use client";

import { FormEvent, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  GraduationCap,
  Landmark,
  Loader2,
  UserRound,
  Users,
  X,
} from "lucide-react";
import AuthShell from "@/components/AuthShell";
import { getPostAuthRoute, registerAccount, RegisterPayload } from "@/lib/auth";
import { AUTH_CONFIG } from "@/lib/config";
import {
  getPasswordStrength,
  validatePasswordPolicy,
} from "@/lib/passwordPolicy";
import { AccountCategory } from "@/lib/types";

const ACCOUNT_CATEGORIES: {
  id: AccountCategory;
  title: string;
  description: string;
  icon: typeof GraduationCap;
}[] = [
  {
    id: "STUDENT",
    title: "Student",
    description: "For currently enrolled students.",
    icon: GraduationCap,
  },
  {
    id: "FACULTY_STAFF",
    title: "Faculty & Staff",
    description: "For lecturers, professors and staff members.",
    icon: Users,
  },
  {
    id: "CLUB_ORG",
    title: "Club / Organization",
    description: "For authorized representatives of clubs and organizations.",
    icon: Landmark,
  },
  {
    id: "OTHER_MEMBER",
    title: "Other Member",
    description: "For other eligible members.",
    icon: UserRound,
  },
];

type FieldErrors = Record<string, string>;

const INPUT_CLASS =
  "w-full h-12 px-4 rounded-xl bg-[#FFFFFF] border border-[#E4DBD0] text-[15px] text-[#30251F] placeholder:text-[#74665C]/60 focus:outline-none focus:ring-2 focus:ring-[#30251F]/20 focus:border-[#30251F] transition";

const SELECT_CLASS =
  "appearance-none w-full h-12 pl-4 pr-11 rounded-xl bg-[#FFFFFF] border border-[#E4DBD0] text-[15px] text-[#30251F] focus:outline-none focus:ring-2 focus:ring-[#30251F]/20 focus:border-[#30251F] transition cursor-pointer";

const LABEL_CLASS = "block text-[13px] font-semibold text-[#30251F] mb-2";

export default function RegisterPage() {
  const router = useRouter();
  const [category, setCategory] = useState<AccountCategory>("STUDENT");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [studentId, setStudentId] = useState("");
  const [department, setDepartment] = useState("");
  const [program, setProgram] = useState("");
  const [batch, setBatch] = useState("");

  const [employeeId, setEmployeeId] = useState("");
  const [designation, setDesignation] = useState("");

  const [organizationName, setOrganizationName] = useState("");
  const [position, setPosition] = useState("");
  const [repIdentityType, setRepIdentityType] = useState<"STUDENT" | "STAFF">(
    "STUDENT"
  );
  const [representativeId, setRepresentativeId] = useState("");
  const [facultyAdvisor, setFacultyAdvisor] = useState("");

  const [memberId, setMemberId] = useState("");
  const [departmentOrOffice, setDepartmentOrOffice] = useState("");
  const [memberCategory, setMemberCategory] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [legalModal, setLegalModal] = useState<"terms" | "privacy" | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const strength = useMemo(() => getPasswordStrength(password), [password]);

  const handleCategoryChange = (next: AccountCategory) => {
    setCategory(next);
    setFieldErrors({});
    setFormError("");
  };

  const validate = (): FieldErrors => {
    const errs: FieldErrors = {};

    if (!name.trim()) {
      errs.name =
        category === "CLUB_ORG"
          ? "Representative full name is required."
          : "Full name is required.";
    }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errs.email = "Enter a valid email address.";
    }

    if (category === "STUDENT") {
      if (!studentId.trim()) {
        errs.studentId = "Student ID is required.";
      } else if (!AUTH_CONFIG.studentIdPattern.test(studentId.trim())) {
        errs.studentId = `Enter a valid Student ID (${AUTH_CONFIG.studentIdHint}).`;
      }
      if (!department) errs.department = "Please select your department.";
      if (!program) errs.program = "Please select your program / degree.";
      if (!batch.trim()) errs.batch = "Batch / session is required.";
    }

    if (category === "FACULTY_STAFF") {
      if (!department) errs.department = "Please select your department.";
      if (!designation) errs.designation = "Please select your designation.";
      if (AUTH_CONFIG.requireEmployeeId && !employeeId.trim()) {
        errs.employeeId = "Employee ID is required.";
      }
    }

    if (category === "CLUB_ORG") {
      if (!organizationName.trim()) {
        errs.organizationName = "Club / Organization name is required.";
      }
      if (!position) errs.position = "Please select your position.";
    }

    if (category === "OTHER_MEMBER") {
      if (!departmentOrOffice.trim()) {
        errs.departmentOrOffice = "Department or office is required.";
      }
      if (!memberCategory) {
        errs.memberCategory = "Please select a member category.";
      }
    }

    const policy = validatePasswordPolicy(password);
    if (!policy.valid) {
      errs.password = policy.message || "Password does not meet security policy.";
    }
    if (confirmPassword !== password) {
      errs.confirmPassword = "Passwords do not match.";
    }
    if (!acceptedTerms) {
      errs.terms = "You must accept the Terms & Conditions to create an account.";
    }
    return errs;
  };

  const buildCategoryPayload = (): RegisterPayload => {
    const base = {
      name: name.trim(),
      email: email.trim().toLowerCase(),
      phone: phone.trim() || undefined,
      password,
    };

    if (category === "STUDENT") {
      return {
        ...base,
        accountCategory: "STUDENT",
        studentId: studentId.trim(),
        department,
        program,
        batch: batch.trim(),
      };
    }

    if (category === "FACULTY_STAFF") {
      return {
        ...base,
        accountCategory: "FACULTY_STAFF",
        employeeId: employeeId.trim() || undefined,
        department,
        designation,
      };
    }

    if (category === "CLUB_ORG") {
      return {
        ...base,
        accountCategory: "CLUB_ORG",
        organizationName: organizationName.trim(),
        position,
        representativeId: representativeId.trim() || undefined,
        facultyAdvisor: facultyAdvisor.trim() || undefined,
      };
    }

    return {
      ...base,
      accountCategory: "OTHER_MEMBER",
      memberId: memberId.trim() || undefined,
      departmentOrOffice: departmentOrOffice.trim(),
      memberCategory,
    };
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (loading) return;

    setFormError("");
    setSuccessMessage("");
    const errs = validate();
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setLoading(true);
    try {
      const payload = buildCategoryPayload();
      const result = await registerAccount(payload);

      if (result.requiresVerification) {
        router.push(
          `/verify-email?email=${encodeURIComponent(result.user.email)}`
        );
        return;
      }

      if (
        result.user.accountStatus === "PENDING_VERIFICATION" ||
        result.user.status === "PENDING"
      ) {
        router.push("/pending-approval");
        return;
      }

      if (result.token) {
        router.push(getPostAuthRoute(result.user));
        return;
      }

      setSuccessMessage("Account created. Please sign in to continue.");
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Unable to complete registration."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell wide>
      <div className="mb-8">
        <h2 className="text-2xl sm:text-[28px] font-bold tracking-tight text-[#30251F] leading-tight">
          Account Registration
        </h2>
        <p className="text-sm sm:text-[15px] text-[#74665C] mt-2 leading-relaxed">
          Create your account and get started with {AUTH_CONFIG.brandName}.
        </p>
      </div>

      <div className="mb-8">
        <div
          role="radiogroup"
          aria-label="Account Type"
          className="grid grid-cols-1 sm:grid-cols-2 gap-3.5"
        >
          {ACCOUNT_CATEGORIES.map((item) => {
            const Icon = item.icon;
            const selected = category === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => handleCategoryChange(item.id)}
                className={`relative h-full text-left p-4 rounded-xl border transition duration-150 focus:outline-none focus:ring-2 focus:ring-[#30251F]/25 cursor-pointer flex items-start gap-3.5 ${
                  selected
                    ? "bg-[#30251F] text-[#FFFFFF] border-[#30251F]"
                    : "bg-[#F5F2EC]/65 text-[#30251F] border-[#E4DBD0] hover:bg-[#E9E2D8]/55 hover:border-[#74665C]/40"
                }`}
              >
                <div
                  className={`p-2.5 rounded-lg shrink-0 ${
                    selected
                      ? "bg-[#FFFFFF]/15 text-[#FFFFFF]"
                      : "bg-[#FFFFFF] text-[#30251F] border border-[#E4DBD0]"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0 pr-5">
                  <p className="text-sm font-semibold leading-snug">
                    {item.title}
                  </p>
                  <p
                    className={`text-xs mt-1 leading-relaxed ${
                      selected ? "text-[#F5F2EC]/85" : "text-[#74665C]"
                    }`}
                  >
                    {item.description}
                  </p>
                </div>
                {selected && (
                  <span className="absolute top-3.5 right-3.5 w-5 h-5 rounded-full bg-[#FFFFFF] text-[#30251F] flex items-center justify-center">
                    <Check className="w-3 h-3 stroke-[2.75]" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {formError && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-2.5 rounded-xl bg-[#A43D2D]/10 border border-[#A43D2D]/30 px-4 py-3 text-sm text-[#A43D2D]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{formError}</span>
        </div>
      )}

      {successMessage && (
        <div className="mb-6 flex items-start gap-2.5 rounded-xl bg-[#245B3C]/10 border border-[#245B3C]/30 px-4 py-3 text-sm text-[#245B3C]">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{successMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-8">
        <section className="space-y-5">
          <h3 className="text-sm font-semibold text-[#30251F] border-b border-[#E4DBD0] pb-2.5">
            Personal Information
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label htmlFor="reg-name" className={LABEL_CLASS}>
                {category === "CLUB_ORG"
                  ? "Representative Full Name"
                  : "Full Name"}{" "}
                <span className="text-[#A43D2D]">*</span>
              </label>
              <input
                id="reg-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Tasnimul Hasan"
                className={INPUT_CLASS}
              />
              {fieldErrors.name && (
                <p className="mt-1.5 text-xs text-[#A43D2D]">
                  {fieldErrors.name}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="reg-email" className={LABEL_CLASS}>
                Email Address <span className="text-[#A43D2D]">*</span>
              </label>
              <input
                id="reg-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@institution.edu"
                className={INPUT_CLASS}
              />
              {fieldErrors.email && (
                <p className="mt-1.5 text-xs text-[#A43D2D]">
                  {fieldErrors.email}
                </p>
              )}
            </div>
          </div>

          {category === "STUDENT" && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label htmlFor="reg-student-id" className={LABEL_CLASS}>
                    Student ID <span className="text-[#A43D2D]">*</span>
                  </label>
                  <input
                    id="reg-student-id"
                    type="text"
                    required
                    value={studentId}
                    onChange={(e) => setStudentId(e.target.value)}
                    placeholder="e.g. 2023-1-60-042"
                    className={INPUT_CLASS}
                  />
                  {fieldErrors.studentId && (
                    <p className="mt-1.5 text-xs text-[#A43D2D]">
                      {fieldErrors.studentId}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="reg-department" className={LABEL_CLASS}>
                    Department <span className="text-[#A43D2D]">*</span>
                  </label>
                  <div className="relative">
                    <select
                      id="reg-department"
                      required
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      className={SELECT_CLASS}
                    >
                      <option value="">Select department</option>
                      {AUTH_CONFIG.departments.map((dept) => (
                        <option key={dept.code} value={dept.code}>
                          {dept.code} — {dept.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-[#74665C] absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                  {fieldErrors.department && (
                    <p className="mt-1.5 text-xs text-[#A43D2D]">
                      {fieldErrors.department}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label htmlFor="reg-program" className={LABEL_CLASS}>
                    Program / Degree <span className="text-[#A43D2D]">*</span>
                  </label>
                  <div className="relative">
                    <select
                      id="reg-program"
                      required
                      value={program}
                      onChange={(e) => setProgram(e.target.value)}
                      className={SELECT_CLASS}
                    >
                      <option value="">Select program</option>
                      {AUTH_CONFIG.programs.map((prog) => (
                        <option key={prog} value={prog}>
                          {prog}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-[#74665C] absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                  {fieldErrors.program && (
                    <p className="mt-1.5 text-xs text-[#A43D2D]">
                      {fieldErrors.program}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="reg-batch" className={LABEL_CLASS}>
                    Batch / Session <span className="text-[#A43D2D]">*</span>
                  </label>
                  <input
                    id="reg-batch"
                    type="text"
                    required
                    value={batch}
                    onChange={(e) => setBatch(e.target.value)}
                    placeholder="e.g. Spring 2024"
                    className={INPUT_CLASS}
                  />
                  {fieldErrors.batch && (
                    <p className="mt-1.5 text-xs text-[#A43D2D]">
                      {fieldErrors.batch}
                    </p>
                  )}
                </div>
              </div>
            </>
          )}

          {category === "FACULTY_STAFF" && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label htmlFor="reg-employee-id" className={LABEL_CLASS}>
                    Employee ID{" "}
                    <span className="font-normal text-[#74665C]">
                      ({AUTH_CONFIG.requireEmployeeId ? "Required" : "Optional"})
                    </span>
                  </label>
                  <input
                    id="reg-employee-id"
                    type="text"
                    value={employeeId}
                    onChange={(e) => setEmployeeId(e.target.value)}
                    placeholder="e.g. EMP-1042"
                    className={INPUT_CLASS}
                  />
                  {fieldErrors.employeeId && (
                    <p className="mt-1.5 text-xs text-[#A43D2D]">
                      {fieldErrors.employeeId}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="reg-department" className={LABEL_CLASS}>
                    Department <span className="text-[#A43D2D]">*</span>
                  </label>
                  <div className="relative">
                    <select
                      id="reg-department"
                      required
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      className={SELECT_CLASS}
                    >
                      <option value="">Select department</option>
                      {AUTH_CONFIG.departments.map((dept) => (
                        <option key={dept.code} value={dept.code}>
                          {dept.code} — {dept.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-[#74665C] absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                  {fieldErrors.department && (
                    <p className="mt-1.5 text-xs text-[#A43D2D]">
                      {fieldErrors.department}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="reg-designation" className={LABEL_CLASS}>
                  Designation <span className="text-[#A43D2D]">*</span>
                </label>
                <div className="relative">
                  <select
                    id="reg-designation"
                    required
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    className={SELECT_CLASS}
                  >
                    <option value="">Select designation</option>
                    {AUTH_CONFIG.designations.map((desig) => (
                      <option key={desig} value={desig}>
                        {desig}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-[#74665C] absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
                {fieldErrors.designation && (
                  <p className="mt-1.5 text-xs text-[#A43D2D]">
                    {fieldErrors.designation}
                  </p>
                )}
              </div>
            </>
          )}

          {category === "CLUB_ORG" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label htmlFor="reg-rep-type" className={LABEL_CLASS}>
                  Representative ID Type
                </label>
                <div className="relative">
                  <select
                    id="reg-rep-type"
                    value={repIdentityType}
                    onChange={(e) =>
                      setRepIdentityType(e.target.value as "STUDENT" | "STAFF")
                    }
                    className={SELECT_CLASS}
                  >
                    <option value="STUDENT">Student</option>
                    <option value="STAFF">Employee</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-[#74665C] absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div>
                <label htmlFor="reg-rep-id" className={LABEL_CLASS}>
                  {repIdentityType === "STUDENT" ? "Student ID" : "Employee ID"}{" "}
                  <span className="font-normal text-[#74665C]">(Optional)</span>
                </label>
                <input
                  id="reg-rep-id"
                  type="text"
                  value={representativeId}
                  onChange={(e) => setRepresentativeId(e.target.value)}
                  placeholder={
                    repIdentityType === "STUDENT"
                      ? "e.g. 2023-1-60-042"
                      : "e.g. EMP-1042"
                  }
                  className={INPUT_CLASS}
                />
              </div>
            </div>
          )}

          {category === "OTHER_MEMBER" && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label htmlFor="reg-member-id" className={LABEL_CLASS}>
                    Member ID{" "}
                    <span className="font-normal text-[#74665C]">
                      (Optional)
                    </span>
                  </label>
                  <input
                    id="reg-member-id"
                    type="text"
                    value={memberId}
                    onChange={(e) => setMemberId(e.target.value)}
                    placeholder="e.g. MEM-204"
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label htmlFor="reg-dept-office" className={LABEL_CLASS}>
                    Department / Office <span className="text-[#A43D2D]">*</span>
                  </label>
                  <input
                    id="reg-dept-office"
                    type="text"
                    required
                    value={departmentOrOffice}
                    onChange={(e) => setDepartmentOrOffice(e.target.value)}
                    placeholder="e.g. Research & Innovation Office"
                    className={INPUT_CLASS}
                  />
                  {fieldErrors.departmentOrOffice && (
                    <p className="mt-1.5 text-xs text-[#A43D2D]">
                      {fieldErrors.departmentOrOffice}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="reg-member-category" className={LABEL_CLASS}>
                  Member Category <span className="text-[#A43D2D]">*</span>
                </label>
                <div className="relative">
                  <select
                    id="reg-member-category"
                    required
                    value={memberCategory}
                    onChange={(e) => setMemberCategory(e.target.value)}
                    className={SELECT_CLASS}
                  >
                    <option value="">Select member category</option>
                    {AUTH_CONFIG.otherMemberCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-[#74665C] absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
                {fieldErrors.memberCategory && (
                  <p className="mt-1.5 text-xs text-[#A43D2D]">
                    {fieldErrors.memberCategory}
                  </p>
                )}
              </div>
            </>
          )}

          <div>
            <label htmlFor="reg-phone" className={LABEL_CLASS}>
              Phone Number{" "}
              <span className="font-normal text-[#74665C]">(Optional)</span>
            </label>
            <input
              id="reg-phone"
              type="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g. +880 1XXX-XXXXXX"
              className={INPUT_CLASS}
            />
          </div>
        </section>

        {category === "CLUB_ORG" && (
          <section className="space-y-5">
            <h3 className="text-sm font-semibold text-[#30251F] border-b border-[#E4DBD0] pb-2.5">
              Organization Information
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label htmlFor="reg-org-name" className={LABEL_CLASS}>
                  Club / Organization Name{" "}
                  <span className="text-[#A43D2D]">*</span>
                </label>
                <input
                  id="reg-org-name"
                  type="text"
                  required
                  value={organizationName}
                  onChange={(e) => setOrganizationName(e.target.value)}
                  placeholder="e.g. Computer Society"
                  className={INPUT_CLASS}
                />
                {fieldErrors.organizationName && (
                  <p className="mt-1.5 text-xs text-[#A43D2D]">
                    {fieldErrors.organizationName}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="reg-position" className={LABEL_CLASS}>
                  Position in Organization{" "}
                  <span className="text-[#A43D2D]">*</span>
                </label>
                <div className="relative">
                  <select
                    id="reg-position"
                    required
                    value={position}
                    onChange={(e) => setPosition(e.target.value)}
                    className={SELECT_CLASS}
                  >
                    <option value="">Select position</option>
                    {AUTH_CONFIG.organizationPositions.map((pos) => (
                      <option key={pos} value={pos}>
                        {pos}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-[#74665C] absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
                {fieldErrors.position && (
                  <p className="mt-1.5 text-xs text-[#A43D2D]">
                    {fieldErrors.position}
                  </p>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="reg-advisor" className={LABEL_CLASS}>
                Faculty Advisor{" "}
                <span className="font-normal text-[#74665C]">(Optional)</span>
              </label>
              <input
                id="reg-advisor"
                type="text"
                value={facultyAdvisor}
                onChange={(e) => setFacultyAdvisor(e.target.value)}
                placeholder="e.g. Dr. Mahmudul Haque"
                className={INPUT_CLASS}
              />
            </div>
          </section>
        )}

        <section className="space-y-5">
          <h3 className="text-sm font-semibold text-[#30251F] border-b border-[#E4DBD0] pb-2.5">
            Account Security
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label htmlFor="reg-password" className={LABEL_CLASS}>
                Password <span className="text-[#A43D2D]">*</span>
              </label>
              <div className="relative">
                <input
                  id="reg-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full h-12 pl-4 pr-11 rounded-xl bg-[#FFFFFF] border border-[#E4DBD0] text-[15px] text-[#30251F] placeholder:text-[#74665C]/60 focus:outline-none focus:ring-2 focus:ring-[#30251F]/20 focus:border-[#30251F] transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-[#74665C] hover:text-[#30251F] cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
              {password && (
                <div className="mt-2 space-y-1">
                  <div className="grid grid-cols-3 gap-1.5">
                    {[1, 2, 3].map((step) => (
                      <div
                        key={step}
                        className={`h-1.5 rounded-full transition-colors ${
                          strength.score >= step
                            ? strength.barClass
                            : "bg-[#E4DBD0]"
                        }`}
                      />
                    ))}
                  </div>
                  <p className={`text-xs font-medium ${strength.textClass}`}>
                    Password strength: {strength.label}
                  </p>
                </div>
              )}
              {fieldErrors.password && (
                <p className="mt-1.5 text-xs text-[#A43D2D]">
                  {fieldErrors.password}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="reg-confirm-password" className={LABEL_CLASS}>
                Confirm Password <span className="text-[#A43D2D]">*</span>
              </label>
              <div className="relative">
                <input
                  id="reg-confirm-password"
                  type={showConfirmPassword ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className={`w-full h-12 pl-4 pr-11 rounded-xl bg-[#FFFFFF] border text-[15px] text-[#30251F] placeholder:text-[#74665C]/60 focus:outline-none focus:ring-2 transition ${
                    confirmPassword.length > 0 && password === confirmPassword
                      ? "border-[#245B3C] focus:border-[#245B3C] focus:ring-[#245B3C]/20"
                      : confirmPassword.length > 0 && password !== confirmPassword
                      ? "border-[#A43D2D] focus:border-[#A43D2D] focus:ring-[#A43D2D]/20"
                      : "border-[#E4DBD0] focus:border-[#30251F] focus:ring-[#30251F]/20"
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={
                    showConfirmPassword
                      ? "Hide confirm password"
                      : "Show confirm password"
                  }
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-[#74665C] hover:text-[#30251F] cursor-pointer"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
              {confirmPassword.length > 0 && password === confirmPassword ? (
                <p className="mt-1.5 text-xs font-medium text-[#245B3C] flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Passwords match</span>
                </p>
              ) : confirmPassword.length > 0 && password !== confirmPassword ? (
                <p className="mt-1.5 text-xs font-medium text-[#A43D2D] flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>Passwords do not match</span>
                </p>
              ) : fieldErrors.confirmPassword ? (
                <p className="mt-1.5 text-xs text-[#A43D2D]">
                  {fieldErrors.confirmPassword}
                </p>
              ) : null}
            </div>
          </div>

          <p className="text-xs text-[#74665C]">
            Use at least 8 characters including uppercase, lowercase, and a
            number or special character.
          </p>
        </section>

        <div className="space-y-5 pt-1">
          <div>
            <label className="inline-flex items-start gap-3 text-sm text-[#74665C] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                className="w-4 h-4 mt-1 rounded border-[#E4DBD0] accent-[#30251F] cursor-pointer shrink-0"
              />
              <span className="leading-relaxed">
                I agree to the{" "}
                <button
                  type="button"
                  onClick={() => setLegalModal("terms")}
                  className="text-[#30251F] font-semibold underline cursor-pointer"
                >
                  Terms &amp; Conditions
                </button>{" "}
                and{" "}
                <button
                  type="button"
                  onClick={() => setLegalModal("privacy")}
                  className="text-[#30251F] font-semibold underline cursor-pointer"
                >
                  Privacy Policy
                </button>
                .
              </span>
            </label>
            {fieldErrors.terms && (
              <p className="mt-1.5 text-xs text-[#A43D2D]">
                {fieldErrors.terms}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full h-[52px] px-5 rounded-xl bg-[#30251F] text-[#FFFFFF] font-semibold text-[15px] hover:bg-[#30251F]/90 focus:outline-none focus:ring-2 focus:ring-[#30251F]/30 disabled:opacity-60 disabled:cursor-not-allowed transition flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{loading ? "Creating Account..." : "Create Account"}</span>
          </button>
        </div>
      </form>

      <div className="mt-7 pt-6 border-t border-[#E4DBD0] text-center">
        <p className="text-sm text-[#74665C]">
          Already have an account?{" "}
          <Link
            href="/login"
            className="text-[#30251F] font-semibold hover:underline"
          >
            Sign In
          </Link>
        </p>
      </div>

      {legalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#30251F]/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#FFFFFF] border border-[#E4DBD0] p-6 shadow-lg">
            <div className="flex items-start justify-between gap-3 mb-3">
              <h3 className="text-lg font-bold text-[#30251F]">
                {legalModal === "terms"
                  ? "Terms & Conditions"
                  : "Privacy Policy"}
              </h3>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                aria-label="Close modal"
                className="p-1 rounded-lg text-[#74665C] hover:text-[#30251F] hover:bg-[#E9E2D8] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2.5 text-sm text-[#74665C] leading-relaxed">
              {legalModal === "terms" ? (
                <>
                  <p>
                    Accounts created on {AUTH_CONFIG.brandName} are individual
                    and non-transferable. Representatives of organizations must
                    maintain accurate affiliation records.
                  </p>
                  <p>
                    Reservations and check-in credentials are subject to
                    institutional verification and scheduling policies.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    {AUTH_CONFIG.brandName} collects your affiliation details
                    solely for account verification, scheduling, and security
                    auditing.
                  </p>
                  <p>
                    Passwords are hashed on the server and are never stored in
                    plain text.
                  </p>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => setLegalModal(null)}
              className="mt-5 w-full h-11 rounded-xl bg-[#30251F] text-[#FFFFFF] text-sm font-semibold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </AuthShell>
  );
}
