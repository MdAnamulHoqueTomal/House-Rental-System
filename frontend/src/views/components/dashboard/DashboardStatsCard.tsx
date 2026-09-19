import type { ElementType } from "react";

interface DashboardStatsCardProps {
  icon: ElementType;
  value: string | number;
  label: string;
}

export function DashboardStatsCard({ icon: Icon, value, label }: DashboardStatsCardProps) {
  return (
    <div className="flex flex-col gap-6 rounded border border-[#D6CCC2] bg-white p-4">
      <div className="flex items-center justify-between">
        {/* Icon Container */}
        <div className="flex items-center gap-2.5 rounded bg-[#E9DED6] p-2.5">
          <Icon className="h-5 w-5 text-[#403B22]" aria-hidden="true" />
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <span className="font-serif text-[24px] tracking-wide text-[#322D26]">{value}</span>
        <span className="text-[14px] text-[#84796B]">{label}</span>
      </div>
    </div>
  );
}
