"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  Search,
  Calendar,
  MapPin,
  Users,
  Clock,
  X,
  AlertTriangle,
  CheckCircle2,
  Building2,
  Loader2,
} from "lucide-react";
import AuthGuard from "@/components/AuthGuard";
import Navbar from "@/components/Navbar";
import { getStoredToken } from "@/lib/auth";
import { getTodayDate } from "@/lib/store";
import { RoomType, User } from "@/lib/types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";
const SERVER_ORIGIN = API_BASE.replace(/\/api\/?$/, "");

type FilterType = "ALL" | RoomType;
const FILTERS: FilterType[] = ["ALL", "CLASSROOM", "LAB", "SEMINAR"];

interface RoomSlot {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  status: "PENDING" | "APPROVED";
}

interface ApiRoom {
  id: string;
  name: string;
  type: RoomType;
  floor: string;
  capacity: number;
  building: string;
  status?: "AVAILABLE" | "UNAVAILABLE" | "MAINTENANCE";
  facilities?: string[];
  imageUrl?: string | null;
  bookings: RoomSlot[];
  isBusy: boolean;
}

interface AlternativeRoom {
  id: string;
  name: string;
  type: RoomType;
  floor: string;
  capacity: number;
  building: string;
}

function DashboardContent({ user }: { user: User }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterType>("ALL");
  const [date, setDate] = useState(getTodayDate);
  const [startTime, setStartTime] = useState("10:00");
  const [endTime, setEndTime] = useState("11:00");

  const [rooms, setRooms] = useState<ApiRoom[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [fetchError, setFetchError] = useState("");

  const [selectedRoom, setSelectedRoom] = useState<ApiRoom | null>(null);
  const [modalStartTime, setModalStartTime] = useState("10:00");
  const [modalEndTime, setModalEndTime] = useState("11:00");
  const [participantCount, setParticipantCount] = useState("1");
  const [purpose, setPurpose] = useState("");
  const [modalError, setModalError] = useState("");
  const [alternativeRooms, setAlternativeRooms] = useState<AlternativeRoom[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState("");

  const loadRooms = useCallback(
    async (signal?: AbortSignal) => {
      const token = getStoredToken();
      if (!token) return;

      const params = new URLSearchParams({
        date,
        startTime,
        endTime,
        type: filter,
      });
      if (search.trim()) {
        params.set("search", search.trim());
      }

      try {
        const res = await fetch(`${API_BASE}/rooms?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
          signal,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.message || "Failed to load rooms");
        }
        setFetchError("");
        setRooms(data.rooms || []);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setFetchError(
          err instanceof Error ? err.message : "Unable to load rooms"
        );
      } finally {
        setLoadingRooms(false);
      }
    },
    [date, startTime, endTime, filter, search]
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void loadRooms(controller.signal);
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [loadRooms]);

  const openModal = (room: ApiRoom) => {
    setSelectedRoom(room);
    setModalStartTime(startTime);
    setModalEndTime(endTime);
    setParticipantCount("1");
    setPurpose("");
    setModalError("");
    setAlternativeRooms([]);
  };

  const handleRequestSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedRoom || submitting) return;
    setModalError("");
    setAlternativeRooms([]);

    if (modalEndTime <= modalStartTime) {
      setModalError("End time must be after start time.");
      return;
    }

    const token = getStoredToken();
    if (!token) {
      setModalError("Session expired. Please sign in again.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/bookings`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          roomId: selectedRoom.id,
          date,
          startTime: modalStartTime,
          endTime: modalEndTime,
          participantCount: Number(participantCount) || 1,
          purpose: purpose.trim(),
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (res.status === 409 || data.conflict) {
        setModalError(
          "Booking Blocked: Room is already reserved for this time slot"
        );
        setAlternativeRooms(data.alternativeRooms || []);
        return;
      }

      if (!res.ok) {
        setModalError(data.message || "Failed to submit booking request");
        return;
      }

      setToast(
        `Request submitted for ${selectedRoom.name} (${modalStartTime}–${modalEndTime})`
      );
      setSelectedRoom(null);
      await loadRooms();
      setTimeout(() => setToast(""), 4000);
    } catch {
      setModalError(`Unable to reach server at ${API_BASE}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F2EC] text-[#30251F]">
      <Navbar user={user} />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6 sm:mb-8">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#30251F]">
              Browse &amp; Book Rooms
            </h1>
            <p className="text-sm text-[#74665C] mt-1">
              Inspect live slot availability and submit conflict-free room requests.
            </p>
          </div>

          {toast && (
            <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#245B3C]/10 border border-[#245B3C]/30 text-sm font-medium text-[#245B3C] shadow-sm">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{toast}</span>
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-[#E9E2D8] border border-[#E4DBD0] p-3.5 sm:p-4 mb-6 sm:mb-8 space-y-3">
          <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[#74665C] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by room name or building..."
                className="w-full h-11 pl-11 pr-4 rounded-xl bg-[#FFFFFF] border border-[#E4DBD0] text-sm text-[#30251F] placeholder:text-[#74665C]/60 focus:outline-none focus:ring-2 focus:ring-[#30251F]/20 focus:border-[#30251F] transition"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {FILTERS.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setFilter(type)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    filter === type
                      ? "bg-[#A94E2B] text-[#FFFFFF] shadow-sm"
                      : "bg-[#FFFFFF] text-[#74665C] border border-[#E4DBD0] hover:text-[#30251F]"
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#74665C] mb-1">
                Date
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-[#30251F] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full h-11 pl-10 pr-3 rounded-xl bg-[#FFFFFF] border border-[#E4DBD0] text-sm text-[#30251F] focus:outline-none focus:ring-2 focus:ring-[#30251F]/20 focus:border-[#30251F] transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#74665C] mb-1">
                Start Time
              </label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-[#FFFFFF] border border-[#E4DBD0] text-sm text-[#30251F] focus:outline-none focus:ring-2 focus:ring-[#30251F]/20 focus:border-[#30251F] transition"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#74665C] mb-1">
                End Time
              </label>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-[#FFFFFF] border border-[#E4DBD0] text-sm text-[#30251F] focus:outline-none focus:ring-2 focus:ring-[#30251F]/20 focus:border-[#30251F] transition"
              />
            </div>
          </div>
        </div>

        {fetchError && (
          <div className="mb-6 flex items-center gap-2.5 rounded-xl bg-[#A43D2D]/10 border border-[#A43D2D]/30 px-4 py-3 text-sm text-[#A43D2D]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{fetchError}</span>
          </div>
        )}

        {loadingRooms ? (
          <div className="rounded-2xl bg-[#FFFFFF] border border-[#E4DBD0] p-12 flex items-center justify-center gap-2.5 text-sm text-[#74665C]">
            <Loader2 className="w-4 h-4 animate-spin text-[#30251F]" />
            <span>Loading rooms...</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-6">
            {rooms.map((room) => {
              const isBusy =
                room.isBusy ||
                room.bookings.some(
                  (slot) =>
                    slot.startTime < endTime && slot.endTime > startTime
                );

              return (
                <div
                  key={room.id}
                  className="min-w-0 rounded-2xl bg-[#FFFFFF] border border-[#E4DBD0] shadow-sm p-5 sm:p-6 flex flex-col justify-between hover:border-[#74665C]/50 transition"
                >
                  <div>
                    {room.imageUrl && (
                      <img
                        src={
                          room.imageUrl.startsWith("/uploads/")
                            ? `${SERVER_ORIGIN}${room.imageUrl}`
                            : room.imageUrl
                        }
                        alt={room.name}
                        className="w-full h-36 object-cover rounded-xl border border-[#E4DBD0] mb-4"
                      />
                    )}
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <h2 className="text-lg font-semibold tracking-tight text-[#30251F] leading-snug break-words">
                        {room.name}
                      </h2>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="px-2.5 py-1 rounded-lg text-[11px] font-semibold tracking-wide bg-[#F5F2EC] text-[#74665C] border border-[#E4DBD0]">
                          {room.type}
                        </span>
                        <span
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold tracking-wide ${
                            room.status === "MAINTENANCE"
                              ? "bg-amber-500/15 text-amber-800"
                              : room.status === "UNAVAILABLE"
                                ? "bg-[#74665C]/15 text-[#74665C]"
                                : isBusy
                                  ? "bg-[#A43D2D]/10 text-[#A43D2D]"
                                  : "bg-[#245B3C]/10 text-[#245B3C]"
                          }`}
                        >
                          {room.status && room.status !== "AVAILABLE"
                            ? room.status
                            : isBusy
                              ? "BUSY"
                              : "FREE"}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#74665C] mb-5">
                      <span className="flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-[#30251F] shrink-0" />
                        {room.building}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#30251F] shrink-0" />
                        {room.floor}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-[#30251F] shrink-0" />
                        {room.capacity} Seats
                      </span>
                    </div>

                    {room.facilities && room.facilities.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mb-4">
                        {room.facilities.slice(0, 4).map((fac) => (
                          <span
                            key={fac}
                            className="px-2 py-0.5 rounded-md bg-[#F5F2EC] border border-[#E4DBD0] text-[11px] text-[#30251F]"
                          >
                            {fac}
                          </span>
                        ))}
                        {room.facilities.length > 4 && (
                          <span className="px-2 py-0.5 rounded-md bg-[#E9E2D8] text-[11px] text-[#74665C]">
                            +{room.facilities.length - 4}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="rounded-xl bg-[#F5F2EC] border border-[#E4DBD0] p-3.5 mb-5">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-medium text-[#74665C] flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-[#30251F]" />
                          Booked Slots ({date})
                        </span>
                      </div>

                      {room.bookings.length === 0 ? (
                        <p className="text-xs font-medium text-[#245B3C]">
                          All slots open for this date
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {room.bookings.map((slot) => (
                            <span
                              key={slot.id}
                              className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                                slot.status === "APPROVED"
                                  ? "bg-[#A43D2D]/10 text-[#A43D2D]"
                                  : "bg-[#E9E2D8] text-[#30251F]"
                              }`}
                            >
                              {slot.startTime}–{slot.endTime} • {slot.status}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={Boolean(room.status && room.status !== "AVAILABLE")}
                    onClick={() => openModal(room)}
                    className="w-full h-11 rounded-xl bg-[#A94E2B] text-[#FFFFFF] font-semibold text-sm hover:bg-[#934223] disabled:bg-[#E9E2D8] disabled:text-[#74665C] disabled:cursor-not-allowed transition cursor-pointer"
                  >
                    {room.status === "MAINTENANCE"
                      ? "Under Maintenance"
                      : room.status === "UNAVAILABLE"
                        ? "Currently Unavailable"
                        : "Request Room"}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {!loadingRooms && rooms.length === 0 && !fetchError && (
          <div className="rounded-2xl bg-[#FFFFFF] border border-[#E4DBD0] p-10 sm:p-12 text-center">
            <p className="text-[#30251F] font-semibold">No matching rooms found</p>
            <p className="text-sm text-[#74665C] mt-1">
              Try clearing your search or switching room type filters.
            </p>
          </div>
        )}
      </main>

      {selectedRoom && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#30251F]/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-[#FFFFFF] border border-[#E4DBD0] p-6 sm:p-7 shadow-xl">
            <div className="flex items-start justify-between gap-3 mb-5">
              <div className="min-w-0">
                <span className="text-xs font-semibold text-[#74665C] uppercase tracking-wider">
                  Room Reservation
                </span>
                <h3 className="text-xl font-bold text-[#30251F] mt-0.5 break-words">
                  {selectedRoom.name}
                </h3>
                <p className="text-xs text-[#74665C] mt-0.5">
                  Date: {date} • {selectedRoom.floor}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRoom(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg bg-[#F5F2EC] text-[#74665C] hover:text-[#30251F] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalError && (
              <div className="mb-4 rounded-xl bg-[#A43D2D]/10 border border-[#A43D2D]/30 p-3.5 text-sm">
                <div className="flex items-start gap-2.5 text-[#A43D2D] font-semibold">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
                {alternativeRooms.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-[#A43D2D]/20">
                    <p className="text-xs font-semibold text-[#30251F] mb-2">
                      Alternative free rooms for {modalStartTime}–{modalEndTime}:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {alternativeRooms.slice(0, 5).map((alt) => (
                        <button
                          key={alt.id}
                          type="button"
                          onClick={() => {
                            const matched = rooms.find((r) => r.id === alt.id);
                            if (matched) setSelectedRoom(matched);
                            setModalError("");
                            setAlternativeRooms([]);
                          }}
                          className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#245B3C]/10 text-[#245B3C] hover:brightness-95 cursor-pointer"
                        >
                          {alt.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <form onSubmit={handleRequestSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#30251F] mb-1.5">
                    Start Time
                  </label>
                  <input
                    type="time"
                    required
                    value={modalStartTime}
                    onChange={(e) => setModalStartTime(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-[#FFFFFF] border border-[#E4DBD0] text-sm text-[#30251F] focus:outline-none focus:border-[#30251F]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#30251F] mb-1.5">
                    End Time
                  </label>
                  <input
                    type="time"
                    required
                    value={modalEndTime}
                    onChange={(e) => setModalEndTime(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-[#FFFFFF] border border-[#E4DBD0] text-sm text-[#30251F] focus:outline-none focus:border-[#30251F]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#30251F] mb-1.5">
                  Participants (max {selectedRoom.capacity})
                </label>
                <input
                  type="number"
                  min={1}
                  max={selectedRoom.capacity}
                  required
                  value={participantCount}
                  onChange={(e) => setParticipantCount(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#FFFFFF] border border-[#E4DBD0] text-sm text-[#30251F] focus:outline-none focus:border-[#30251F]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#30251F] mb-1.5">
                  Purpose
                </label>
                <textarea
                  required
                  rows={3}
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  placeholder="e.g., Security Lab Project Presentation"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FFFFFF] border border-[#E4DBD0] text-sm text-[#30251F] placeholder:text-[#74665C]/60 focus:outline-none focus:border-[#30251F] resize-none"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setSelectedRoom(null)}
                  className="flex-1 h-11 rounded-xl bg-[#E9E2D8] text-[#30251F] text-sm font-semibold hover:brightness-95 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 h-11 rounded-xl bg-[#A94E2B] text-[#FFFFFF] text-sm font-semibold hover:bg-[#934223] disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{submitting ? "Submitting..." : "Submit Request"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function DashboardPage() {
  return (
    <AuthGuard>{(user) => <DashboardContent user={user} />}</AuthGuard>
  );
}
