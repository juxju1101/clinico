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
        "rounded-none border border-white/[0.08] text-[#F3F5F7]",
        variant === "elevated" ? "bg-[#11151A]" : "bg-[#0B0E11]",
        className
      )}
    >
      {children}
    </div>
  );
}
