"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Calendar,
  Clock,
  KeyRound,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import AuthGuard from "@/components/AuthGuard";
import Navbar from "@/components/Navbar";
import { API_BASE } from "@/lib/api";
import { getStoredToken } from "@/lib/auth";
import { BookingStatus, User } from "@/lib/types";

interface ApiBooking {
  id: string;
  roomId: string;
  date: string;
  startTime: string;
  endTime: string;
  purpose: string;
  participantCount?: number;
  rejectionReason?: string | null;
  cancelledAt?: string | null;
  status: BookingStatus;
  checkInCode?: string | null;
  checkInOtp?: string | null;
  isCheckedIn?: boolean;
  checkedIn?: boolean;
  room: {
    id: string;
    name: string;
    type: string;
    floor: string;
    building: string;
  };
}

function statusBadgeClass(status: BookingStatus): string {
  switch (status) {
    case "APPROVED":
      return "bg-[#245B3C]/10 text-[#245B3C]";
    case "PENDING":
      return "bg-[#E9E2D8] text-[#30251F]";
    case "REJECTED":
    case "CANCELLED":
      return "bg-[#A43D2D]/10 text-[#A43D2D]";
    case "EXPIRED":
    case "NO_SHOW":
      return "bg-[#74665C]/15 text-[#74665C]";
  }
}

