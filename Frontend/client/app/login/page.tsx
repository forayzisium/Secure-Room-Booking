"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, Eye, EyeOff, Loader2, Lock, Mail } from "lucide-react";
import AuthShell from "@/components/AuthShell";
import { getPostAuthRoute, loginUser } from "@/lib/auth";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError("");

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError("Please enter a valid university email address.");
      return;
    }
    if (!password) {
      setError("Please enter your password.");
      return;
    }

    setLoading(true);
    try {
      const user = await loginUser(trimmedEmail, password, rememberMe);
      router.push(getPostAuthRoute(user));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Invalid email or password."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell>
      <div className="mb-6">
        <h2 className="text-2xl font-bold tracking-tight text-[#30251F]">
          Welcome Back
        </h2>
        <p className="text-sm text-[#74665C] mt-1">
          Sign in to access your Boshen account.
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
            htmlFor="login-email"
            className="block text-xs font-semibold text-[#30251F] mb-1.5"
          >
            University Email Address
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 text-[#74665C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@university.edu"
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#FFFFFF] border border-[#E4DBD0] text-sm text-[#30251F] placeholder:text-[#74665C]/60 focus:outline-none focus:ring-2 focus:ring-[#30251F]/20 focus:border-[#30251F] transition"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="login-password"
            className="block text-xs font-semibold text-[#30251F] mb-1.5"
          >
            Password
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-[#74665C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="login-password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="w-full pl-10 pr-11 py-2.5 rounded-xl bg-[#FFFFFF] border border-[#E4DBD0] text-sm text-[#30251F] placeholder:text-[#74665C]/60 focus:outline-none focus:ring-2 focus:ring-[#30251F]/20 focus:border-[#30251F] transition"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#74665C] hover:text-[#30251F] focus:outline-none focus:ring-2 focus:ring-[#30251F]/20 rounded cursor-pointer"
            >
              {showPassword ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-[#74665C] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="w-4 h-4 rounded border-[#E4DBD0] accent-[#30251F] cursor-pointer"
            />
            <span>Remember me</span>
          </label>

          <Link
            href="/forgot-password"
            className="text-xs font-semibold text-[#30251F] hover:underline focus:outline-none focus:ring-2 focus:ring-[#30251F]/20 rounded"
          >
            Forgot password?
          </Link>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3 px-4 rounded-xl bg-[#30251F] text-[#FFFFFF] font-semibold text-sm hover:bg-[#30251F]/90 focus:outline-none focus:ring-2 focus:ring-[#30251F]/30 disabled:opacity-60 disabled:cursor-not-allowed transition flex items-center justify-center gap-2 cursor-pointer"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>{loading ? "Signing In..." : "Sign In to Your Account"}</span>
        </button>
      </form>

      <div className="mt-6 pt-5 border-t border-[#E4DBD0] text-center">
        <p className="text-sm text-[#74665C]">
          New Account?{" "}
          <Link
            href="/register"
            className="text-[#30251F] font-semibold hover:underline"
          >
            Create Account
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
