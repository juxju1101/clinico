"use client";

import type { ReactNode } from "react";
import { ArrowDownRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { ViewfinderFrame } from "./ViewfinderFrame";

export interface StatCardProps {
  label: string;
  value: string | number;
  unit?: string;
  hint?: string;
  icon?: ReactNode;
  onAction?: () => void;
  actionLabel?: string;
  expanded?: boolean;
  children?: ReactNode;
  className?: string;
}

export function StatCard({
  label,
  value,
  unit,
  hint,
  icon,
  onAction,
  actionLabel = "Open details",
  expanded,
  children,
  className,
}: StatCardProps) {
  return (
    <ViewfinderFrame className={cn("bg-[#0B0E11] p-5", className)}>
      <div className="flex items-center justify-between gap-2 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#646D78]">
        <span>{label}</span>
        {icon}
      </div>

      <div className="mt-3 flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-1.5">
          <span className="text-[40px] font-light leading-none tracking-[-0.03em] tabular-nums text-[#F3F5F7] xl:text-[48px]">
            {value}
          </span>
          {unit && (
            <span className="text-sm font-normal text-[#646D78]">{unit}</span>
          )}
        </div>

        {onAction && (
          <button
            type="button"
            onClick={onAction}
            aria-label={actionLabel}
            aria-expanded={expanded}
            title={actionLabel}
            className={cn(
              "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-colors",
              expanded
                ? "border-[#C2F038] bg-[#C2F038]/12 text-[#C2F038]"
                : "border-white/[0.14] bg-transparent text-[#9BA3AE] hover:border-[#C2F038] hover:text-[#C2F038]"
            )}
          >
            <ArrowDownRight
              className={cn(
                "h-4 w-4 transition-transform duration-200",
                expanded && "rotate-180"
              )}
            />
          </button>
        )}
      </div>

      {hint && <p className="mt-2 text-xs text-[#9BA3AE]">{hint}</p>}

      {children && (
        <div className="mt-4 border-t border-white/[0.08] pt-4">{children}</div>
      )}
    </ViewfinderFrame>
  );
}
