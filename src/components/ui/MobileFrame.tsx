"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, LogIn, User } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { ClinicoLogo } from "@/components/ui/ClinicoLogo";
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
    <div className="flex min-h-dvh w-full items-center justify-center bg-[var(--bg-canvas)] sm:p-6">
      <main
        aria-label={label}
        className={cn(
          "flex min-h-dvh w-full flex-col overflow-hidden border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] sm:h-[780px] sm:min-h-0 sm:max-w-[390px] sm:rounded-none sm:border",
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
  backLabel = "Back",
  backHref,
  onBack,
  center,
  right,
  showProfileButton = true,
  showThemeToggle = true,
  className,
}: MobileFrameHeaderProps) {
  const { user, openAuthModal } = useAuth();
  return (
    <header
      className={cn(
        "flex min-h-16 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-backdrop)] px-4 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-md",
        className
      )}
    >
      <div className="flex shrink-0 items-center">
        {backHref ? (
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-4 w-4" />
            {backLabel}
          </Link>
        ) : onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-4 w-4" />
            {backLabel}
          </button>
        ) : (
          <Link href="/" className="flex items-center">
            <ClinicoLogo variant="full" className="h-5 w-auto" />
          </Link>
        )}
      </div>

      {center && (
        <div className="flex min-w-0 flex-1 items-center justify-center">
          {center}
        </div>
      )}

      <div className="flex shrink-0 items-center gap-1.5">
        {right}
        {showThemeToggle && <ThemeToggle />}
        {showProfileButton &&
          (user ? (
            <Link
              href="/profile"
              aria-label="Open your profile"
              title={`@${user.username}`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-input)] bg-transparent text-[var(--text-secondary)] transition-colors hover:border-[var(--border-bracket)] hover:text-[var(--text-primary)]"
            >
              <User className="h-3.5 w-3.5" />
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => openAuthModal("login")}
              aria-label="Log in to your account"
              title="Log In / Sign Up"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-input)] bg-transparent text-[var(--text-secondary)] transition-colors hover:border-[var(--border-bracket)] hover:text-[var(--text-primary)]"
            >
              <LogIn className="h-3.5 w-3.5" />
            </button>
          ))}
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
        "border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 pb-5 pt-3",
        className
      )}
    >
      {children}
    </footer>
  );
}
