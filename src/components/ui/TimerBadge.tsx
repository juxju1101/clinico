"use client";

import { Clock } from "lucide-react";
import { cn } from "@/lib/utils";

export interface TimerBadgeProps {
  seconds: number;
  isWarning?: boolean;
  className?: string;
}

export function TimerBadge({
  seconds,
  isWarning = false,
  className,
}: TimerBadgeProps) {
  const mins = Math.floor(seconds / 60);
  const secs = Math.max(0, Math.floor(seconds % 60));
  const formatted = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

  return (
    <div
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs font-medium",
        isWarning
          ? "border-amber-700/70 bg-amber-950/60 text-amber-200"
          : "border-slate-700 bg-slate-900 text-slate-200",
        className
      )}
    >
      <Clock className="h-3.5 w-3.5" />
      <span>{formatted}</span>
    </div>
  );
}
