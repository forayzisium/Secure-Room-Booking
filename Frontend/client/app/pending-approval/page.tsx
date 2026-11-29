"use client";

import { useRouter } from "next/navigation";
import { Clock, LogOut } from "lucide-react";
import AuthShell from "@/components/AuthShell";
import { logoutUser } from "@/lib/auth";

export default function PendingApprovalPage() {
  const router = useRouter();

  const handleSignOut = () => {
    logoutUser();
    router.push("/login");
  };

  return (
    <AuthShell>
      <div className="space-y-5">
        <div className="w-11 h-11 rounded-xl bg-[#E9E2D8] border border-[#E4DBD0] flex items-center justify-center">
          <Clock className="w-5 h-5 text-[#30251F]" />
        </div>

        <div>
          <span className="inline-block px-2.5 py-1 rounded-full text-xs font-semibold bg-[#E9E2D8] text-[#30251F] border border-[#E4DBD0] mb-3">
            Status: Pending Administrative Approval
          </span>
          <h2 className="text-2xl font-bold tracking-tight text-[#30251F]">
            Account Awaiting Approval
          </h2>
          <p className="text-sm text-[#74665C] mt-1.5 leading-relaxed">
            Your student registration has been received. An authorized
            university administrator must approve your account before you can
            reserve rooms or generate check-in OTPs.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          className="w-full py-3 px-4 rounded-xl bg-[#30251F] text-[#FFFFFF] font-semibold text-sm hover:bg-[#30251F]/90 transition flex items-center justify-center gap-2 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </AuthShell>
  );
}
