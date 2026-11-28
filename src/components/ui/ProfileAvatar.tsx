"use client";

import Image from "next/image";
import { User } from "lucide-react";
import { getInitials } from "@/lib/user-profile";
import { cn } from "@/lib/utils";

export type ProfileAvatarSize = "xs" | "sm" | "md" | "lg" | "xl";

export interface ProfileAvatarProps {
  avatarDataUrl?: string | null;
  name?: string;
  size?: ProfileAvatarSize;
  className?: string;
}

const SIZE_CLASSES: Record<
  ProfileAvatarSize,
  { container: string; text: string; icon: string; px: number }
> = {
  xs: {
    container: "h-5 w-5 rounded-full",
    text: "text-[9px]",
    icon: "h-3 w-3",
    px: 20,
  },
  sm: {
    container: "h-8 w-8 rounded-full",
    text: "text-[11px]",
    icon: "h-3.5 w-3.5",
    px: 32,
  },
  md: {
    container: "h-11 w-11 rounded-[2px]",
    text: "text-sm",
    icon: "h-5 w-5",
    px: 44,
  },
  lg: {
    container: "h-14 w-14 rounded-[2px]",
    text: "text-base",
    icon: "h-6 w-6",
    px: 56,
  },
  xl: {
    container: "h-20 w-20 rounded-[2px]",
    text: "text-xl",
    icon: "h-8 w-8",
    px: 80,
  },
};

export function ProfileAvatar({
  avatarDataUrl,
  name,
  size = "md",
  className,
}: ProfileAvatarProps) {
  const config = SIZE_CLASSES[size];
  const trimmedName = name?.trim() ?? "";

  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] font-mono font-semibold tabular-nums text-[var(--accent-primary)]",
        config.container,
        className
      )}
    >
      {avatarDataUrl ? (
        <Image
          src={avatarDataUrl}
          alt={trimmedName ? `${trimmedName} profile photo` : "Profile photo"}
          width={config.px}
          height={config.px}
          unoptimized
          className="h-full w-full object-cover"
        />
      ) : trimmedName ? (
        <span className={config.text}>{getInitials(trimmedName)}</span>
      ) : (
        <User className={cn("text-[var(--accent-primary)]", config.icon)} />
      )}
    </span>
  );
}
