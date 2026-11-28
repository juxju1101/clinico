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
              "font-normal text-[var(--text-primary)]",
              size === "sm" ? "text-xs" : "text-[13px]"
            )}
          >
            {label}
          </span>
          {sublabel && (
            <span className="ml-2 text-xs text-[var(--text-muted)]">
              {sublabel}
            </span>
          )}
        </div>
        <span
          className={cn(
            "shrink-0 font-mono font-normal tabular-nums",
            size === "sm" ? "text-xs" : "text-[13px]",
            tone === "primary"
              ? "text-[var(--text-primary)]"
              : "text-[var(--text-secondary)]"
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
        className="h-[2px] w-full overflow-hidden rounded-none bg-[var(--border-hairline)]"
      >
        <div
          className={cn(
            "h-full rounded-none transition-all duration-500",
            tone === "primary"
              ? "bg-[var(--accent-secondary)]"
              : "bg-[var(--text-muted)]"
          )}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}
