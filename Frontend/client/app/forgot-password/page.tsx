"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Mail,
  MailCheck,
  RefreshCw,
} from "lucide-react";
import AuthShell from "@/components/AuthShell";
import { requestPasswordReset } from "@/lib/auth";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sentMessage, setSentMessage] = useState("");
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const submitResetRequest = async () => {
    if (loading || cooldown > 0) return;
    setError("");

    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError("Please enter a valid email address.");
      return;
    }

    setLoading(true);
    try {
      const responseMsg = await requestPasswordReset(trimmed);
      setSentMessage(responseMsg);
      setCooldown(60);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to process password reset request."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await submitResetRequest();
  };

  if (sentMessage) {
    return (
      <AuthShell>
        <div className="space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-[#E9E2D8] border border-[#E4DBD0] flex items-center justify-center">
            <MailCheck className="w-6 h-6 text-[#30251F]" />
          </div>

          <div>
            <h2 className="text-2xl font-bold tracking-tight text-[#30251F]">
              Check Your Inbox
            </h2>
            <p className="text-sm text-[#74665C] mt-1.5 leading-relaxed">
              {sentMessage}
            </p>
          </div>

          <div className="rounded-xl bg-[#F5F2EC] border border-[#E4DBD0] p-3.5 text-xs text-[#74665C] leading-relaxed">
            Can&apos;t find the email? Check your spam or junk folder. Reset
            links expire in 15 minutes and can only be used once.
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl bg-[#A43D2D]/10 border border-[#A43D2D]/30 px-4 py-3 text-sm text-[#A43D2D]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-3 pt-1">
            <button
              type="button"
              onClick={submitResetRequest}
              disabled={loading || cooldown > 0}
              className="w-full py-3 px-4 rounded-xl bg-[#A94E2B] text-[#FFFFFF] font-semibold text-sm hover:bg-[#934223] disabled:opacity-60 disabled:cursor-not-allowed transition flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>
                {cooldown > 0
                  ? `Resend Link (${cooldown}s)`
                  : "Resend Link"}
              </span>
            </button>

            <Link
              href="/login"
              className="w-full py-2.5 px-4 rounded-xl bg-[#E9E2D8] text-[#30251F] font-semibold text-sm hover:brightness-95 transition flex items-center justify-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Sign In</span>
            </Link>
          </div>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <div className="mb-6">
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#74665C] hover:text-[#30251F] mb-4"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Sign In
        </Link>
        <h2 className="text-2xl font-bold tracking-tight text-[#30251F]">
          Forgot Your Password?
        </h2>
        <p className="text-sm text-[#74665C] mt-1 leading-relaxed">
          Don&apos;t worry. Enter your email address and we&apos;ll
          send you a secure link to reset your password.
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

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label
            htmlFor="forgot-email"
            className="block text-xs font-semibold text-[#30251F] mb-1.5"
          >
            Email Address
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 text-[#74665C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="forgot-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#FFFFFF] border border-[#E4DBD0] text-sm text-[#30251F] placeholder:text-[#74665C]/60 focus:outline-none focus:ring-2 focus:ring-[#30251F]/20 focus:border-[#30251F] transition"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3 px-4 rounded-xl bg-[#A94E2B] text-[#FFFFFF] font-semibold text-sm hover:bg-[#934223] disabled:opacity-60 disabled:cursor-not-allowed transition flex items-center justify-center gap-2 cursor-pointer"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>{loading ? "Sending Link..." : "Send Reset Link"}</span>
        </button>
      </form>

      <div className="mt-6 pt-5 border-t border-[#E4DBD0] flex items-start gap-2.5 text-xs text-[#74665C]">
        <CheckCircle2 className="w-4 h-4 text-[#245B3C] shrink-0 mt-0.5" />
        <span>
          If email recovery is unavailable, please contact a Boshen Administrator
          to verify your identity and issue a one-time temporary password.
        </span>
      </div>
    </AuthShell>
  );
}
