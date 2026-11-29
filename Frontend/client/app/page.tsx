"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getPostAuthRoute, getStoredToken, getStoredUser } from "@/lib/auth";

export default function HomePage() {
  const router = useRouter();

  useEffect(() => {
    const token = getStoredToken();
    const user = getStoredUser();
    if (token && user) {
      router.replace(getPostAuthRoute(user));
    } else {
      router.replace("/login");
    }
  }, [router]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#F5F2EC] text-[#30251F] gap-2">
      <p className="text-xl font-bold tracking-tight">BoShen</p>
      <p className="text-sm text-[#74665C]">Redirecting...</p>
    </div>
  );
}
