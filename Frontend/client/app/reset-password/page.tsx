"use client";

import { FormEvent, Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
} from "lucide-react";
import AuthShell from "@/components/AuthShell";
import { resetPasswordWithToken } from "@/lib/auth";
import {
  getPasswordStrength,
  validatePasswordPolicy,
} from "@/lib/passwordPolicy";

function ResetPasswordContent() {
  const searchParams = useSearchParams();
  const [token, setToken] = useState(() => searchParams.get("token") || "");

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    if (
      token &&
      typeof window !== "undefined" &&
      window.location.search.includes("token=")
    ) {
      window.history.replaceState({}, "", "/reset-password");
    }
  }, [token]);

  const strength = useMemo(
    () => getPasswordStrength(newPassword),
    [newPassword]
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError("");
    setSuccess("");

    if (!token) {
      setError("This password reset link is invalid. Please request a new link.");
      return;
    }

    const policy = validatePasswordPolicy(newPassword);
    if (!policy.valid) {
      setError(policy.message || "Password does not meet security requirements.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const msg = await resetPasswordWithToken(token, newPassword);
      setSuccess(msg);
      setNewPassword("");
      setConfirmPassword("");
      setToken("");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "This password reset link is invalid. Please request a new link."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell>
      <div className="mb-6">
        <h2 className="text-2xl font-bold tracking-tight text-[#30251F]">
          Reset Password
        </h2>
        <p className="text-sm text-[#74665C] mt-1">
          Create a new password for your BoShen university account.
        </p>
      </div>

      {!token && !success && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 rounded-xl bg-[#A43D2D]/10 border border-[#A43D2D]/30 px-4 py-3 text-sm text-[#A43D2D]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            This password reset link is invalid. Please{" "}
            <Link href="/forgot-password" className="underline font-semibold">
              request a new link
            </Link>
            .
          </span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 rounded-xl bg-[#A43D2D]/10 border border-[#A43D2D]/30 px-4 py-3 text-sm text-[#A43D2D]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p>{error}</p>
            <Link
              href="/forgot-password"
              className="inline-block mt-1.5 text-xs font-semibold underline"
            >
              Request a new reset link
            </Link>
          </div>
        </div>
      )}

      {success ? (
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-xl bg-[#245B3C]/10 border border-[#245B3C]/30 p-4 text-sm text-[#245B3C]">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{success}</span>
          </div>
          <Link
            href="/login"
            className="w-full py-3 px-4 rounded-xl bg-[#30251F] text-[#FFFFFF] font-semibold text-sm hover:bg-[#30251F]/90 transition flex items-center justify-center"
          >
            Back to Sign In
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label
              htmlFor="reset-password"
              className="block text-xs font-semibold text-[#30251F] mb-1.5"
            >
              New Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#74665C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="reset-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="w-full pl-10 pr-11 py-2.5 rounded-xl bg-[#FFFFFF] border border-[#E4DBD0] text-sm text-[#30251F] placeholder:text-[#74665C]/60 focus:outline-none focus:ring-2 focus:ring-[#30251F]/20 focus:border-[#30251F]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#74665C] hover:text-[#30251F] cursor-pointer"
              >
                {showPassword ? (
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
                <p className={`text-[11px] font-medium ${strength.textClass}`}>
                  Password strength: {strength.label}
                </p>
              </div>
            )}
          </div>

          <div>
            <label
              htmlFor="reset-confirm-password"
              className="block text-xs font-semibold text-[#30251F] mb-1.5"
            >
              Confirm New Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#74665C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="reset-confirm-password"
                type={showConfirm ? "text" : "password"}
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full pl-10 pr-11 py-2.5 rounded-xl bg-[#FFFFFF] border border-[#E4DBD0] text-sm text-[#30251F] placeholder:text-[#74665C]/60 focus:outline-none focus:ring-2 focus:ring-[#30251F]/20 focus:border-[#30251F]"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((prev) => !prev)}
                aria-label={
                  showConfirm ? "Hide confirm password" : "Show confirm password"
                }
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#74665C] hover:text-[#30251F] cursor-pointer"
              >
                {showConfirm ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || !token}
            className="w-full py-3 px-4 rounded-xl bg-[#30251F] text-[#FFFFFF] font-semibold text-sm hover:bg-[#30251F]/90 disabled:opacity-60 disabled:cursor-not-allowed transition flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{loading ? "Resetting Password..." : "Reset Password"}</span>
          </button>
        </form>
      )}
    </AuthShell>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F5F2EC]" />}>
      <ResetPasswordContent />
    </Suspense>
  );
}
