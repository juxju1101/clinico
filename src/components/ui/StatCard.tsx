"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ViewfinderFrame } from "./ViewfinderFrame";

export interface StatCardProps {
  label: string;
  value: string | number;
  unit?: string;
  hint?: string;
  icon?: ReactNode;
  className?: string;
}

export function StatCard({
  label,
  value,
  unit,
  hint,
  icon,
  className,
}: StatCardProps) {
  return (
    <ViewfinderFrame className={cn("bg-[#0B0E11] p-5", className)}>
      <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-[0.12em] text-[#646D78]">
        <span>{label}</span>
        {icon}
      </div>
      <div className="mt-3 flex items-baseline gap-1.5">
        <span className="text-[44px] font-light leading-none tracking-[-0.03em] tabular-nums text-[#F3F5F7]">
          {value}
        </span>
        {unit && (
          <span className="text-sm font-normal text-[#646D78]">{unit}</span>
        )}
      </div>
      {hint && <p className="mt-2 text-xs text-[#9BA3AE]">{hint}</p>}
    </ViewfinderFrame>
  );
}
