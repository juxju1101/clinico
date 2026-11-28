"use client";

import Image from "next/image";
import { cn } from "@/lib/utils";

export interface ClinicoLogoProps {
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function ClinicoLogo({ size = "md", className }: ClinicoLogoProps) {
  const heightClass =
    size === "sm"
      ? "h-5 w-auto"
      : size === "lg"
        ? "h-14 w-auto sm:h-16"
        : "h-7 w-auto";
  const width = size === "lg" ? 240 : 108;
  const height = size === "lg" ? 80 : 36;

  return (
    <span className={cn("inline-flex shrink-0 items-center", className)}>
      <Image
        src="/clinico-logo-light.png"
        alt="Clinico"
        width={width}
        height={height}
        priority
        className={cn(heightClass, "block dark:hidden")}
      />
      <Image
        src="/clinico-logo.png"
        alt="Clinico"
        width={width}
        height={height}
        priority
        className={cn(heightClass, "hidden dark:block")}
      />
    </span>
  );
}
