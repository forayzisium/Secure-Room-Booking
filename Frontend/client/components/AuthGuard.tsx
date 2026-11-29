"use client";

import { ReactNode, useEffect, useMemo, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Shield } from "lucide-react";
import { getStoredToken } from "@/lib/auth";
import { User } from "@/lib/types";

interface AuthGuardProps {
  children: (user: User) => ReactNode;
}

const emptySubscribe = () => () => { };

export default function AuthGuard({ children }: AuthGuardProps) {
  const router = useRouter();
  const rawUser = useSyncExternalStore(
    emptySubscribe,
    () => (getStoredToken() ? localStorage.getItem("user") : null),
    () => undefined
  );

  const user = useMemo<User | null>(() => {
    if (!rawUser) return null;
    try {
      return JSON.parse(rawUser) as User;
    } catch {
      return null;
    }
  }, [rawUser]);

  useEffect(() => {
    if (rawUser !== undefined && !user) {
      router.replace("/login");
    }
  }, [rawUser, user, router]);

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F3EFEA] text-[#23150E] gap-3">
        <div className="p-3 rounded-2xl bg-[#FAF7F4] border border-[#E4DDD4] shadow-lg shadow-stone-900/5">
          <Shield className="w-7 h-7 text-[#23150E] animate-pulse" />
        </div>
        <p className="text-sm text-[#6E655F]">Verifying session...</p>
      </div>
    );
  }

  return <>{children(user)}</>;
}
