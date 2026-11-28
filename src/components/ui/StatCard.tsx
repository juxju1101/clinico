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
    <ViewfinderFrame className={cn("bg-[var(--bg-canvas)] p-5", className)}>
      <div className="flex items-center justify-between gap-2 font-mono text-xs font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
        <span>{label}</span>
        {icon}
      </div>

      <div className="mt-3 flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-1.5">
          <span className="text-[40px] font-medium leading-[1.05] tracking-[-0.035em] tabular-nums text-[var(--text-primary)] xl:text-[48px]">
            {value}
          </span>
          {unit && (
            <span className="text-sm font-normal text-[var(--text-muted)]">
              {unit}
            </span>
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
                ? "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]"
                : "border-[var(--border-input)] bg-transparent text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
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

      {hint && (
        <p className="mt-2 text-[13px] leading-relaxed text-[var(--text-secondary)]">
          {hint}
        </p>
      )}

      {children && (
        <div className="mt-4 border-t border-[var(--border-hairline)] pt-4">
          {children}
        </div>
      )}
    </ViewfinderFrame>
  );
}
