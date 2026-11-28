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
    container: "h-11 w-11 rounded-xl",
    text: "text-sm",
    icon: "h-5 w-5",
    px: 44,
  },
  lg: {
    container: "h-16 w-16 rounded-2xl",
    text: "text-lg",
    icon: "h-7 w-7",
    px: 64,
  },
  xl: {
    container: "h-20 w-20 rounded-2xl",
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
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden border border-primary/40 bg-primary/10 font-mono font-semibold text-foreground dark:text-primary",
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
        <User className={cn("text-primary", config.icon)} />
      )}
    </span>
  );
}
