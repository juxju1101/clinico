"use client";

import { Clock } from "lucide-react";
import { cn } from "@/lib/utils";

export interface TimerBadgeProps {
  seconds: number;
  isWarning?: boolean;
  showLiveDot?: boolean;
  className?: string;
}

export function TimerBadge({
  seconds,
  isWarning = false,
  showLiveDot = false,
  className,
}: TimerBadgeProps) {
  const mins = Math.floor(seconds / 60);
  const secs = Math.max(0, Math.floor(seconds % 60));
  const formatted = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

  return (
    <div
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium",
        isWarning
          ? "border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300"
          : "border-border bg-surface text-foreground",
        className
      )}
    >
      {showLiveDot ? (
        <span
          className={cn(
            "h-1.5 w-1.5 rounded-full",
            isWarning ? "bg-amber-500" : "bg-primary"
          )}
        />
      ) : (
        <Clock className="h-3 w-3 text-primary" />
      )}
      <span>{formatted}</span>
    </div>
  );
}
