"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface DepartmentCardProps {
  name: string;
  description?: string;
  caseCount?: number;
  icon?: ReactNode;
  trailing?: ReactNode;
  selected?: boolean;
  onSelect?: () => void;
  className?: string;
}

export function DepartmentCard({
  name,
  description,
  caseCount,
  icon,
  trailing,
  selected = false,
  onSelect,
  className,
}: DepartmentCardProps) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "group flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3.5 text-left shadow-subtle transition-colors",
        selected
          ? "border-primary bg-surface-elevated text-foreground ring-1 ring-primary/30"
          : "border-border bg-surface text-foreground hover:border-primary/45 hover:bg-surface-elevated",
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-3.5">
        {icon && (
          <div
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors",
              selected
                ? "border-primary bg-primary/15 text-primary"
                : "border-primary/35 bg-primary/10 text-primary group-hover:border-primary/60 dark:border-border dark:bg-background/70"
            )}
          >
            {icon}
          </div>
        )}
        <div className="min-w-0">
          <div className="text-sm font-medium text-foreground">{name}</div>
          {description && (
            <p className="truncate text-xs text-muted">{description}</p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {typeof caseCount === "number" && (
          <span className="rounded-full border border-border bg-surface-muted px-2.5 py-0.5 font-mono text-[11px] text-muted">
            {caseCount} {caseCount === 1 ? "case" : "cases"}
          </span>
        )}
        {trailing}
      </div>
    </button>
  );
}
