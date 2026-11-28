"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface ViewfinderFrameProps {
  children: ReactNode;
  className?: string;
  bracketClassName?: string;
}

/**
 * Precision Instrument viewfinder frame rendering four 10px x 10px 1px
 * L-shaped corner brackets with no full outer box border.
 */
export function ViewfinderFrame({
  children,
  className,
  bracketClassName,
}: ViewfinderFrameProps) {
  const bracketBase = cn(
    "pointer-events-none absolute z-20 h-2.5 w-2.5 border-[var(--border-bracket)]",
    bracketClassName
  );

  return (
    <div className={cn("relative", className)}>
      <span
        aria-hidden="true"
        className={cn(bracketBase, "left-0 top-0 border-l border-t")}
      />
      <span
        aria-hidden="true"
        className={cn(bracketBase, "right-0 top-0 border-r border-t")}
      />
      <span
        aria-hidden="true"
        className={cn(bracketBase, "bottom-0 left-0 border-b border-l")}
      />
      <span
        aria-hidden="true"
        className={cn(bracketBase, "bottom-0 right-0 border-b border-r")}
      />
      {children}
    </div>
  );
}
