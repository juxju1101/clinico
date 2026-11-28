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
        "flex min-h-dvh w-full flex-col bg-background text-foreground",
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
  onBrandClick?: () => void;
  showBrand?: boolean;
  center?: ReactNode;
  right?: ReactNode;
  showProfileButton?: boolean;
  showThemeToggle?: boolean;
  className?: string;
}

export function DesktopHeader({
  brand = "Clinico",
  subtitle,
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
}: DesktopHeaderProps) {
  const { profile } = useUserProfile();
  const { currentStreakDays } = useProfileStats();

  return (
    <header
      className={cn(
        "border-b border-border bg-background/95 backdrop-blur-sm",
        className
      )}
    >
      <div className="flex h-16 w-full items-center justify-between gap-4 px-6 sm:px-8 lg:px-12">
        <div className="flex items-center gap-4">
          {backHref ? (
            <Link
              href={backHref}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:border-primary hover:text-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {backLabel}
            </Link>
          ) : onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:border-primary hover:text-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {backLabel}
            </button>
          ) : null}

          {showBrand && (
            <div className="flex items-center gap-2.5">
              {brand === "Clinico" || brand === "Avelios" ? (
                <Link
                  href="/"
                  onClick={onBrandClick}
                  aria-label="Clinico home"
                  className="inline-flex items-center"
                >
                  <ClinicoLogo size="md" />
                </Link>
              ) : (
                <>
                  <span className="h-2.5 w-2.5 rounded-full bg-primary" />
                  <span className="font-mono text-xs font-semibold uppercase tracking-widest text-foreground">
                    {brand}
                  </span>
                </>
              )}
              {subtitle && (
                <span className="hidden text-xs text-muted sm:inline">
                  / {subtitle}
                </span>
              )}
            </div>
          )}
        </div>

        {center && <div className="flex items-center">{center}</div>}

        <div className="flex items-center gap-2.5">
          {right}
          {showProfileButton && (
            <>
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
                    : "Create your profile"
                }
                className="inline-flex h-8 items-center gap-2 rounded-full border border-border bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:border-primary hover:text-primary"
              >
                {profile ? (
                  <>
                    <ProfileAvatar
                      avatarDataUrl={profile.avatarDataUrl}
                      name={profile.name}
                      size="xs"
                      className="border-primary/50"
                    />
                    <span className="max-w-[140px] truncate">{profile.name}</span>
                    <span className="hidden font-mono text-[10px] text-secondary md:inline">
                      Sem. {profile.semester}
                    </span>
                  </>
                ) : (
                  <>
                    <User className="h-3.5 w-3.5 text-primary" />
                    <span>Create Profile</span>
                  </>
                )}
              </Link>

              <Link
                href="/profile"
                title={`${currentStreakDays}-day learning streak`}
                aria-label={`${currentStreakDays} day learning streak`}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-2.5 font-mono text-xs font-medium text-foreground transition-colors hover:border-primary dark:text-primary"
              >
                <Flame className="h-3.5 w-3.5 text-primary" />
                <span>{currentStreakDays}d</span>
              </Link>
            </>
          )}
          {showThemeToggle && <ThemeToggle />}
        </div>
      </div>
    </header>
  );
}
