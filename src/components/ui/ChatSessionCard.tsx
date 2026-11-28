"use client";

import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { TimerBadge } from "./TimerBadge";

export interface ChatSessionCardProps {
  patientName: string;
  roleName: string;
  difficulty: number;
  previewText: string;
  elapsedSeconds: number;
  updatedAt?: string;
  status?: "in_progress" | "completed";
  showStatus?: boolean;
  selected?: boolean;
  icon?: ReactNode;
  onSelect?: () => void;
  className?: string;
}

export function ChatSessionCard({
  patientName,
  roleName,
  difficulty,
  previewText,
  elapsedSeconds,
  updatedAt,
  status = "in_progress",
  showStatus = false,
  selected = false,
  icon,
  onSelect,
  className,
}: ChatSessionCardProps) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "group flex w-full items-start justify-between gap-3 rounded-none border px-3.5 py-3 text-left transition-colors",
        selected
          ? "border-primary bg-surface-elevated text-foreground"
          : "border-border bg-surface text-foreground hover:border-primary hover:bg-surface-elevated",
        className
      )}
    >
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {icon && <span className="text-primary">{icon}</span>}
          <span className="text-xs font-semibold text-foreground">
            {patientName}
          </span>
          <span className="text-[11px] text-muted">· {roleName}</span>
          <span className="rounded-[2px] border border-secondary/35 bg-secondary/10 px-1.5 py-0.5 font-mono text-[10px] text-secondary">
            Lv.{difficulty}
          </span>
          {showStatus && (
            <span
              className={cn(
                "rounded-[2px] px-1.5 py-0.5 font-mono text-[10px]",
                status === "completed"
                  ? "border border-primary/40 bg-primary/10 text-primary"
                  : "border border-border bg-surface-muted text-muted"
              )}
            >
              {status === "completed" ? "Completed" : "In Progress"}
            </span>
          )}
        </div>

        <p className="line-clamp-2 text-xs leading-relaxed text-muted">
          {previewText}
        </p>

        <div className="flex items-center gap-2 pt-0.5">
          <TimerBadge seconds={elapsedSeconds} showLiveDot={status === "in_progress"} />
          {updatedAt && (
            <span className="font-mono text-[10px] text-muted">
              {updatedAt}
            </span>
          )}
        </div>
      </div>

      <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
    </button>
  );
}
