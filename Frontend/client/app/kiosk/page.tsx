"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, MapPin, Users, Clock } from "lucide-react";
import { API_BASE } from "@/lib/api";
import { AUTH_CONFIG } from "@/lib/config";
import { toMinutes } from "@/lib/store";
import { RoomType } from "@/lib/types";

interface LiveBooking {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  purpose: string;
  status: string;
  checkedIn?: boolean;
}

interface LiveRoom {
  id: string;
  name: string;
  type: RoomType;
  floor: string;
  capacity: number;
  building: string;
  status?: "AVAILABLE" | "UNAVAILABLE" | "MAINTENANCE";
  facilities?: string[];
  bookings: LiveBooking[];
}

export default function KioskPage() {
  const [rooms, setRooms] = useState<LiveRoom[]>([]);
  const [today, setToday] = useState("");
  const [now, setNow] = useState<Date | null>(null);

  const loadLiveRooms = useCallback(async () => {
    setNow(new Date());
    try {
      const res = await fetch(`${API_BASE}/rooms/live`);
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.rooms)) {
        setRooms(data.rooms);
        setToday(data.date || "");
      }
    } catch {
      // Keep last known live state on transient network failure
    }
  }, []);

  useEffect(() => {
    const init = setTimeout(() => {
      void loadLiveRooms();
    }, 0);
    const timer = setInterval(() => {
      void loadLiveRooms();
    }, 15000);
    return () => {
      clearTimeout(init);
      clearInterval(timer);
    };
  }, [loadLiveRooms]);

  const dhakaNow = now ? new Date(now.getTime() + 6 * 60 * 60 * 1000) : null;
  const currentMinutes = dhakaNow
    ? dhakaNow.getUTCHours() * 60 + dhakaNow.getUTCMinutes()
    : 0;

  return (
    <div className="min-h-screen bg-[#F5F2EC] text-[#30251F] p-4 sm:p-8 lg:p-10 flex flex-col justify-between">
      <div>
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 mb-6 sm:mb-8 border-b border-[#E4DBD0]">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#30251F]">
              {AUTH_CONFIG.brandName} — Live Status Board
            </h1>
            <p className="text-sm text-[#74665C] mt-0.5">
              Real-time room occupancy {today ? `for ${today} (Asia/Dhaka)` : ""}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="px-4 py-2 rounded-xl bg-[#FFFFFF] border border-[#E4DBD0] shadow-sm font-mono text-base font-semibold text-[#30251F]">
              {now
                ? now.toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone: "Asia/Dhaka",
                  })
                : "--:--"}
            </div>
            <Link
              href="/dashboard"
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FFFFFF] border border-[#E4DBD0] text-sm font-semibold text-[#30251F] hover:bg-[#E9E2D8] shadow-sm transition"
            >
              <ArrowLeft className="w-4 h-4" />
              Exit Kiosk
            </Link>
          </div>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-6">
          {rooms.map((room) => {
            const todaysApproved = [...room.bookings].sort(
              (a, b) => toMinutes(a.startTime) - toMinutes(b.startTime)
            );

            const activeBooking = todaysApproved.find(
              (b) =>
                currentMinutes >= toMinutes(b.startTime) &&
                currentMinutes < toMinutes(b.endTime)
            );

            const nextBooking = todaysApproved.find(
              (b) => toMinutes(b.startTime) > currentMinutes
            );

            const isOccupied = Boolean(activeBooking && activeBooking.checkedIn);
            const isCheckinPending = Boolean(activeBooking && !activeBooking.checkedIn);
            const isReserved = Boolean(!activeBooking && nextBooking);
            const isDark = isOccupied;

            return (
              <div
                key={room.id}
                className={`min-w-0 rounded-2xl p-6 border shadow-sm transition ${
                  isDark
                    ? "bg-[#30251F] text-[#FFFFFF] border-[#30251F]"
                    : "bg-[#FFFFFF] text-[#30251F] border-[#E4DBD0]"
                }`}
              >
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div className="min-w-0">
                    <span
                      className={`text-xs font-semibold uppercase tracking-wider ${
                        isDark ? "text-[#E9E2D8]" : "text-[#74665C]"
                      }`}
                    >
                      {room.type}
                    </span>
                    <h2 className="text-xl font-semibold mt-0.5 break-words">
                      {room.name}
                    </h2>
                  </div>

                  <span
                    className={`px-3 py-1 rounded-full text-xs font-semibold tracking-wider shrink-0 ${
                      room.status === "MAINTENANCE"
                        ? "bg-amber-600 text-white"
                        : room.status === "UNAVAILABLE"
                          ? "bg-[#74665C] text-white"
                          : isOccupied
                            ? "bg-[#A43D2D] text-white"
                            : isCheckinPending
                              ? "bg-[#B37A22] text-white"
                              : isReserved
                                ? "bg-[#30251F] text-white"
                                : "bg-[#245B3C] text-white"
                    }`}
                  >
                    {room.status && room.status !== "AVAILABLE"
                      ? room.status
                      : isOccupied
                        ? "OCCUPIED"
                        : isCheckinPending
                          ? "CHECK-IN PENDING"
                          : isReserved
                            ? "RESERVED"
                            : "AVAILABLE"}
                  </span>
                </div>

                <div
                  className={`flex flex-wrap items-center gap-4 text-xs mb-5 ${
                    isDark ? "text-[#E9E2D8]" : "text-[#74665C]"
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" />
                    {room.floor}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" />
                    {room.capacity} Seats
                  </span>
                </div>

                <div
                  className={`rounded-xl p-3.5 text-xs ${
                    isOccupied
                      ? "bg-[#FDECE8] border border-[#F3B8AD]"
                      : isCheckinPending
                        ? "bg-[#FDF6E7] border border-[#E8C988]"
                        : "bg-[#F5F2EC] border border-[#E4DBD0]"
                  }`}
                >
                  {activeBooking ? (
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`font-bold ${
                            isOccupied ? "text-[#B83A2D]" : "text-[#9A6700]"
                          }`}
                        >
                          {isOccupied ? "Occupied" : "Check-in Pending"}
                        </span>
                        <span className="text-[#1A211E] font-medium flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          {activeBooking.startTime} – {activeBooking.endTime}
                        </span>
                      </div>
                      <p className="text-[#1A211E] break-words">
                        {activeBooking.purpose}
                      </p>
                    </div>
                  ) : nextBooking ? (
                    <p className="text-[#74665C] font-medium flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      Next reserved: {nextBooking.startTime} – {nextBooking.endTime}
                    </p>
                  ) : (
                    <p className="text-[#245B3C] font-medium">
                      Open for reservations all day
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
