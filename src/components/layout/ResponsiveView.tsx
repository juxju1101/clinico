"use client";

import type { ReactNode } from "react";
import { useDeviceMode } from "@/hooks/useDeviceMode";

export interface ResponsiveViewProps {
  mobile: ReactNode;
  desktop: ReactNode;
}

/**
 * Automatically switches between the mobile and desktop layouts
 * based on viewport size and device characteristics.
 */
export function ResponsiveView({ mobile, desktop }: ResponsiveViewProps) {
  const mode = useDeviceMode();
  return <>{mode === "mobile" ? mobile : desktop}</>;
}
