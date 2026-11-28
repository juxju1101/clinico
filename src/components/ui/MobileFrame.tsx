"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, User } from "lucide-react";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { cn } from "@/lib/utils";

export interface MobileFrameProps {
  children: ReactNode;
  label?: string;
  className?: string;
}

export function MobileFrame({
  children,
  label = "Application screen",
  className,
}: MobileFrameProps) {
  return (
    <div className="flex min-h-dvh w-full items-center justify-center bg-[#0B0E11] sm:p-6">
      <main
        aria-label={label}
        className={cn(
          "flex min-h-dvh w-full flex-col overflow-hidden border-white/[0.08] bg-[#0B0E11] sm:h-[780px] sm:min-h-0 sm:max-w-[390px] sm:rounded-none sm:border",
          className
        )}
      >
        {children}
      </main>
    </div>
  );
}

export interface MobileFrameHeaderProps {
  brand?: string;
  backLabel?: string;
  backHref?: string;
  onBack?: () => void;
  center?: ReactNode;
  right?: ReactNode;
  showProfileButton?: boolean;
  showThemeToggle?: boolean;
  className?: string;
}

export function MobileFrameHeader({
  brand = "AVELIOS",
  backLabel = "Back",
  backHref,
  onBack,
  center,
  right,
  showProfileButton = true,
  showThemeToggle = false,
  className,
}: MobileFrameHeaderProps) {
  return (
    <header
      className={cn(
        "flex h-16 shrink-0 items-center justify-between gap-2 border-b border-white/[0.06] bg-[#0B0E11]/90 px-4 backdrop-blur-md",
        className
      )}
    >
      <div className="flex items-center">
        {backHref ? (
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#9BA3AE] transition-colors hover:text-[#F3F5F7]"
          >
            <ArrowLeft className="h-4 w-4" />
            {backLabel}
          </Link>
        ) : onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#9BA3AE] transition-colors hover:text-[#F3F5F7]"
          >
            <ArrowLeft className="h-4 w-4" />
            {backLabel}
          </button>
        ) : (
          <Link href="/" className="flex items-center gap-2">
            <span className="h-[5px] w-[5px] rounded-full bg-[#C2F038]" />
            <span className="text-[12px] font-semibold uppercase tracking-[0.16em] text-[#F3F5F7]">
              {brand}
            </span>
          </Link>
        )}
      </div>

      {center && <div className="flex items-center">{center}</div>}

      <div className="flex items-center gap-1.5">
        {right}
        {showThemeToggle && <ThemeToggle />}
        {showProfileButton && (
          <Link
            href="/profile"
            aria-label="Open your profile"
            title="Profile"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.14] bg-transparent text-[#9BA3AE] transition-colors hover:border-white/[0.28] hover:text-[#F3F5F7]"
          >
            <User className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>
    </header>
  );
}

export interface MobileFrameFooterProps {
  children: ReactNode;
  className?: string;
}

export function MobileFrameFooter({
  children,
  className,
}: MobileFrameFooterProps) {
  return (
    <footer
      className={cn(
        "border-t border-white/[0.08] bg-[#0B0E11] px-4 pb-5 pt-3",
        className
      )}
    >
      {children}
    </footer>
  );
}
