"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, User } from "lucide-react";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { cn } from "@/lib/utils";

export interface DesktopFrameProps {
  children: ReactNode;
  label?: string;
  className?: string;
}

export function DesktopFrame({
  children,
  label = "Desktop workspace",
  className,
}: DesktopFrameProps) {
  return (
    <div
      aria-label={label}
      className={cn(
        "flex min-h-dvh w-full flex-col bg-[#0B0E11] text-[#F3F5F7]",
        className
      )}
    >
      {children}
    </div>
  );
}

export interface DesktopHeaderProps {
  brand?: string;
  subtitle?: string;
  backLabel?: string;
  backHref?: string;
  onBack?: () => void;
  center?: ReactNode;
  right?: ReactNode;
  showProfileButton?: boolean;
  showThemeToggle?: boolean;
  className?: string;
}

export function DesktopHeader({
  brand = "AVELIOS",
  subtitle = "Clinical Simulation",
  backLabel = "Back",
  backHref,
  onBack,
  center,
  right,
  showProfileButton = true,
  showThemeToggle = false,
  className,
}: DesktopHeaderProps) {
  return (
    <header
      className={cn(
        "sticky top-0 z-30 border-b border-white/[0.06] bg-[#0B0E11]/90 backdrop-blur-md",
        className
      )}
    >
      <div className="flex h-16 w-full items-center justify-between gap-3 px-4 sm:px-6 lg:px-8 xl:px-12">
        <div className="flex min-w-0 items-center gap-3 xl:gap-4">
          {backHref ? (
            <Link
              href={backHref}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-white/[0.14] bg-transparent px-3 text-[13px] font-medium text-[#9BA3AE] transition-colors hover:border-white/[0.28] hover:text-[#F3F5F7] xl:px-3.5"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {backLabel}
            </Link>
          ) : onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-white/[0.14] bg-transparent px-3 text-[13px] font-medium text-[#9BA3AE] transition-colors hover:border-white/[0.28] hover:text-[#F3F5F7] xl:px-3.5"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {backLabel}
            </button>
          ) : null}

          <Link href="/" className="flex shrink-0 items-center gap-2.5">
            <span className="h-[5px] w-[5px] rounded-full bg-[#C2F038]" />
            <span className="text-[13px] font-semibold uppercase tracking-[0.16em] text-[#F3F5F7]">
              {brand}
            </span>
            {subtitle && (
              <span className="hidden text-[13px] text-[#646D78] xl:inline">
                / {subtitle}
              </span>
            )}
          </Link>
        </div>

        {center && <div className="flex min-w-0 items-center">{center}</div>}

        <div className="flex shrink-0 items-center gap-2 xl:gap-2.5">
          {right}
          {showThemeToggle && <ThemeToggle />}
          {showProfileButton && (
            <Link
              href="/profile"
              aria-label="Open your profile"
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/[0.14] bg-transparent px-3 text-[13px] font-medium text-[#9BA3AE] transition-colors hover:border-white/[0.28] hover:text-[#F3F5F7] xl:px-3.5"
            >
              <User className="h-3.5 w-3.5 text-[#9BA3AE]" />
              <span>Profile</span>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
