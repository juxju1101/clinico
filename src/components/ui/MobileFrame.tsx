"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Flame, User } from "lucide-react";
import { useProfileStats } from "@/hooks/useProfileStats";
import { useUserProfile } from "@/hooks/useUserProfile";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { ClinicoLogo } from "./ClinicoLogo";
import { ProfileAvatar } from "./ProfileAvatar";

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
  onBrandClick?: () => void;
  showBrand?: boolean;
  center?: ReactNode;
  right?: ReactNode;
  showProfileButton?: boolean;
  showThemeToggle?: boolean;
  className?: string;
}

export function MobileFrameHeader({
  brand = "Clinico",
  backLabel = "Back",
  backHref,
  onBack,
  onBrandClick,
  showBrand = true,
  center,
  right,
  showProfileButton = true,
  showThemeToggle = true,
  className,
}: MobileFrameHeaderProps) {
  const { profile } = useUserProfile();
  const { currentStreakDays } = useProfileStats();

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
        ) : showBrand ? (
          brand === "Clinico" || brand === "Avelios" ? (
            <Link
              href="/"
              onClick={onBrandClick}
              aria-label="Clinico home"
              className="inline-flex items-center"
            >
              <ClinicoLogo size="sm" />
            </Link>
          ) : (
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-primary" />
              <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-foreground">
                {brand}
              </span>
            </div>
          )
        ) : null}
      </div>

      {center && <div className="flex items-center">{center}</div>}

      <div className="flex items-center gap-1.5">
        {right}
        {showProfileButton && (
          <>
            {!center && (
              <Link
                href="/profile"
                title={`${currentStreakDays}-day learning streak`}
                aria-label={`${currentStreakDays} day learning streak`}
                className="inline-flex h-7 items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2 font-mono text-[11px] font-medium text-foreground dark:text-primary"
              >
                <Flame className="h-3 w-3 text-primary" />
                <span>{currentStreakDays}d</span>
              </Link>
            )}
            <Link
              href="/profile"
              aria-label={
                profile
                  ? `Open profile for ${profile.name} (Semester ${profile.semester})`
                  : "Create your profile"
              }
              title={
                profile
                  ? `${profile.name} · Semester ${profile.semester}`
                  : "Create Profile"
              }
              className="relative inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface text-foreground transition-colors hover:border-primary hover:text-primary"
            >
              {profile ? (
                <ProfileAvatar
                  avatarDataUrl={profile.avatarDataUrl}
                  name={profile.name}
                  size="sm"
                  className="h-full w-full border-0"
                />
              ) : (
                <>
                  <User className="h-3.5 w-3.5 text-primary" />
                  <span
                    aria-hidden="true"
                    className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-primary"
                  />
                </>
              )}
            </Link>
          </>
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
