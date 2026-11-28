"use client";

import { cn } from "@/lib/utils";

export interface ProgressBarProps {
  label: string;
  percentage: number;
  sublabel?: string;
  tone?: "primary" | "secondary";
  size?: "sm" | "md";
  className?: string;
}

export function ProgressBar({
  label,
  percentage,
  sublabel,
  tone = "primary",
  size = "md",
  className,
}: ProgressBarProps) {
  const safePercentage = Number.isFinite(percentage) ? percentage : 0;
  const clamped = Math.max(0, Math.min(100, Math.round(safePercentage)));

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-baseline justify-between gap-2">
        <div className="min-w-0">
          <span
            className={cn(
              "font-normal text-[#F3F5F7]",
              size === "sm" ? "text-xs" : "text-[13px]"
            )}
          >
            {label}
          </span>
          {sublabel && (
            <span className="ml-2 text-[11px] text-[#646D78]">{sublabel}</span>
          )}
        </div>
        <span
          className={cn(
            "shrink-0 font-mono font-normal tabular-nums",
            size === "sm" ? "text-xs" : "text-[13px]",
            tone === "primary" ? "text-[#F3F5F7]" : "text-[#9BA3AE]"
          )}
        >
          {clamped}%
        </span>
      </div>

      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clamped}
        className="h-[2px] w-full overflow-hidden rounded-none bg-white/[0.08]"
      >
        <div
          className={cn(
            "h-full rounded-none transition-all duration-500",
            tone === "primary" ? "bg-[#C2F038]" : "bg-[#9BA3AE]"
          )}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}
