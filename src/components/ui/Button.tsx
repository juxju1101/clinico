"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost";
export type ButtonSize = "sm" | "md" | "lg" | "icon";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[#C2F038] text-[#0B0E11] border border-transparent hover:bg-[#D1F75E]",
  secondary:
    "bg-transparent text-[#F3F5F7] border border-white/[0.14] hover:border-white/[0.3] hover:bg-[#11151A]",
  outline:
    "bg-transparent text-[#F3F5F7] border border-white/[0.14] hover:border-white/[0.3] hover:bg-[#11151A]",
  ghost:
    "bg-transparent text-[#9BA3AE] border border-transparent hover:text-[#F3F5F7] hover:bg-[#11151A]",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-8 px-3.5 text-xs rounded-full",
  md: "h-10 px-5 text-[13px] rounded-full",
  lg: "h-11 px-6 text-sm rounded-full",
  icon: "h-10 w-10 rounded-full",
};

export function buttonVariants({
  variant = "primary",
  size = "md",
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
}) {
  return cn(
    "inline-flex items-center justify-center gap-2 font-medium transition-colors disabled:pointer-events-none disabled:opacity-40",
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    className
  );
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  type = "button",
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonVariants({ variant, size, className })}
      {...props}
    >
      {children}
    </button>
  );
}
