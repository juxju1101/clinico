"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, User } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { ClinicoLogo } from "@/components/ui/ClinicoLogo";
import { cn } from "@/lib/utils";

export interface DesktopFrameProps {
  children: ReactNode;
  label?: string;
  lockedViewport?: boolean;
  className?: string;
}

export function DesktopFrame({
  children,
  label = "Desktop workspace",
  lockedViewport = false,
  className,
}: DesktopFrameProps) {
  return (
    <div
      aria-label={label}
      className={cn(
        "flex w-full flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]",
        lockedViewport ? "h-dvh max-h-dvh overflow-hidden" : "min-h-dvh",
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
  subtitle = "Clinical Simulation",
  backLabel = "Back",
  backHref,
  onBack,
  center,
  right,
  showProfileButton = true,
  showThemeToggle = true,
  className,
}: DesktopHeaderProps) {
  const { user } = useAuth();
  return (
    <header
      className={cn(
        "sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-backdrop)] backdrop-blur-md",
        className
      )}
    >
      <div className="flex h-16 w-full items-center justify-between gap-3 px-4 sm:px-6 lg:px-8 xl:px-12">
        <div className="flex min-w-0 items-center gap-3 xl:gap-4">
          {backHref ? (
            <Link
              href={backHref}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-input)] bg-transparent px-3 text-[13px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-bracket)] hover:text-[var(--text-primary)] xl:px-3.5"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {backLabel}
            </Link>
          ) : onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-input)] bg-transparent px-3 text-[13px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-bracket)] hover:text-[var(--text-primary)] xl:px-3.5"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {backLabel}
            </button>
          ) : null}

          <Link href="/" className="flex shrink-0 items-center gap-2.5">
            <ClinicoLogo variant="full" className="h-6 w-auto" />
            {subtitle && (
              <span className="hidden text-[13px] text-[var(--text-muted)] xl:inline">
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
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--border-input)] bg-transparent px-3 text-[13px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-bracket)] hover:text-[var(--text-primary)] xl:px-3.5"
            >
              <User className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              <span className="max-w-[120px] truncate">
                {user ? `@${user.username}` : "Profile"}
              </span>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
