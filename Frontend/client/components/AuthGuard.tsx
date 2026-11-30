"use client";

import { ReactNode, useEffect, useMemo, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { getStoredToken, getStoredUserRaw } from "@/lib/auth";
import { AUTH_CONFIG } from "@/lib/config";
import { User } from "@/lib/types";

interface AuthGuardProps {
  children: (user: User) => ReactNode;
}

const emptySubscribe = () => () => {};

export default function AuthGuard({ children }: AuthGuardProps) {
  const router = useRouter();
  const pathname = usePathname();
  const rawUser = useSyncExternalStore(
    emptySubscribe,
    () => (getStoredToken() ? getStoredUserRaw() : null),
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
      return;
    }
    if (user?.mustChangePassword && pathname !== "/change-password") {
      router.replace("/change-password");
    }
  }, [rawUser, user, pathname, router]);

  if (!user || (user.mustChangePassword && pathname !== "/change-password")) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F5F2EC] text-[#30251F] gap-2">
        <p className="text-xl font-bold tracking-tight animate-pulse">
          {AUTH_CONFIG.brandName}
        </p>
        <p className="text-sm text-[#74665C]">Verifying session...</p>
      </div>
    );
  }

  return <>{children(user)}</>;
}
