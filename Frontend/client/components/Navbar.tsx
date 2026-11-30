"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, Menu, Monitor, UserRound, X } from "lucide-react";
import { logoutUser } from "@/lib/auth";
import { AUTH_CONFIG } from "@/lib/config";
import { User } from "@/lib/types";

interface NavbarProps {
  user: User;
  activeTab?: string;
}

export default function Navbar({ user, activeTab }: NavbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLogout = () => {
    logoutUser();
    router.push("/login");
  };

  const studentLinks = [
    { label: "Browse Rooms", href: "/dashboard", active: pathname === "/dashboard" },
    {
      label: "My Bookings",
      href: "/my-bookings",
      active: pathname === "/my-bookings" && activeTab !== "checkin",
    },
    {
      label: "Security Check-in",
      href: "/my-bookings?focus=checkin",
      active: pathname === "/my-bookings" && activeTab === "checkin",
    },
  ];

  const adminLinks = [
    { label: "Browse Rooms", href: "/dashboard", active: pathname === "/dashboard" },
    {
      label: "Booking Requests",
      href: "/admin",
      active: pathname === "/admin" && activeTab !== "audit",
    },
    {
      label: "Security Audit Log",
      href: "/admin?tab=audit",
      active: pathname === "/admin" && activeTab === "audit",
    },
  ];

  const navLinks = user.role === "ADMIN" ? adminLinks : studentLinks;

  return (
    <header className="sticky top-0 z-40 border-b border-[#E4DDD4] bg-[#FFFFFF]/95 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <Link href="/dashboard" className="shrink-0">
          <span className="block text-lg sm:text-xl font-bold tracking-tight text-[#30251F] leading-none">
            {AUTH_CONFIG.brandName}
          </span>
        </Link>

        <nav className="hidden lg:flex items-center gap-1">
          {navLinks.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              className={`px-3.5 py-2 rounded-xl text-sm transition whitespace-nowrap ${item.active
                  ? "bg-[#E9E2D8] text-[#30251F] font-semibold"
                  : "text-[#74665C] hover:text-[#30251F] hover:bg-[#F5F2EC]"
                }`}
            >
              {item.label}
            </Link>
          ))}
          <Link
            href="/kiosk"
            className="ml-1 px-3.5 py-2 rounded-xl text-sm text-[#74665C] hover:text-[#30251F] hover:bg-[#F5F2EC] flex items-center gap-1.5 transition whitespace-nowrap"
          >
            <Monitor className="w-4 h-4 text-[#30251F]" />
            <span>Live Board</span>
          </Link>
        </nav>

        <div className="flex items-center gap-2.5 sm:gap-3">
          <div className="hidden lg:flex items-center gap-2.5">
            <Link
              href="/profile"
              aria-label="Open profile"
              title="My Profile"
              className={`w-9 h-9 rounded-full flex items-center justify-center border transition ${pathname === "/profile"
                  ? "bg-[#30251F] text-[#FFFFFF] border-[#30251F]"
                  : "bg-[#F5F2EC] text-[#30251F] border-[#E4DBD0] hover:bg-[#E9E2D8]"
                }`}
            >
              <UserRound className="w-4 h-4" />
            </Link>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="hidden lg:inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-transparent text-[#30251F] border border-[#E4DBD0] hover:bg-[#30251F] hover:text-[#FFFFFF] transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Logout</span>
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={menuOpen}
            className="lg:hidden p-2 rounded-xl border border-[#E4DBD0] bg-[#F5F2EC] text-[#30251F] hover:bg-[#E9E2D8] transition cursor-pointer"
          >
            {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <div className="lg:hidden border-t border-[#E4DBD0] bg-[#FFFFFF] px-4 py-4 space-y-3">
          <Link
            href="/profile"
            onClick={() => setMenuOpen(false)}
            className="flex items-center justify-between pb-3 border-b border-[#E4DBD0]"
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#30251F] truncate">
                {user.name}
              </p>
              <p className="text-xs text-[#74665C] truncate">{user.email}</p>
            </div>
            <span
              className={`w-9 h-9 rounded-full flex items-center justify-center border shrink-0 ${
                pathname === "/profile"
                  ? "bg-[#30251F] text-[#FFFFFF] border-[#30251F]"
                  : "bg-[#F5F2EC] text-[#30251F] border-[#E4DBD0]"
              }`}
            >
              <UserRound className="w-4 h-4" />
            </span>
          </Link>

          <nav className="flex flex-col gap-1.5">
            {navLinks.map((item) => (
              <Link
                key={item.label}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                className={`px-3.5 py-2.5 rounded-xl text-sm transition ${item.active
                    ? "bg-[#30251F] text-[#FFFFFF] font-semibold"
                    : "text-[#74665C] bg-[#F5F2EC] hover:text-[#30251F]"
                  }`}
              >
                {item.label}
              </Link>
            ))}
            <Link
              href="/kiosk"
              onClick={() => setMenuOpen(false)}
              className="px-3.5 py-2.5 rounded-xl text-sm text-[#74665C] bg-[#F5F2EC] hover:text-[#30251F] flex items-center gap-2 transition"
            >
              <Monitor className="w-4 h-4 text-[#30251F]" />
              <span>Live Board</span>
            </Link>
          </nav>

          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-[#F5F2EC] text-[#30251F] border border-[#E4DBD0] hover:bg-[#30251F] hover:text-[#FFFFFF] transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Logout</span>
          </button>
        </div>
      )}
    </header>
  );
}
