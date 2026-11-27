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
        "rounded-xl border border-border text-foreground shadow-subtle",
        variant === "elevated" ? "bg-surface-elevated" : "bg-surface",
        className
      )}
    >
      {children}
    </div>
  );
}
