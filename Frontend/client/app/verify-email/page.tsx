"use client";

import { FormEvent, Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  MailCheck,
} from "lucide-react";
import AuthShell from "@/components/AuthShell";
import { resendVerificationEmail, verifyEmailToken } from "@/lib/auth";

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const initialEmail = searchParams.get("email") || "";

  const [email, setEmail] = useState(initialEmail);
  const [status, setStatus] = useState<"idle" | "verifying" | "verified" | "error">(
    token ? "verifying" : "idle"
  );
  const [feedback, setFeedback] = useState("");
  const [resendLoading, setResendLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    verifyEmailToken(token)
      .then((msg) => {
        if (cancelled) return;
        setStatus("verified");
        setFeedback(msg);
      })
      .catch((err) => {
        if (cancelled) return;
        setStatus("error");
        setFeedback(
          err instanceof Error ? err.message : "Verification link is invalid or expired."
        );
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const handleResend = async (e: FormEvent) => {
    e.preventDefault();
    if (resendLoading || cooldown > 0) return;
    const trimmed = email.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setStatus("error");
      setFeedback("Enter a valid university email address to resend verification.");
      return;
    }

    setResendLoading(true);
    setFeedback("");
    try {
      const msg = await resendVerificationEmail(trimmed);
      setStatus("idle");
      setFeedback(msg);
      setCooldown(60);
    } catch (err) {
      setStatus("error");
      setFeedback(
        err instanceof Error ? err.message : "Failed to resend verification email."
      );
    } finally {
      setResendLoading(false);
    }
  };

  return (
    <AuthShell>
      <div className="mb-6">
        <div className="w-11 h-11 rounded-xl bg-[#E9E2D8] border border-[#E4DBD0] flex items-center justify-center mb-4">
          <MailCheck className="w-5 h-5 text-[#30251F]" />
        </div>
        <h2 className="text-2xl font-bold tracking-tight text-[#30251F]">
          Verify University Email
        </h2>
        <p className="text-sm text-[#74665C] mt-1">
          Check your university inbox for a verification link to activate your
          student account.
        </p>
      </div>

      {status === "verifying" && (
        <div className="mb-5 flex items-center gap-2.5 rounded-xl bg-[#E9E2D8] border border-[#E4DBD0] px-4 py-3 text-sm text-[#30251F]">
          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          <span>Validating verification token...</span>
        </div>
      )}

      {status === "verified" && (
        <div className="mb-5 space-y-3 rounded-xl bg-[#245B3C]/10 border border-[#245B3C]/30 p-4 text-sm text-[#245B3C]">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{feedback}</span>
          </div>
          <Link
            href="/login"
            className="inline-flex px-4 py-2 rounded-xl bg-[#30251F] text-[#FFFFFF] text-xs font-semibold"
          >
            Continue to Sign In
          </Link>
        </div>
      )}

      {status === "error" && feedback && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 rounded-xl bg-[#A43D2D]/10 border border-[#A43D2D]/30 px-4 py-3 text-sm text-[#A43D2D]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{feedback}</span>
        </div>
      )}

      {status === "idle" && feedback && (
        <div className="mb-5 flex items-start gap-2.5 rounded-xl bg-[#245B3C]/10 border border-[#245B3C]/30 px-4 py-3 text-sm text-[#245B3C]">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{feedback}</span>
        </div>
      )}

      {status !== "verified" && (
        <form onSubmit={handleResend} className="space-y-4">
          <div>
            <label
              htmlFor="verify-email"
              className="block text-xs font-semibold text-[#30251F] mb-1.5"
            >
              University Email Address
            </label>
            <input
              id="verify-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@university.edu"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#FFFFFF] border border-[#E4DBD0] text-sm text-[#30251F] placeholder:text-[#74665C]/60 focus:outline-none focus:ring-2 focus:ring-[#30251F]/20 focus:border-[#30251F]"
            />
          </div>

          <button
            type="submit"
            disabled={resendLoading || cooldown > 0}
            className="w-full py-3 px-4 rounded-xl bg-[#30251F] text-[#FFFFFF] font-semibold text-sm hover:bg-[#30251F]/90 disabled:opacity-60 disabled:cursor-not-allowed transition flex items-center justify-center gap-2 cursor-pointer"
          >
            {resendLoading && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>
              {cooldown > 0
                ? `Resend available in ${cooldown}s`
                : "Resend Verification Email"}
            </span>
          </button>
        </form>
      )}

      <div className="mt-6 pt-5 border-t border-[#E4DBD0] text-center">
        <Link
          href="/login"
          className="text-sm font-semibold text-[#30251F] hover:underline"
        >
          Return to Sign In
        </Link>
      </div>
    </AuthShell>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F5F2EC]" />}>
      <VerifyEmailContent />
    </Suspense>
  );
}
