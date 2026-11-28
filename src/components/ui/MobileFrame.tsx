"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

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
    <div className="flex min-h-dvh w-full items-center justify-center bg-background sm:p-6">
      <main
        aria-label={label}
        className={cn(
          "flex min-h-dvh w-full flex-col overflow-hidden border-border-strong bg-background sm:h-[780px] sm:min-h-0 sm:max-w-[390px] sm:rounded-[28px] sm:border-2 sm:shadow-panel",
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
  brand = "Avelios",
  backLabel = "Back",
  backHref,
  onBack,
  center,
  right,
  showProfileButton = true,
  showThemeToggle = true,
  className,
}: MobileFrameHeaderProps) {
  return (
    <header
      className={cn(
        "flex items-center justify-between gap-2 border-b border-border bg-background px-4 pb-3 pt-4",
        className
      )}
    >
      <div className="flex items-center">
        {backHref ? (
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            {backLabel}
          </Link>
        ) : onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            {backLabel}
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-primary" />
            <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-foreground">
              {brand}
            </span>
          </div>
        )}
      </div>

      {center && <div className="flex items-center">{center}</div>}

      <div className="flex items-center gap-1.5">
        {right}
        {showProfileButton && (
          <Link
            href="/profile"
            aria-label="Open your profile"
            title="Profile"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface text-foreground transition-colors hover:border-primary hover:text-primary"
          >
            <User className="h-3.5 w-3.5 text-primary" />
          </Link>
        )}
        {showThemeToggle && <ThemeToggle />}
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
        "border-t border-border bg-background px-4 pb-5 pt-3",
        className
      )}
    >
      {children}
    </footer>
  );
}
