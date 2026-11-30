"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Eye, EyeOff, KeyRound, Loader2, Lock } from "lucide-react";
import AuthGuard from "@/components/AuthGuard";
import AuthShell from "@/components/AuthShell";
import { forceChangePassword, getPostAuthRoute } from "@/lib/auth";
import { validatePasswordPolicy } from "@/lib/passwordPolicy";

function ChangePasswordForm() {
  const router = useRouter();
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError("");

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
      const updatedUser = await forceChangePassword(newPassword, confirmPassword);
      router.replace(getPostAuthRoute(updatedUser));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update password."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell>
      <div className="mb-6">
        <div className="w-11 h-11 rounded-xl bg-[#E9E2D8] border border-[#E4DBD0] flex items-center justify-center mb-4">
          <KeyRound className="w-5 h-5 text-[#30251F]" />
        </div>
        <h2 className="text-2xl font-bold tracking-tight text-[#30251F]">
          Set New Password
        </h2>
        <p className="text-sm text-[#74665C] mt-1">
          Your password was reset by an administrator. Choose a new password to continue.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 rounded-xl bg-[#A43D2D]/10 border border-[#A43D2D]/30 px-4 py-3 text-sm text-[#A43D2D]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="new-password"
            className="block text-xs font-semibold text-[#30251F] mb-1.5"
          >
            New Password
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-[#74665C] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="new-password"
              type={showNew ? "text" : "password"}
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="At least 8 characters"
              className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-[#FFFFFF] border border-[#E4DBD0] text-sm text-[#30251F] placeholder:text-[#74665C]/60 focus:outline-none focus:ring-2 focus:ring-[#30251F]/20 focus:border-[#30251F]"
            />
            <button
              type="button"
              onClick={() => setShowNew((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#74665C] hover:text-[#30251F] cursor-pointer"
              aria-label={showNew ? "Hide password" : "Show password"}
            >
              {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          <p className="mt-1.5 text-[11px] text-[#74665C]">
            Use at least 8 characters with uppercase, lowercase, and a number or symbol.
          </p>
        </div>

        <div>
          <label
            htmlFor="confirm-password"
            className="block text-xs font-semibold text-[#30251F] mb-1.5"
          >
            Confirm Password
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-[#74665C] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="confirm-password"
              type={showConfirm ? "text" : "password"}
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your new password"
              className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-[#FFFFFF] border border-[#E4DBD0] text-sm text-[#30251F] placeholder:text-[#74665C]/60 focus:outline-none focus:ring-2 focus:ring-[#30251F]/20 focus:border-[#30251F]"
            />
            <button
              type="button"
              onClick={() => setShowConfirm((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#74665C] hover:text-[#30251F] cursor-pointer"
              aria-label={showConfirm ? "Hide password" : "Show password"}
            >
              {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3 px-4 rounded-xl bg-[#30251F] text-[#FFFFFF] font-semibold text-sm hover:bg-[#30251F]/90 disabled:opacity-60 disabled:cursor-not-allowed transition flex items-center justify-center gap-2 cursor-pointer"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>Update Password</span>
        </button>
      </form>
    </AuthShell>
  );
}

export default function ChangePasswordPage() {
  return <AuthGuard>{() => <ChangePasswordForm />}</AuthGuard>;
}
