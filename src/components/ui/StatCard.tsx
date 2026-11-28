"use client";

import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

export interface StatCardProps {
  label: string;
  value: string | number;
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
  hint,
  icon,
  onAction,
  actionLabel = "Open details",
  expanded,
  children,
  className,
}: StatCardProps) {
  const isWholeCardTrigger = Boolean(onAction) && !children;

  const cardClassName = cn(
    "flex flex-col gap-2 rounded-xl border p-5 text-left shadow-subtle transition-colors",
    expanded
      ? "border-primary bg-surface-elevated ring-1 ring-primary/30"
      : onAction
        ? "border-border bg-surface hover:border-primary/45 hover:bg-surface-elevated/60"
        : "border-border bg-surface",
    isWholeCardTrigger && "group cursor-pointer w-full",
    className
  );

  const headerAndValue = (
    <>
      <div className="flex w-full items-center justify-between gap-2 text-xs text-muted">
        <span className="font-medium">{label}</span>
        {icon}
      </div>
      <div className="flex w-full items-center justify-between gap-2">
        <div className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground sm:text-[1.7rem]">
          {value}
        </div>
        {onAction &&
          (isWholeCardTrigger ? (
            <span
              aria-hidden="true"
              className={cn(
                "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-colors",
                expanded
                  ? "border-primary bg-primary/15 text-primary"
                  : "border-border bg-surface-muted/60 text-muted group-hover:border-primary group-hover:bg-primary/10 group-hover:text-primary"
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
                  ? "border-primary bg-primary/15 text-primary"
                  : "border-border bg-surface-muted/60 text-muted hover:border-primary hover:bg-primary/10 hover:text-primary"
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
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </>
  );

  if (isWholeCardTrigger) {
    return (
      <button
        type="button"
        onClick={onAction}
        aria-label={actionLabel}
        aria-expanded={expanded}
        className={cardClassName}
      >
        {headerAndValue}
      </button>
    );
  }

  return (
    <div className={cardClassName}>
      {headerAndValue}
      {children && (
        <div className="mt-2 border-t border-border pt-4">{children}</div>
      )}
    </div>
  );
}
