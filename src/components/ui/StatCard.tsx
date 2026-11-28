"use client";

import type { ReactNode } from "react";
import { ArrowDownRight } from "lucide-react";
import { cn } from "@/lib/utils";

export interface StatCardProps {
  label: string;
  value: string | number;
  hint?: string;
  icon?: ReactNode;
  onAction?: () => void;
  actionLabel?: string;
  className?: string;
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  onAction,
  actionLabel = "Open details",
  className,
}: StatCardProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-1.5 rounded-xl border border-border bg-surface p-4 shadow-subtle",
        className
      )}
    >
      <div className="flex items-center justify-between text-xs text-muted">
        <span>{label}</span>
        {icon}
      </div>
      <div className="flex items-center justify-between gap-2">
        <div className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
          {value}
        </div>
        {onAction && (
          <button
            type="button"
            onClick={onAction}
            aria-label={actionLabel}
            title={actionLabel}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border bg-surface-muted/60 text-muted transition-colors hover:border-primary hover:bg-primary/10 hover:text-primary"
          >
            <ArrowDownRight className="h-4 w-4" />
          </button>
        )}
      </div>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}
