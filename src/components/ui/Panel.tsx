"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface PanelProps {
  children: ReactNode;
  variant?: "default" | "elevated";
  className?: string;
}

export function Panel({
  children,
  variant = "default",
  className,
}: PanelProps) {
  return (
    <div
      className={cn(
        "rounded-none border border-[var(--border-hairline)] text-[var(--text-primary)]",
        variant === "elevated"
          ? "bg-[var(--bg-surface-elevated)]"
          : "bg-[var(--bg-canvas)]",
        className
      )}
    >
      {children}
    </div>
  );
}
