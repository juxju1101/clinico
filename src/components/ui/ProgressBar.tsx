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
  const clamped = Math.max(0, Math.min(100, Math.round(percentage)));

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-baseline justify-between gap-2">
        <div className="min-w-0">
          <span
            className={cn(
              "font-medium text-foreground",
              size === "sm" ? "text-xs" : "text-sm"
            )}
          >
            {label}
          </span>
          {sublabel && (
            <span className="ml-2 text-[11px] text-muted">{sublabel}</span>
          )}
        </div>
        <span
          className={cn(
            "shrink-0 font-mono font-semibold tabular-nums",
            size === "sm" ? "text-xs" : "text-sm",
            tone === "primary"
              ? "text-foreground dark:text-primary"
              : "text-secondary"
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
        className={cn(
          "w-full overflow-hidden rounded-full border border-border bg-surface-muted",
          size === "sm" ? "h-2" : "h-2.5"
        )}
      >
        <div
          className={cn(
            "h-full rounded-full transition-all duration-500",
            tone === "primary" ? "bg-primary" : "bg-secondary"
          )}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}
