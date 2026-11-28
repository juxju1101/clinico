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
  const safeSeconds =
    Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const mins = Math.floor(safeSeconds / 60);
  const secs = safeSeconds % 60;
  const formatted = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

  return (
    <div
      className={cn(
        "inline-flex items-center gap-2 font-mono text-xs font-normal tabular-nums",
        isWarning ? "text-amber-300" : "text-[#F3F5F7]",
        className
      )}
    >
      {showLiveDot ? (
        <span
          className={cn(
            "h-[5px] w-[5px] rounded-full",
            isWarning ? "bg-amber-400" : "bg-[#C2F038]"
          )}
        />
      ) : (
        <Clock className="h-3.5 w-3.5 text-[#646D78]" />
      )}
      <span>{formatted}</span>
    </div>
  );
}
