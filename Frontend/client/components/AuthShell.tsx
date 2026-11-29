import { ReactNode } from "react";
import { CalendarCheck2, Clock, LockKeyhole, ShieldCheck } from "lucide-react";
import { AUTH_CONFIG } from "@/lib/config";

interface AuthShellProps {
  children: ReactNode;
  wide?: boolean;
}

const HIGHLIGHTS = [
  {
    icon: CalendarCheck2,
    title: "Easy Booking",
    description: "Simple reservations.",
  },
  {
    icon: ShieldCheck,
    title: "Secure Access",
    description: "Verified check-in.",
  },
  {
    icon: Clock,
    title: "Smart Scheduling",
    description: "Conflict-free booking.",
  },
];

export default function AuthShell({ children, wide = false }: AuthShellProps) {
  return (
    <div className="min-h-screen bg-[#F5F2EC] text-[#30251F] flex items-center justify-center px-4 py-8 sm:px-8 lg:px-12">
      <div
        className={`w-full ${
          wide ? "max-w-[1240px]" : "max-w-[1100px]"
        } grid grid-cols-1 lg:grid-cols-12 gap-8 md:gap-10 lg:gap-16 xl:gap-24 items-center`}
      >
        <section className="lg:col-span-5 flex flex-col justify-center">
          <div className="w-full max-w-[460px] space-y-6 sm:space-y-7">
            <div className="border-l-2 border-[#30251F] pl-4">
              <p className="text-2xl sm:text-[28px] font-bold tracking-tight text-[#30251F] leading-none">
                {AUTH_CONFIG.brandName}
              </p>
              <p className="text-xs sm:text-sm font-medium text-[#74665C] mt-1.5">
                {AUTH_CONFIG.platformSubtitle}
              </p>
            </div>

            <div className="space-y-3">
              <h1 className="text-2xl sm:text-3xl lg:text-[40px] font-bold tracking-tight text-[#30251F] leading-[1.15]">
                Your Campus. Your Space. Your Security.
              </h1>
              <p className="text-base sm:text-lg font-semibold text-[#30251F]/85 leading-snug">
                A smarter way to manage shared spaces.
              </p>
              <p className="hidden sm:block text-sm sm:text-[15px] text-[#74665C] leading-relaxed pt-1">
                Reserve halls, laboratories, and seminar rooms through one
                unified platform. Experience seamless scheduling, transparent
                approvals, and secure check-in.
              </p>
            </div>

            <div className="hidden sm:block border-t border-[#E4DBD0] pt-6">
              <ul className="space-y-4">
                {HIGHLIGHTS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.title} className="flex items-center gap-3.5">
                      <div className="w-9 h-9 rounded-xl bg-[#E9E2D8] border border-[#E4DBD0] flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4 text-[#30251F]" />
                      </div>
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <span className="text-sm font-semibold text-[#30251F]">
                          {item.title}
                        </span>
                        <span className="text-xs text-[#74665C]">
                          — {item.description}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </section>

        <section className="lg:col-span-7 flex lg:justify-end">
          <div
            className={`w-full ${
              wide ? "max-w-[700px]" : "max-w-[460px]"
            } rounded-[18px] bg-[#FFFFFF] border border-[#E4DBD0] p-6 sm:p-9 lg:p-10 shadow-[0_10px_30px_rgba(48,37,31,0.06)]`}
          >
            {children}
          </div>
        </section>
      </div>
    </div>
  );
}

export function SecurityNotice({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-2 text-xs text-[#74665C]">
      <LockKeyhole className="w-3.5 h-3.5 text-[#30251F] shrink-0" />
      <span>{text}</span>
    </div>
  );
}
