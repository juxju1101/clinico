"use client";

import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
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
  const isWholeCardTrigger = Boolean(onAction) && !children;

  const content = (
    <>
      <div className="flex w-full items-center justify-between gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--text-muted)] sm:gap-2 sm:text-xs sm:tracking-[0.12em]">
        <span className="truncate">{label}</span>
        {icon}
      </div>

      <div className="mt-3 flex w-full items-center justify-between gap-3">
        <div className="flex items-baseline gap-1.5">
          <span className="text-[36px] font-semibold leading-[1.05] tracking-[-0.03em] tabular-nums text-[var(--text-primary)] xl:text-[42px]">
            {value}
          </span>
          {unit && (
            <span className="text-sm font-normal text-[var(--text-muted)]">
              {unit}
            </span>
          )}
        </div>

        {onAction &&
          (isWholeCardTrigger ? (
            <span
              aria-hidden="true"
              className={cn(
                "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-colors",
                expanded
                  ? "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]"
                  : "border-[var(--border-input)] bg-transparent text-[var(--text-secondary)] group-hover:border-[var(--accent-primary)] group-hover:text-[var(--accent-primary)]"
              )}
            >
              <ArrowUpRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </span>
          ) : (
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
          ))}
      </div>

      {hint && (
        <p className="mt-2 text-[13px] leading-relaxed text-[var(--text-secondary)]">
          {hint}
        </p>
      )}
    </>
  );

  if (isWholeCardTrigger) {
    return (
      <ViewfinderFrame
        className={cn(
          "border transition-colors",
          expanded
            ? "border-[var(--accent-primary)] bg-[var(--bg-surface-elevated)]"
            : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-bracket)] hover:bg-[var(--bg-surface-elevated)]/60",
          className
        )}
      >
        <button
          type="button"
          onClick={onAction}
          aria-label={actionLabel}
          aria-expanded={expanded}
          className="group flex h-full w-full cursor-pointer flex-col justify-between p-5 text-left"
        >
          {content}
        </button>
      </ViewfinderFrame>
    );
  }

  return (
    <ViewfinderFrame
      className={cn(
        "border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5",
        className
      )}
    >
      {content}
      {children && (
        <div className="mt-4 border-t border-[var(--border-hairline)] pt-4">
          {children}
        </div>
      )}
    </ViewfinderFrame>
  );
}
