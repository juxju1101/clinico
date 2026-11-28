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
        "inline-flex items-center gap-2 rounded-[2px] border px-2.5 py-1 font-mono text-xs font-normal tabular-nums",
        isWarning
          ? "border-amber-500/40 bg-[#11151A] text-amber-300"
          : "border-white/[0.1] bg-[#11151A] text-[#F3F5F7]",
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
        <Clock className="h-3 w-3 text-[#646D78]" />
      )}
      <span>{formatted}</span>
    </div>
  );
}
