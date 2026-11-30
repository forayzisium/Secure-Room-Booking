"use client";

import { FormEvent, Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ShieldAlert,
  Check,
  X,
  FileText,
  ShieldCheck,
  Clock,
  Calendar,
  Hash,
  AlertTriangle,
  Loader2,
  Plus,
  Pencil,
  Archive,
  RotateCcw,
  Building2,
  Users,
  MapPin,
  ChevronDown,
  KeyRound,
  Search,
  Copy,
} from "lucide-react";
import AuthGuard from "@/components/AuthGuard";
import Navbar from "@/components/Navbar";
import { API_BASE } from "@/lib/api";
import { getStoredToken } from "@/lib/auth";
import { AuditLog, BookingStatus, RoomStatus, RoomType, User } from "@/lib/types";

const PRESET_FACILITIES = [
  "AC",
  "Projector",
  "Wi-Fi",
  "Computers",
  "Sound System",
  "Whiteboard",
];

interface AdminRoom {
  id: string;
  name: string;
  type: RoomType;
  floor: string;
  capacity: number;
  building: string;
  isActive: boolean;
  status: RoomStatus;
  isArchived: boolean;
  facilities: string[];
  activeBookingCount: number;
  totalBookingCount: number;
}

interface AdminBooking {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  purpose: string;
  participantCount?: number;
  rejectionReason?: string | null;
  status: BookingStatus;
  checkInCode?: string | null;
  checkInOtp?: string | null;
  room: {
    id: string;
    name: string;
  };
  user: {
    id: string;
    name: string;
    email: string;
  };
}

interface AdminUserItem {
  id: string;
  name: string;
  email: string;
  role: "STUDENT" | "ADMIN";
  accountCategory: string;
  accountStatus: string;
  mustChangePassword: boolean;
  createdAt: string;
}

