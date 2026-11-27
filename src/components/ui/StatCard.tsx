"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface StatCardProps {
  label: string;
  value: string | number;
  hint?: string;
  icon?: ReactNode;
  className?: string;
}

export function StatCard({
  label,
  value,
  hint,
  icon,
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
      <div className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
        {value}
      </div>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}
