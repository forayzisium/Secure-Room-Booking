"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  User as UserIcon,
} from "lucide-react";
import AuthGuard from "@/components/AuthGuard";
import Navbar from "@/components/Navbar";
import { changePassword, fetchProfile } from "@/lib/auth";
import {
  getPasswordStrength,
  validatePasswordPolicy,
} from "@/lib/passwordPolicy";
import { AccountCategory, User } from "@/lib/types";

function formatCategoryLabel(category?: AccountCategory): string {
  switch (category) {
    case "FACULTY_STAFF":
      return "Faculty & Staff";
    case "CLUB_ORG":
      return "Club / Organization";
    case "OTHER_MEMBER":
      return "Other Member";
    case "STUDENT":
    default:
      return "Student";
  }
}

function InfoRow({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="rounded-xl bg-[#F5F2EC] border border-[#E4DBD0] px-4 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#74665C]">
        {label}
      </p>
      <p className="text-sm font-medium text-[#30251F] mt-1 break-words">
        {value || "Not provided"}
      </p>
    </div>
  );
}

function ProfileContent({ user }: { user: User }) {
  const [profile, setProfile] = useState<User>(user);
  const [loadingProfile, setLoadingProfile] = useState(true);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [pwError, setPwError] = useState("");
  const [pwSuccess, setPwSuccess] = useState("");
  const [pwLoading, setPwLoading] = useState(false);

  useEffect(() => {
    let active = true;
    fetchProfile()
      .then((fresh) => {
        if (active) setProfile(fresh);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingProfile(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const strength = useMemo(
    () => getPasswordStrength(newPassword),
    [newPassword]
  );

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (pwLoading) return;
    setPwError("");
    setPwSuccess("");

    if (!currentPassword) {
      setPwError("Please enter your current password.");
      return;
    }

    if (currentPassword === newPassword) {
      setPwError("New password must be different from your current password.");
      return;
    }

    const policy = validatePasswordPolicy(newPassword);
    if (!policy.valid) {
      setPwError(policy.message || "New password does not meet security policy.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setPwError("New password and confirm password do not match.");
      return;
    }

    setPwLoading(true);
    try {
      const msg = await changePassword(currentPassword, newPassword);
      setPwSuccess(msg);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      setPwError(
        err instanceof Error ? err.message : "Failed to update password."
      );
    } finally {
      setPwLoading(false);
    }
  };

  const orgMembership = profile.organizationMembership?.[0];

  return (
    <div className="min-h-screen bg-[#F5F2EC] text-[#30251F]">
      <Navbar user={user} />

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#30251F]">
            My Profile
          </h1>
          <p className="text-sm text-[#74665C] mt-1">
            Review your registered account information and manage your password.
          </p>
        </div>

        <section className="rounded-2xl bg-[#FFFFFF] border border-[#E4DBD0] shadow-sm p-5 sm:p-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 mb-6 border-b border-[#E4DBD0]">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-[#E9E2D8] border border-[#E4DBD0] flex items-center justify-center shrink-0">
                <UserIcon className="w-5 h-5 text-[#30251F]" />
              </div>
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-[#30251F] truncate">
                  {profile.name}
                </h2>
                <p className="text-xs text-[#74665C] truncate">
                  {profile.email}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-[#E9E2D8] text-[#30251F]">
                {formatCategoryLabel(profile.accountCategory)}
              </span>
              <span
                className={`px-3 py-1 rounded-full text-xs font-semibold ${
                  profile.emailVerified
                    ? "bg-[#245B3C]/10 text-[#245B3C]"
                    : "bg-[#A43D2D]/10 text-[#A43D2D]"
                }`}
              >
                {profile.emailVerified ? "Verified" : "Unverified"}
              </span>
            </div>
          </div>

          {loadingProfile && (
            <p className="text-xs text-[#74665C] mb-4">
              Syncing latest profile details...
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <InfoRow label="Full Name" value={profile.name} />
            <InfoRow label="Email Address" value={profile.email} />
            <InfoRow label="Phone Number" value={profile.phone} />
            <InfoRow
              label="Account Category"
              value={formatCategoryLabel(profile.accountCategory)}
            />
            <InfoRow label="System Role" value={profile.role} />
            <InfoRow
              label="Account Status"
              value={profile.accountStatus || profile.status || "ACTIVE"}
            />

            {profile.studentProfile && (
              <>
                <InfoRow
                  label="Student ID"
                  value={profile.studentProfile.studentId}
                />
                <InfoRow
                  label="Department"
                  value={profile.studentProfile.department}
                />
                <InfoRow
                  label="Program / Degree"
                  value={profile.studentProfile.program}
                />
                <InfoRow
                  label="Batch / Session"
                  value={profile.studentProfile.batch}
                />
              </>
            )}

            {profile.facultyStaffProfile && (
              <>
                <InfoRow
                  label="Employee ID"
                  value={profile.facultyStaffProfile.employeeId}
                />
                <InfoRow
                  label="Department"
                  value={profile.facultyStaffProfile.department}
                />
                <InfoRow
                  label="Designation"
                  value={profile.facultyStaffProfile.designation}
                />
              </>
            )}

            {orgMembership && (
              <>
                <InfoRow
                  label="Organization Name"
                  value={orgMembership.organization.organizationName}
                />
                <InfoRow label="Position" value={orgMembership.position} />
                <InfoRow
                  label="Representative ID"
                  value={orgMembership.representativeId}
                />
                <InfoRow
                  label="Faculty Advisor"
                  value={orgMembership.organization.facultyAdvisor}
                />
              </>
            )}

            {profile.otherMemberProfile && (
              <>
                <InfoRow
                  label="Member ID"
                  value={profile.otherMemberProfile.memberId}
                />
                <InfoRow
                  label="Department / Office"
                  value={profile.otherMemberProfile.departmentOrOffice}
                />
                <InfoRow
                  label="Member Category"
                  value={profile.otherMemberProfile.memberCategory}
                />
              </>
            )}
          </div>
        </section>

        <section className="rounded-2xl bg-[#FFFFFF] border border-[#E4DBD0] shadow-sm p-5 sm:p-8">
          <div className="flex items-center gap-3 pb-5 mb-6 border-b border-[#E4DBD0]">
            <div className="w-10 h-10 rounded-xl bg-[#E9E2D8] border border-[#E4DBD0] flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4 text-[#30251F]" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#30251F]">
                Change Password
              </h2>
              <p className="text-xs text-[#74665C]">
                Verify your current password to set a new one. Updating your
                password revokes all other active sessions.
              </p>
            </div>
          </div>

          {pwError && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-xl bg-[#A43D2D]/10 border border-[#A43D2D]/30 px-4 py-3 text-sm text-[#A43D2D]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{pwError}</span>
            </div>
          )}

          {pwSuccess && (
            <div className="mb-5 flex items-start gap-2.5 rounded-xl bg-[#245B3C]/10 border border-[#245B3C]/30 px-4 py-3 text-sm text-[#245B3C]">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{pwSuccess}</span>
            </div>
          )}

          <form onSubmit={handlePasswordSubmit} noValidate className="space-y-5">
            <div>
              <label
                htmlFor="current-password"
                className="block text-[13px] font-semibold text-[#30251F] mb-2"
              >
                Current Password <span className="text-[#A43D2D]">*</span>
              </label>
              <div className="relative max-w-md">
                <input
                  id="current-password"
                  type={showCurrent ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter your current password"
                  className="w-full h-12 pl-4 pr-11 rounded-xl bg-[#FFFFFF] border border-[#E4DBD0] text-sm text-[#30251F] placeholder:text-[#74665C]/60 focus:outline-none focus:ring-2 focus:ring-[#30251F]/20 focus:border-[#30251F] transition"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((prev) => !prev)}
                  aria-label={
                    showCurrent
                      ? "Hide current password"
                      : "Show current password"
                  }
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-[#74665C] hover:text-[#30251F] cursor-pointer"
                >
                  {showCurrent ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label
                  htmlFor="new-password"
                  className="block text-[13px] font-semibold text-[#30251F] mb-2"
                >
                  New Password <span className="text-[#A43D2D]">*</span>
                </label>
                <div className="relative">
                  <input
                    id="new-password"
                    type={showNew ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full h-12 pl-4 pr-11 rounded-xl bg-[#FFFFFF] border border-[#E4DBD0] text-sm text-[#30251F] placeholder:text-[#74665C]/60 focus:outline-none focus:ring-2 focus:ring-[#30251F]/20 focus:border-[#30251F] transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew((prev) => !prev)}
                    aria-label={
                      showNew ? "Hide new password" : "Show new password"
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-[#74665C] hover:text-[#30251F] cursor-pointer"
                  >
                    {showNew ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                {newPassword && (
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
              </div>

              <div>
                <label
                  htmlFor="confirm-new-password"
                  className="block text-[13px] font-semibold text-[#30251F] mb-2"
                >
                  Confirm New Password <span className="text-[#A43D2D]">*</span>
                </label>
                <div className="relative">
                  <input
                    id="confirm-new-password"
                    type={showConfirm ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className={`w-full h-12 pl-4 pr-11 rounded-xl bg-[#FFFFFF] border text-sm text-[#30251F] placeholder:text-[#74665C]/60 focus:outline-none focus:ring-2 transition ${
                      confirmPassword.length > 0 &&
                      newPassword === confirmPassword
                        ? "border-[#245B3C] focus:border-[#245B3C] focus:ring-[#245B3C]/20"
                        : confirmPassword.length > 0 &&
                          newPassword !== confirmPassword
                        ? "border-[#A43D2D] focus:border-[#A43D2D] focus:ring-[#A43D2D]/20"
                        : "border-[#E4DBD0] focus:border-[#30251F] focus:ring-[#30251F]/20"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((prev) => !prev)}
                    aria-label={
                      showConfirm
                        ? "Hide confirm password"
                        : "Show confirm password"
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-[#74665C] hover:text-[#30251F] cursor-pointer"
                  >
                    {showConfirm ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>

                {confirmPassword.length > 0 &&
                newPassword === confirmPassword ? (
                  <p className="mt-1.5 text-xs font-medium text-[#245B3C] flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Passwords match</span>
                  </p>
                ) : confirmPassword.length > 0 &&
                  newPassword !== confirmPassword ? (
                  <p className="mt-1.5 text-xs font-medium text-[#A43D2D] flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>Passwords do not match</span>
                  </p>
                ) : null}
              </div>
            </div>

            <p className="text-xs text-[#74665C]">
              Use at least 8 characters including uppercase, lowercase, and a
              number or special character.
            </p>

            <button
              type="submit"
              disabled={pwLoading}
              className="w-full sm:w-auto px-6 h-12 rounded-xl bg-[#30251F] text-[#FFFFFF] font-semibold text-sm hover:bg-[#30251F]/90 disabled:opacity-60 disabled:cursor-not-allowed transition flex items-center justify-center gap-2 cursor-pointer"
            >
              {pwLoading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{pwLoading ? "Updating..." : "Update Password"}</span>
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <AuthGuard>{(user) => <ProfileContent user={user} />}</AuthGuard>
  );
}