function MyBookingsContent({ user }: { user: User }) {
  const searchParams = useSearchParams();
  const focusCheckin = searchParams.get("focus") === "checkin";
  const [bookings, setBookings] = useState<ApiBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [checkingInId, setCheckingInId] = useState<string | null>(null);
  const [otpInput, setOtpInput] = useState("");
  const [otpError, setOtpError] = useState("");
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | BookingStatus>("ALL");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  const loadBookings = useCallback(async (signal?: AbortSignal) => {
    const token = getStoredToken();
    if (!token) return;

    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "8",
      });
      if (focusCheckin) {
        params.set("status", "APPROVED");
      } else if (statusFilter !== "ALL") {
        params.set("status", statusFilter);
      }

      const res = await fetch(`${API_BASE}/bookings/my?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || "Failed to load bookings");
      }
      setError("");
      setBookings(data.bookings || []);
      setTotalPages(data.pagination?.totalPages || 1);
      setTotalCount(data.pagination?.total ?? (data.bookings || []).length);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError(err instanceof Error ? err.message : "Unable to load bookings");
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, focusCheckin]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void loadBookings(controller.signal);
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [loadBookings]);

  const visibleBookings = focusCheckin
    ? bookings.filter((b) => b.status === "APPROVED")
    : bookings;

  const handleCancel = async (booking: ApiBooking) => {
    const token = getStoredToken();
    if (!token || submittingId) return;

    setSubmittingId(booking.id);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/bookings/${booking.id}/cancel`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || "Failed to cancel booking");
      }
      await loadBookings();
      setToast(`Cancelled booking for ${booking.room.name}`);
      setTimeout(() => setToast(""), 3500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to cancel booking");
    } finally {
      setSubmittingId(null);
    }
  };

  const handleVerifyOtp = async (booking: ApiBooking) => {
    const token = getStoredToken();
    if (!token || submittingId) return;
    setOtpError("");

    if (!otpInput.trim()) {
      setOtpError("Please enter your 6-digit check-in code.");
      return;
    }

    setSubmittingId(booking.id);
    try {
      const res = await fetch(`${API_BASE}/bookings/${booking.id}/checkin`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ code: otpInput.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setOtpError(data.message || "Invalid 6-digit check-in code.");
        return;
      }

      setCheckingInId(null);
      setOtpInput("");
      await loadBookings();
      setToast(`Security check-in verified for ${booking.room.name}`);
      setTimeout(() => setToast(""), 4000);
    } catch {
      setOtpError(`Unable to reach server at ${API_BASE}`);
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F2EC] text-[#30251F]">
      <Navbar user={user} activeTab={focusCheckin ? "checkin" : undefined} />

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6 sm:mb-8">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#30251F]">
              {focusCheckin ? "Security Check-in" : "My Bookings"}
            </h1>
            <p className="text-sm text-[#74665C] mt-1">
              {focusCheckin
                ? "Verify your 6-digit Check-in OTP to unlock your approved room."
                : "Track reservation status, check in with your OTP, or cancel upcoming slots."}
            </p>
          </div>

          {toast && (
            <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#245B3C]/10 border border-[#245B3C]/30 text-sm font-medium text-[#245B3C]">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{toast}</span>
            </div>
          )}
        </div>

        {!focusCheckin && (
          <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
            <div className="flex flex-wrap gap-1.5">
              {(["ALL", "PENDING", "APPROVED", "REJECTED", "CANCELLED", "EXPIRED", "NO_SHOW"] as const).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      setStatusFilter(st);
                      setPage(1);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                      statusFilter === st
                        ? "bg-[#A94E2B] text-[#FFFFFF] shadow-sm"
                        : "bg-[#FFFFFF] text-[#74665C] border border-[#E4DBD0] hover:text-[#30251F]"
                    }`}
                  >
                    {st}
                  </button>
                )
              )}
            </div>
            <span className="text-xs text-[#74665C]">
              Total: <strong className="text-[#30251F]">{totalCount}</strong>
            </span>
          </div>
        )}

        {error && (
          <div className="mb-6 flex items-center gap-2.5 rounded-xl bg-[#A43D2D]/10 border border-[#A43D2D]/30 px-4 py-3 text-sm text-[#A43D2D]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl bg-[#FFFFFF] border border-[#E4DBD0] p-12 flex items-center justify-center gap-2.5 text-sm text-[#74665C]">
            <Loader2 className="w-4 h-4 animate-spin text-[#30251F]" />
            <span>Loading bookings...</span>
          </div>
        ) : visibleBookings.length === 0 ? (
          <div className="rounded-2xl bg-[#FFFFFF] border border-[#E4DBD0] shadow-sm p-10 sm:p-12 text-center">
            <p className="text-lg font-semibold text-[#30251F]">
              {focusCheckin
                ? "No approved bookings awaiting check-in"
                : "No bookings yet"}
            </p>
            <p className="text-sm text-[#74665C] mt-1 mb-5">
              Browse available rooms to submit your first reservation.
            </p>
            <Link
              href="/dashboard"
              className="inline-flex px-6 py-2.5 rounded-xl bg-[#A94E2B] text-[#FFFFFF] text-sm font-semibold hover:bg-[#934223] transition"
            >
              Browse Rooms
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {visibleBookings.map((booking) => {
              const code = booking.checkInCode ?? booking.checkInOtp;
              const isCheckedIn = Boolean(
                booking.isCheckedIn ?? booking.checkedIn
              );

              return (
                <div
                  key={booking.id}
                  className="rounded-2xl bg-[#FFFFFF] border border-[#E4DBD0] shadow-sm p-5 sm:p-6"
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h2 className="text-lg font-semibold text-[#30251F] break-words">
                          {booking.room.name}
                        </h2>
                        <span
                          className={`px-3 py-0.5 rounded-full text-xs font-semibold ${statusBadgeClass(
                            booking.status
                          )}`}
                        >
                          {booking.status === "NO_SHOW" ? "No-Show" : booking.status}
                        </span>
                        {isCheckedIn ? (
                          <span className="px-3 py-0.5 rounded-full text-xs font-semibold bg-[#245B3C] text-white flex items-center gap-1">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Checked In
                          </span>
                        ) : (
                          booking.status === "APPROVED" && (
                            <span className="px-3 py-0.5 rounded-full text-xs font-semibold bg-[#B37A22]/15 text-[#B37A22]">
                              Check-in Pending
                            </span>
                          )
                        )}
                      </div>

                      <p className="text-sm text-[#74665C]">{booking.purpose}</p>
                      {booking.status === "REJECTED" && booking.rejectionReason && (
                        <p className="text-xs text-[#A43D2D]">
                          Rejection reason: {booking.rejectionReason}
                        </p>
                      )}
                      {booking.status === "CANCELLED" && booking.cancelledAt && (
                        <p className="text-xs text-[#74665C]">
                          Cancelled on {new Date(booking.cancelledAt).toLocaleString()}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-4 text-xs text-[#74665C] pt-1">
                        <span className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-[#30251F]" />
                          {booking.date}
                        </span>
                        <span className="flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-[#30251F]" />
                          {booking.startTime} – {booking.endTime}
                        </span>
                        {booking.status === "APPROVED" && !isCheckedIn && (
                          <span className="text-[#B37A22] font-medium">
                            • Check-in within 10 min of {booking.startTime}
                          </span>
                        )}
                        {booking.participantCount && (
                          <span>• {booking.participantCount} pax</span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      {booking.status === "APPROVED" && code && (
                        <div className="flex items-center gap-2.5 px-4 py-2 rounded-xl bg-[#F5F2EC] border border-[#E4DBD0]">
                          <KeyRound className="w-4 h-4 text-[#30251F]" />
                          <div>
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#74665C]">
                              Check-in OTP
                            </div>
                            <div className="font-mono text-base font-bold tracking-widest text-[#30251F]">
                              {code}
                            </div>
                          </div>
                        </div>
                      )}

                      {booking.status === "APPROVED" && !isCheckedIn && (
                        <button
                          type="button"
                          onClick={() => {
                            setCheckingInId(booking.id);
                            setOtpInput(code || "");
                            setOtpError("");
                          }}
                          className="px-5 py-2.5 rounded-xl bg-[#245B3C] text-white text-sm font-semibold hover:brightness-110 shadow-sm transition cursor-pointer"
                        >
                          Check In Now
                        </button>
                      )}

                      {(booking.status === "PENDING" ||
                        booking.status === "APPROVED") &&
                        !isCheckedIn && (
                          <button
                            type="button"
                            disabled={submittingId === booking.id}
                            onClick={() => handleCancel(booking)}
                            className="px-4 py-2.5 rounded-xl bg-transparent text-[#A43D2D] border border-[#A43D2D]/40 text-sm font-semibold hover:bg-[#A43D2D]/10 disabled:opacity-50 transition flex items-center gap-1.5 cursor-pointer"
                          >
                            <XCircle className="w-4 h-4" />
                            Cancel
                          </button>
                        )}
                    </div>
                  </div>

                  {checkingInId === booking.id && (
                    <div className="mt-4 pt-4 border-t border-[#E4DBD0] flex flex-col sm:flex-row sm:items-center gap-3">
                      <div className="flex-1">
                        <label className="block text-xs font-semibold text-[#30251F] mb-1.5">
                          Enter 6-digit Security Check-in OTP
                        </label>
                        <input
                          type="text"
                          maxLength={6}
                          value={otpInput}
                          onChange={(e) => setOtpInput(e.target.value)}
                          placeholder="6-digit OTP"
                          className="w-full sm:w-56 h-11 px-4 rounded-xl bg-[#F5F2EC] border border-[#E4DBD0] font-mono text-sm tracking-widest text-[#30251F] focus:outline-none focus:border-[#245B3C]"
                        />
                        {otpError && (
                          <p className="mt-1.5 text-xs text-[#A43D2D] flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            {otpError}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 sm:self-end">
                        <button
                          type="button"
                          onClick={() => setCheckingInId(null)}
                          className="px-4 h-11 rounded-xl bg-[#E9E2D8] text-[#30251F] text-xs font-semibold cursor-pointer"
                        >
                          Close
                        </button>
                        <button
                          type="button"
                          disabled={submittingId === booking.id}
                          onClick={() => handleVerifyOtp(booking)}
                          className="px-5 h-11 rounded-xl bg-[#245B3C] text-white text-xs font-semibold hover:brightness-110 disabled:opacity-50 cursor-pointer"
                        >
                          Verify &amp; Check In
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-4 py-2 rounded-xl bg-[#FFFFFF] border border-[#E4DBD0] text-xs font-semibold text-[#30251F] disabled:opacity-50 cursor-pointer"
                >
                  Previous
                </button>
                <span className="text-xs text-[#74665C]">
                  Page <strong className="text-[#30251F]">{page}</strong> of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-4 py-2 rounded-xl bg-[#FFFFFF] border border-[#E4DBD0] text-xs font-semibold text-[#30251F] disabled:opacity-50 cursor-pointer"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

export default function MyBookingsPage() {
  return (
    <AuthGuard>
      {(user) => (
        <Suspense fallback={<div className="min-h-screen bg-[#F5F2EC]" />}>
          <MyBookingsContent user={user} />
        </Suspense>
      )}
    </AuthGuard>
  );
}