function AdminContent({ user }: { user: User }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const tab =
    tabParam === "audit"
      ? "audit"
      : tabParam === "rooms"
        ? "rooms"
        : tabParam === "users"
          ? "users"
          : "requests";

  const [bookings, setBookings] = useState<AdminBooking[]>([]);
  const [rooms, setRooms] = useState<AdminRoom[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [chainValid, setChainValid] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<AdminRoom | null>(null);
  const [roomName, setRoomName] = useState("");
  const [roomType, setRoomType] = useState<RoomType>("CLASSROOM");
  const [roomBuilding, setRoomBuilding] = useState("");
  const [roomFloor, setRoomFloor] = useState("");
  const [roomCapacity, setRoomCapacity] = useState("40");
  const [roomStatus, setRoomStatus] = useState<RoomStatus>("AVAILABLE");
  const [roomFacilities, setRoomFacilities] = useState<string[]>([]);
  const [customFacility, setCustomFacility] = useState("");
  const [roomModalError, setRoomModalError] = useState("");
  const [savingRoom, setSavingRoom] = useState(false);

  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [userSearch, setUserSearch] = useState("");
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [resetConfirmUser, setResetConfirmUser] = useState<AdminUserItem | null>(null);
  const [resettingPassword, setResettingPassword] = useState(false);
  const [tempPasswordResult, setTempPasswordResult] = useState<{
    temporaryPassword: string;
    user: { id: string; name: string; email: string };
  } | null>(null);
  const [copiedTemp, setCopiedTemp] = useState(false);

  const loadAdminData = useCallback(
    async (signal?: AbortSignal) => {
      if (user.role !== "ADMIN") return;
      const token = getStoredToken();
      if (!token) return;

      try {
        const [bookingsRes, auditRes, roomsRes] = await Promise.all([
          fetch(`${API_BASE}/admin/bookings`, {
            headers: { Authorization: `Bearer ${token}` },
            signal,
          }),
          fetch(`${API_BASE}/admin/audit-logs`, {
            headers: { Authorization: `Bearer ${token}` },
            signal,
          }),
          fetch(`${API_BASE}/admin/rooms?includeArchived=true`, {
            headers: { Authorization: `Bearer ${token}` },
            signal,
          }),
        ]);

        const bookingsData = await bookingsRes.json().catch(() => ({}));
        const auditData = await auditRes.json().catch(() => ({}));
        const roomsData = await roomsRes.json().catch(() => ({}));

        if (!bookingsRes.ok) {
          throw new Error(bookingsData.message || "Failed to load bookings");
        }
        if (!auditRes.ok) {
          throw new Error(auditData.message || "Failed to load audit logs");
        }
        if (!roomsRes.ok) {
          throw new Error(roomsData.message || "Failed to load rooms");
        }

        setError("");
        setBookings(bookingsData.bookings || []);
        setAuditLogs(auditData.logs || []);
        setChainValid(Boolean(auditData.chainValid));
        setRooms(roomsData.rooms || []);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(
          err instanceof Error ? err.message : "Failed to load admin data"
        );
      } finally {
        setLoading(false);
      }
    },
    [user.role]
  );

  useEffect(() => {
    if (user.role !== "ADMIN") return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void loadAdminData(controller.signal);
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [user.role, loadAdminData]);

  const loadUsers = useCallback(
    async (query: string) => {
      if (user.role !== "ADMIN") return;
      const token = getStoredToken();
      if (!token) return;
      setLoadingUsers(true);
      try {
        const params = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : "";
        const res = await fetch(`${API_BASE}/admin/users${params}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.message || "Failed to load users");
        }
        setUsers(Array.isArray(data.users) ? data.users : []);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load users");
      } finally {
        setLoadingUsers(false);
      }
    },
    [user.role]
  );

  useEffect(() => {
    if (tab === "users") {
      void loadUsers(userSearch);
    }
  }, [tab, loadUsers, userSearch]);

  const handleConfirmUserReset = async () => {
    if (!resetConfirmUser || resettingPassword) return;
    const token = getStoredToken();
    if (!token) return;

    setResettingPassword(true);
    setError("");
    try {
      const res = await fetch(
        `${API_BASE}/admin/users/${resetConfirmUser.id}/reset-password`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || "Failed to reset user password");
      }
      setTempPasswordResult({
        temporaryPassword: data.temporaryPassword,
        user: {
          id: resetConfirmUser.id,
          name: resetConfirmUser.name,
          email: resetConfirmUser.email,
        },
      });
      setCopiedTemp(false);
      setResetConfirmUser(null);
      await loadUsers(userSearch);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to reset user password"
      );
    } finally {
      setResettingPassword(false);
    }
  };

  if (user.role !== "ADMIN") {
    return (
      <div className="min-h-screen bg-[#F5F2EC] text-[#30251F]">
        <Navbar user={user} />
        <main className="max-w-xl mx-auto px-4 py-16 sm:py-20">
          <div className="rounded-2xl bg-[#FFFFFF] border-2 border-[#A43D2D]/50 p-6 sm:p-8 text-center shadow-sm">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#A43D2D]/10 border border-[#A43D2D]/25 flex items-center justify-center mb-5">
              <ShieldAlert className="w-8 h-8 text-[#A43D2D]" />
            </div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#A43D2D] mb-1">
              Security Violation • HTTP 403
            </p>
            <h1 className="text-2xl font-bold text-[#30251F] mb-2">
              403 Access Denied
            </h1>
            <p className="text-sm text-[#74665C] mb-6">
              This administrative console is restricted to authorized{" "}
              <span className="text-[#30251F] font-semibold">ADMIN</span>{" "}
              accounts. Your current role is{" "}
              <span className="text-[#245B3C] font-semibold">{user.role}</span>.
            </p>
            <Link
              href="/dashboard"
              className="inline-flex px-6 py-2.5 rounded-xl bg-[#A43D2D] text-white text-sm font-semibold hover:brightness-110 transition"
            >
              Return to Browse Rooms
            </Link>
          </div>
        </main>
      </div>
    );
  }

  const pendingRequests = bookings.filter((b) => b.status === "PENDING");
  const processedRequests = bookings.filter((b) => b.status !== "PENDING");

  const handleDecision = async (
    bookingId: string,
    action: "approve" | "reject",
    reason?: string
  ) => {
    const token = getStoredToken();
    if (!token || submittingId) return;

    setSubmittingId(bookingId);
    setError("");
    try {
      const res = await fetch(
        `${API_BASE}/admin/bookings/${bookingId}/${action}`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
            ...(action === "reject" ? { "Content-Type": "application/json" } : {}),
          },
          ...(action === "reject"
            ? { body: JSON.stringify({ reason: reason?.trim() || "Rejected by administrator" }) }
            : {}),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || `Failed to ${action} booking`);
      }
      setRejectingId(null);
      setRejectReason("");
      await loadAdminData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Failed to ${action} booking`
      );
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F2EC] text-[#30251F]">
      <Navbar user={user} activeTab={tab === "audit" ? "audit" : "requests"} />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 sm:mb-8">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#30251F]">
              Admin Security Console
            </h1>
            <p className="text-sm text-[#74665C] mt-1">
              Review room reservations, issue 6-digit OTPs, and inspect tamper-evident audit logs.
            </p>
          </div>

          <div className="grid grid-cols-3 sm:inline-flex rounded-xl bg-[#E9E2D8] border border-[#E4DBD0] p-1">
            <button
              type="button"
              onClick={() => router.replace("/admin")}
              className={`px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${
                tab === "requests"
                  ? "bg-[#A94E2B] text-[#FFFFFF] shadow-sm"
                  : "text-[#74665C] hover:text-[#30251F]"
              }`}
            >
              Pending ({pendingRequests.length})
            </button>
            <button
              type="button"
              onClick={() => router.replace("/admin?tab=rooms")}
              className={`px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${
                tab === "rooms"
                  ? "bg-[#A94E2B] text-[#FFFFFF] shadow-sm"
                  : "text-[#74665C] hover:text-[#30251F]"
              }`}
            >
              Rooms ({rooms.filter((r) => !r.isArchived).length})
            </button>
            <button
              type="button"
              onClick={() => router.replace("/admin?tab=users")}
              className={`px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${
                tab === "users"
                  ? "bg-[#A94E2B] text-[#FFFFFF] shadow-sm"
                  : "text-[#74665C] hover:text-[#30251F]"
              }`}
            >
              Users
            </button>
            <button
              type="button"
              onClick={() => router.replace("/admin?tab=audit")}
              className={`px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${
                tab === "audit"
                  ? "bg-[#A94E2B] text-[#FFFFFF] shadow-sm"
                  : "text-[#74665C] hover:text-[#30251F]"
              }`}
            >
              Audit Log
            </button>
          </div>
        </div>

        {toast && (
          <div className="mb-6 flex items-center justify-between gap-2.5 rounded-xl bg-[#245B3C]/10 border border-[#245B3C]/30 px-4 py-3 text-sm text-[#245B3C]">
            <span>{toast}</span>
            <button type="button" onClick={() => setToast("")} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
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
            <span>Loading admin console...</span>
          </div>
        ) : tab === "requests" ? (
          <div className="space-y-8">
            <section>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#74665C] mb-4">
                Awaiting Approval ({pendingRequests.length})
              </h2>

              {pendingRequests.length === 0 ? (
                <div className="rounded-2xl bg-[#FFFFFF] border border-[#E4DBD0] shadow-sm p-10 text-center text-sm text-[#74665C]">
                  All pending booking requests have been reviewed.
                </div>
              ) : (
                <div className="space-y-3">
                  {pendingRequests.map((req) => (
                    <div
                      key={req.id}
                      className="rounded-2xl bg-[#FFFFFF] border border-[#E4DBD0] shadow-sm p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h3 className="text-base font-semibold text-[#30251F]">
                            {req.room.name}
                          </h3>
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#E9E2D8] text-[#30251F]">
                            PENDING
                          </span>
                        </div>
                        <p className="text-sm text-[#74665C] break-words">
                          Requested by{" "}
                          <span className="text-[#30251F] font-medium">
                            {req.user.name}
                          </span>{" "}
                          ({req.user.email}) — {req.purpose}
                        </p>
                        <div className="flex flex-wrap items-center gap-4 text-xs text-[#74665C]">
                          <span className="flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-[#30251F]" />
                            {req.date}
                          </span>
                          <span className="flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-[#30251F]" />
                            {req.startTime} – {req.endTime}
                          </span>
                          {req.participantCount && (
                            <span>• {req.participantCount} pax</span>
                          )}
                        </div>
                        {rejectingId === req.id && (
                          <div className="pt-2 flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={rejectReason}
                              onChange={(e) => setRejectReason(e.target.value)}
                              placeholder="Enter rejection reason..."
                              className="flex-1 h-9 px-3 rounded-lg bg-[#FFFFFF] border border-[#E4DBD0] text-xs text-[#30251F] focus:outline-none focus:border-[#30251F]"
                            />
                            <div className="flex gap-2">
                              <button
                                type="button"
                                disabled={submittingId === req.id}
                                onClick={() => handleDecision(req.id, "reject", rejectReason)}
                                className="px-3 py-1.5 rounded-lg bg-[#A43D2D] text-white text-xs font-semibold hover:brightness-110 disabled:opacity-50 cursor-pointer"
                              >
                                Confirm Reject
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectingId(null);
                                  setRejectReason("");
                                }}
                                className="px-3 py-1.5 rounded-lg bg-[#E9E2D8] text-[#30251F] text-xs font-semibold cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        <button
                          type="button"
                          disabled={submittingId === req.id}
                          onClick={() => handleDecision(req.id, "approve")}
                          className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl bg-[#245B3C] text-white text-sm font-semibold hover:brightness-110 disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Check className="w-4 h-4" />
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={submittingId === req.id}
                          onClick={() => {
                            setRejectingId(req.id);
                            setRejectReason("");
                          }}
                          className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl bg-[#A43D2D] text-white text-sm font-semibold hover:brightness-110 disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {processedRequests.length > 0 && (
              <section>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#74665C] mb-4">
                  Recent Decisions ({processedRequests.length})
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {processedRequests.map((req) => {
                    const otp = req.checkInCode ?? req.checkInOtp;
                    return (
                      <div
                        key={req.id}
                        className="rounded-xl bg-[#FFFFFF] border border-[#E4DBD0] p-4 flex items-center justify-between gap-3 shadow-sm"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#30251F] truncate">
                            {req.room.name}
                          </p>
                          <p className="text-xs text-[#74665C] truncate">
                            {req.user.email} • {req.date} ({req.startTime}–
                            {req.endTime})
                          </p>
                          {req.status === "REJECTED" && req.rejectionReason && (
                            <p className="text-[11px] text-[#A43D2D] truncate">
                              Reason: {req.rejectionReason}
                            </p>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                              req.status === "APPROVED"
                                ? "bg-[#245B3C]/10 text-[#245B3C]"
                                : req.status === "EXPIRED"
                                  ? "bg-[#74665C]/15 text-[#74665C]"
                                  : "bg-[#A43D2D]/10 text-[#A43D2D]"
                            }`}
                          >
                            {req.status}
                          </span>
                          {otp && (
                            <div className="text-[11px] font-mono font-semibold text-[#30251F] mt-1">
                              OTP: {otp}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        ) : tab === "rooms" ? (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-sm text-[#74665C] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showArchived}
                  onChange={(e) => setShowArchived(e.target.checked)}
                  className="rounded border-[#E4DBD0]"
                />
                <span>Show archived rooms</span>
              </label>

              <button
                type="button"
                onClick={() => {
                  setEditingRoom(null);
                  setRoomName("");
                  setRoomType("CLASSROOM");
                  setRoomBuilding("");
                  setRoomFloor("");
                  setRoomCapacity("40");
                  setRoomStatus("AVAILABLE");
                  setRoomFacilities(["AC", "Projector", "Wi-Fi"]);
                  setCustomFacility("");
                  setRoomModalError("");
                  setRoomModalOpen(true);
                }}
                className="px-4 py-2.5 rounded-xl bg-[#A94E2B] text-[#FFFFFF] text-sm font-semibold hover:bg-[#934223] flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add Room
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {rooms
                .filter((r) => (showArchived ? true : !r.isArchived))
                .map((room) => (
                  <div
                    key={room.id}
                    className={`rounded-2xl bg-[#FFFFFF] border p-5 shadow-sm flex flex-col justify-between gap-4 ${
                      room.isArchived ? "border-[#E4DBD0] opacity-75" : "border-[#E4DBD0]"
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#74665C]">
                              {room.type}
                            </span>
                            <h3 className="text-base font-bold text-[#30251F] break-words">
                              {room.name}
                            </h3>
                          </div>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                              room.isArchived
                                ? "bg-[#74665C]/15 text-[#74665C]"
                                : room.status === "AVAILABLE"
                                  ? "bg-[#245B3C]/10 text-[#245B3C]"
                                  : room.status === "MAINTENANCE"
                                    ? "bg-amber-500/15 text-amber-800"
                                    : "bg-[#A43D2D]/10 text-[#A43D2D]"
                            }`}
                          >
                            {room.isArchived ? "ARCHIVED" : room.status}
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-3 text-xs text-[#74665C]">
                          <span className="flex items-center gap-1">
                            <Building2 className="w-3.5 h-3.5 text-[#30251F]" />
                            {room.building}
                          </span>
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-[#30251F]" />
                            {room.floor}
                          </span>
                          <span className="flex items-center gap-1">
                            <Users className="w-3.5 h-3.5 text-[#30251F]" />
                            {room.capacity} seats
                          </span>
                        </div>

                        {room.facilities.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {room.facilities.map((fac) => (
                              <span
                                key={fac}
                                className="px-2 py-0.5 rounded-md bg-[#F5F2EC] border border-[#E4DBD0] text-[11px] text-[#30251F]"
                              >
                                {fac}
                              </span>
                            ))}
                          </div>
                        )}

                        <p className="text-xs text-[#74665C]">
                          Active bookings: <strong className="text-[#30251F]">{room.activeBookingCount}</strong> • Total history: {room.totalBookingCount}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E4DBD0]">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingRoom(room);
                            setRoomName(room.name);
                            setRoomType(room.type);
                            setRoomBuilding(room.building);
                            setRoomFloor(room.floor);
                            setRoomCapacity(String(room.capacity));
                            setRoomStatus(room.status);
                            setRoomFacilities(room.facilities || []);
                            setCustomFacility("");
                            setRoomModalError("");
                            setRoomModalOpen(true);
                          }}
                          className="flex-1 px-3 py-2 rounded-xl bg-[#A94E2B] text-[#FFFFFF] text-xs font-semibold hover:bg-[#934223] flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        {!room.isArchived ? (
                          <button
                            type="button"
                            disabled={submittingId === room.id}
                            onClick={async () => {
                              const token = getStoredToken();
                              if (!token) return;
                              setSubmittingId(room.id);
                              setError("");
                              try {
                                const res = await fetch(`${API_BASE}/admin/rooms/${room.id}/archive`, {
                                  method: "PATCH",
                                  headers: { Authorization: `Bearer ${token}` },
                                });
                                const data = await res.json().catch(() => ({}));
                                if (!res.ok) throw new Error(data.message || "Failed to archive room");
                                setToast(`Archived ${room.name}`);
                                await loadAdminData();
                              } catch (err) {
                                setError(err instanceof Error ? err.message : "Failed to archive room");
                              } finally {
                                setSubmittingId(null);
                              }
                            }}
                            className="flex-1 px-3 py-2 rounded-xl bg-[#A94E2B]/10 text-[#A94E2B] border border-[#A94E2B]/30 text-xs font-semibold hover:bg-[#A94E2B]/20 disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Archive className="w-3.5 h-3.5" />
                            Archive
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={submittingId === room.id}
                            onClick={async () => {
                              const token = getStoredToken();
                              if (!token) return;
                              setSubmittingId(room.id);
                              setError("");
                              try {
                                const res = await fetch(`${API_BASE}/admin/rooms/${room.id}/restore`, {
                                  method: "PATCH",
                                  headers: { Authorization: `Bearer ${token}` },
                                });
                                const data = await res.json().catch(() => ({}));
                                if (!res.ok) throw new Error(data.message || "Failed to restore room");
                                setToast(`Restored ${room.name}`);
                                await loadAdminData();
                              } catch (err) {
                                setError(err instanceof Error ? err.message : "Failed to restore room");
                              } finally {
                                setSubmittingId(null);
                              }
                            }}
                            className="flex-1 px-3 py-2 rounded-xl bg-[#245B3C]/10 text-[#245B3C] border border-[#245B3C]/30 text-xs font-semibold hover:bg-[#245B3C]/20 disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Restore
                          </button>
                        )}
                      </div>
                    </div>
                ))}
            </div>
          </div>
        ) : tab === "users" ? (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[#FFFFFF] border border-[#E4DBD0] p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#30251F]">
                  User Management &amp; Password Reset
                </h2>
                <p className="text-xs text-[#74665C]">
                  Search users by name or email to issue a one-time temporary password.
                </p>
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-[#74665C] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search by name or email..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#FFFFFF] border border-[#E4DBD0] text-sm text-[#30251F] placeholder:text-[#74665C]/60 focus:outline-none focus:ring-2 focus:ring-[#30251F]/20 focus:border-[#30251F]"
                />
              </div>
            </div>

            {loadingUsers ? (
              <div className="rounded-2xl bg-[#FFFFFF] border border-[#E4DBD0] p-10 flex items-center justify-center gap-2 text-sm text-[#74665C]">
                <Loader2 className="w-4 h-4 animate-spin text-[#30251F]" />
                <span>Loading users...</span>
              </div>
            ) : users.length === 0 ? (
              <div className="rounded-2xl bg-[#FFFFFF] border border-[#E4DBD0] p-10 text-center text-sm text-[#74665C]">
                No matching users found.
              </div>
            ) : (
              <div className="rounded-2xl bg-[#FFFFFF] border border-[#E4DBD0] shadow-sm divide-y divide-[#E4DBD0]">
                {users.map((u) => (
                  <div
                    key={u.id}
                    className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-[#30251F]">
                          {u.name}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#E9E2D8] text-[#30251F]">
                          {u.role}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#F5F2EC] text-[#74665C]">
                          {u.accountCategory}
                        </span>
                        {u.mustChangePassword && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#B37A22]/15 text-[#B37A22]">
                            Must Change Password
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#74665C] mt-0.5 truncate">{u.email}</p>
                    </div>

                    <button
                      type="button"
                      disabled={u.role === "ADMIN"}
                      onClick={() => setResetConfirmUser(u)}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E4DBD0] text-xs font-semibold text-[#30251F] hover:bg-[#F5F2EC] disabled:opacity-45 disabled:cursor-not-allowed transition cursor-pointer shrink-0"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>{u.role === "ADMIN" ? "Admin Protected" : "Reset Password"}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}

            {resetConfirmUser && (
              <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
                <div className="w-full max-w-md rounded-2xl bg-[#FFFFFF] border border-[#E4DBD0] p-6 shadow-xl space-y-4">
                  <h3 className="text-lg font-bold text-[#30251F]">
                    Confirm Password Reset
                  </h3>
                  <p className="text-sm text-[#74665C]">
                    Generate a one-time temporary password for{" "}
                    <strong className="text-[#30251F]">{resetConfirmUser.name}</strong> (
                    <span className="font-mono text-xs">{resetConfirmUser.email}</span>)?
                    Their existing sessions will be signed out immediately.
                  </p>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setResetConfirmUser(null)}
                      className="px-4 py-2 rounded-xl border border-[#E4DBD0] text-sm font-semibold text-[#30251F] hover:bg-[#F5F2EC] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={resettingPassword}
                      onClick={() => void handleConfirmUserReset()}
                      className="px-4 py-2 rounded-xl bg-[#A94E2B] text-[#FFFFFF] text-sm font-semibold hover:bg-[#934223] disabled:opacity-60 inline-flex items-center gap-2 cursor-pointer"
                    >
                      {resettingPassword && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>Generate Temporary Password</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {tempPasswordResult && (
              <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
                <div className="w-full max-w-md rounded-2xl bg-[#FFFFFF] border border-[#E4DBD0] p-6 shadow-xl space-y-4">
                  <div className="flex items-center gap-2 text-[#245B3C]">
                    <KeyRound className="w-5 h-5" />
                    <h3 className="text-lg font-bold text-[#30251F]">
                      Temporary Password Issued
                    </h3>
                  </div>
                  <p className="text-xs text-[#74665C]">
                    For <strong className="text-[#30251F]">{tempPasswordResult.user.name}</strong> (
                    {tempPasswordResult.user.email}). This password is shown{" "}
                    <strong>only once</strong> and cannot be retrieved again.
                  </p>
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-[#F5F2EC] border border-[#E4DBD0] px-3.5 py-2.5">
                    <code className="text-sm font-mono font-bold text-[#30251F] select-all">
                      {tempPasswordResult.temporaryPassword}
                    </code>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(
                          tempPasswordResult.temporaryPassword
                        );
                        setCopiedTemp(true);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#30251F] text-[#FFFFFF] text-xs font-semibold cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{copiedTemp ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                  <div className="rounded-xl bg-[#B37A22]/10 border border-[#B37A22]/30 p-3 text-xs text-[#30251F]">
                    Share this temporary password privately only after verifying the user&apos;s
                    identity. They will be required to set a new password on their next sign-in.
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setTempPasswordResult(null)}
                      className="px-4 py-2 rounded-xl bg-[#30251F] text-[#FFFFFF] text-sm font-semibold cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-2xl bg-[#FFFFFF] border border-[#E4DBD0] shadow-sm overflow-hidden">
            <div className="px-4 sm:px-6 py-4 border-b border-[#E4DBD0] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck
                  className={`w-5 h-5 ${
                    chainValid ? "text-[#245B3C]" : "text-[#A43D2D]"
                  }`}
                />
                <h2 className="text-base font-semibold text-[#30251F]">
                  Tamper-Evident Security Audit Log
                </h2>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-xs font-semibold ${
                  chainValid
                    ? "bg-[#245B3C]/10 text-[#245B3C]"
                    : "bg-[#A43D2D]/10 text-[#A43D2D]"
                }`}
              >
                {chainValid ? "SHA-256 Chain Valid" : "Hash Chain Tampered"}
              </span>
            </div>

            <div className="lg:hidden divide-y divide-[#E4DBD0]">
              {auditLogs.map((log) => (
                <div key={log.id} className="p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#E9E2D8] text-[#30251F]">
                      <FileText className="w-3 h-3" />
                      {log.action}
                    </span>
                    <span
                      title={log.hash}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-mono text-[11px] bg-[#245B3C]/10 text-[#245B3C]"
                    >
                      <Hash className="w-3 h-3" />
                      {log.hash.slice(0, 8)}...{log.hash.slice(-6)}
                    </span>
                  </div>
                  <p className="text-xs text-[#30251F] break-words leading-relaxed">
                    {log.details}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#74665C]">
                    <span className="font-medium text-[#30251F]">{log.user}</span>
                    <span className="font-mono">
                      {new Date(log.timestamp).toLocaleString()}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E4DBD0] bg-[#E9E2D8] text-xs font-semibold uppercase tracking-wider text-[#30251F]">
                    <th className="py-3.5 px-5">Timestamp</th>
                    <th className="py-3.5 px-5">Action</th>
                    <th className="py-3.5 px-5">User</th>
                    <th className="py-3.5 px-5">Details</th>
                    <th className="py-3.5 px-5">SHA-256 Hash</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4DBD0] text-sm">
                  {auditLogs.map((log) => (
                    <tr
                      key={log.id}
                      className="hover:bg-[#F5F2EC]/60 transition"
                    >
                      <td className="py-3.5 px-5 whitespace-nowrap text-xs text-[#74665C] font-mono">
                        {new Date(log.timestamp).toLocaleString()}
                      </td>
                      <td className="py-3.5 px-5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#E9E2D8] text-[#30251F]">
                          <FileText className="w-3 h-3" />
                          {log.action}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 whitespace-nowrap text-xs font-medium text-[#30251F]">
                        {log.user}
                      </td>
                      <td className="py-3.5 px-5 text-xs text-[#74665C] min-w-[220px]">
                        {log.details}
                      </td>
                      <td className="py-3.5 px-5 whitespace-nowrap">
                        <span
                          title={log.hash}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-mono text-xs bg-[#245B3C]/10 text-[#245B3C]"
                        >
                          <Hash className="w-3 h-3" />
                          {log.hash.slice(0, 8)}...{log.hash.slice(-6)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {roomModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#30251F]/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-[#FFFFFF] border border-[#E4DBD0] p-6 shadow-xl">
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 className="text-lg font-bold text-[#30251F]">
                {editingRoom ? `Edit ${editingRoom.name}` : "Add New Room"}
              </h2>
              <button
                type="button"
                onClick={() => setRoomModalOpen(false)}
                className="p-1.5 rounded-lg bg-[#F5F2EC] text-[#74665C] hover:text-[#30251F] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editingRoom &&
              editingRoom.activeBookingCount > 0 &&
              (roomStatus === "MAINTENANCE" || roomStatus === "UNAVAILABLE") && (
                <div className="mb-4 rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                  <span>
                    Warning: This room has {editingRoom.activeBookingCount} active
                    PENDING/APPROVED booking(s). Existing bookings will be preserved,
                    and new bookings/approvals will be blocked.
                  </span>
                </div>
              )}

            {roomModalError && (
              <div className="mb-4 rounded-xl bg-[#A43D2D]/10 border border-[#A43D2D]/30 p-3 text-xs text-[#A43D2D] flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{roomModalError}</span>
              </div>
            )}

            <form
              onSubmit={async (e: FormEvent) => {
                e.preventDefault();
                if (savingRoom) return;
                const token = getStoredToken();
                if (!token) return;
                setSavingRoom(true);
                setRoomModalError("");
                try {
                  const payload = {
                    name: roomName.trim(),
                    type: roomType,
                    building: roomBuilding.trim(),
                    floor: roomFloor.trim(),
                    capacity: Number(roomCapacity),
                    status: roomStatus,
                    facilities: roomFacilities,
                  };
                  const url = editingRoom
                    ? `${API_BASE}/admin/rooms/${editingRoom.id}`
                    : `${API_BASE}/admin/rooms`;
                  const method = editingRoom ? "PATCH" : "POST";

                  const res = await fetch(url, {
                    method,
                    headers: {
                      "Content-Type": "application/json",
                      Authorization: `Bearer ${token}`,
                    },
                    body: JSON.stringify(payload),
                  });
                  const data = await res.json().catch(() => ({}));
                  if (!res.ok) throw new Error(data.message || "Failed to save room");

                  setToast(editingRoom ? `Updated ${roomName}` : `Added ${roomName}`);
                  setRoomModalOpen(false);
                  await loadAdminData();
                } catch (err) {
                  setRoomModalError(err instanceof Error ? err.message : "Failed to save room");
                } finally {
                  setSavingRoom(false);
                }
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-semibold text-[#30251F] mb-1">
                  Room Name
                </label>
                <input
                  type="text"
                  required
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder="e.g., CSE-305 Innovation Lab"
                  className="w-full h-10 px-3 rounded-xl border border-[#E4DBD0] text-sm text-[#30251F]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#30251F] mb-1">
                    Category
                  </label>
                  <div className="relative">
                    <select
                      value={roomType}
                      onChange={(e) => setRoomType(e.target.value as RoomType)}
                      className="w-full h-10 pl-3 pr-10 rounded-xl border border-[#E4DBD0] text-sm text-[#30251F] bg-[#FFFFFF] appearance-none"
                    >
                      <option value="CLASSROOM">CLASSROOM</option>
                      <option value="LAB">LAB</option>
                      <option value="SEMINAR">SEMINAR</option>
                    </select>
                    <ChevronDown size={16} className="text-[#5C6460] pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#30251F] mb-1">
                    Status
                  </label>
                  <div className="relative">
                    <select
                      value={roomStatus}
                      onChange={(e) => setRoomStatus(e.target.value as RoomStatus)}
                      className="w-full h-10 pl-3 pr-10 rounded-xl border border-[#E4DBD0] text-sm text-[#30251F] bg-[#FFFFFF] appearance-none"
                    >
                      <option value="AVAILABLE">AVAILABLE</option>
                      <option value="UNAVAILABLE">UNAVAILABLE</option>
                      <option value="MAINTENANCE">MAINTENANCE</option>
                    </select>
                    <ChevronDown size={16} className="text-[#5C6460] pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#30251F] mb-1">
                    Building
                  </label>
                  <input
                    type="text"
                    required
                    value={roomBuilding}
                    onChange={(e) => setRoomBuilding(e.target.value)}
                    placeholder="Academic Block A"
                    className="w-full h-10 px-3 rounded-xl border border-[#E4DBD0] text-sm text-[#30251F]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#30251F] mb-1">
                    Floor
                  </label>
                  <input
                    type="text"
                    required
                    value={roomFloor}
                    onChange={(e) => setRoomFloor(e.target.value)}
                    placeholder="3rd Floor"
                    className="w-full h-10 px-3 rounded-xl border border-[#E4DBD0] text-sm text-[#30251F]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#30251F] mb-1">
                    Capacity
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={5000}
                    required
                    value={roomCapacity}
                    onChange={(e) => setRoomCapacity(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-[#E4DBD0] text-sm text-[#30251F]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#30251F] mb-1.5">
                  Facilities
                </label>
                <div className="flex flex-wrap gap-2 mb-2">
                  {PRESET_FACILITIES.map((fac) => {
                    const checked = roomFacilities.includes(fac);
                    return (
                      <button
                        key={fac}
                        type="button"
                        onClick={() =>
                          setRoomFacilities((prev) =>
                            checked ? prev.filter((f) => f !== fac) : [...prev, fac]
                          )
                        }
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                          checked
                            ? "bg-[#A94E2B] text-[#FFFFFF] border-[#A94E2B]"
                            : "bg-[#F5F2EC] text-[#74665C] border-[#E4DBD0]"
                        }`}
                      >
                        {fac}
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customFacility}
                    onChange={(e) => setCustomFacility(e.target.value)}
                    placeholder="Add custom facility..."
                    className="flex-1 h-9 px-3 rounded-xl border border-[#E4DBD0] text-xs text-[#30251F]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = customFacility.trim();
                      if (val && !roomFacilities.includes(val)) {
                        setRoomFacilities((prev) => [...prev, val]);
                      }
                      setCustomFacility("");
                    }}
                    className="px-3 h-9 rounded-xl bg-[#E9E2D8] text-xs font-semibold text-[#30251F] cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setRoomModalOpen(false)}
                  className="flex-1 h-10 rounded-xl bg-[#E9E2D8] text-sm font-semibold text-[#30251F] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRoom}
                  className="flex-1 h-10 rounded-xl bg-[#A94E2B] hover:bg-[#934223] text-sm font-semibold text-[#FFFFFF] disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
                >
                  {savingRoom && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{savingRoom ? "Saving..." : "Save Room"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminPage() {
  return (
    <AuthGuard>
      {(user) => (
        <Suspense fallback={<div className="min-h-screen bg-[#F5F2EC]" />}>
          <AdminContent user={user} />
        </Suspense>
      )}
    </AuthGuard>
  );
}
