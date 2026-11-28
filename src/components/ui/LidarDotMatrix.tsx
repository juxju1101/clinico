"use client";

import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

export interface LidarDotMatrixProps {
  variant?: "radial" | "grid";
  className?: string;
}

const RADIAL_MASK =
  "radial-gradient(ellipse 82% 76% at 50% 46%, #000 32%, transparent 100%)";

/**
 * Subtle LiDAR spatial dot-matrix texture rendered over #0B0E11 canvas surfaces.
 */
export function LidarDotMatrix({
  variant = "radial",
  className,
}: LidarDotMatrixProps) {
  const style: CSSProperties =
    variant === "radial"
      ? {
          backgroundImage:
            "radial-gradient(circle, rgba(243, 245, 247, 0.92) 0.75px, transparent 0.75px)",
          backgroundSize: "18px 18px",
          maskImage: RADIAL_MASK,
          WebkitMaskImage: RADIAL_MASK,
        }
      : {
          backgroundImage:
            "radial-gradient(circle, rgba(243, 245, 247, 0.92) 0.75px, transparent 0.75px)",
          backgroundSize: "20px 20px",
        };

  return (
    <div
      aria-hidden="true"
      style={style}
      className={cn(
        "pointer-events-none absolute inset-0 opacity-[0.14]",
        className
      )}
    />
  );
}
