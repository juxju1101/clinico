"use client";

import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SlideOverDrawerProps {
  open: boolean;
  onClose: () => void;
  eyebrow?: string;
  title: string;
  icon?: ReactNode;
  badge?: ReactNode;
  width?: "md" | "lg";
  children: ReactNode;
}

export function SlideOverDrawer({
  open,
  onClose,
  eyebrow,
  title,
  icon,
  badge,
  width = "md",
  children,
}: SlideOverDrawerProps) {
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-hidden={!open}
      aria-label={title}
      onClick={onClose}
      className={cn(
        "fixed inset-0 z-50 flex justify-end bg-[var(--bg-backdrop)] backdrop-blur-sm transition-[opacity,visibility] duration-200",
        open
          ? "visible opacity-100"
          : "pointer-events-none invisible opacity-0"
      )}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "flex h-dvh w-full flex-col rounded-none border-l border-[var(--border-hairline)] bg-[var(--bg-canvas)] transition-transform duration-200 ease-out",
          width === "lg" ? "max-w-3xl" : "max-w-lg",
          open ? "translate-x-0" : "translate-x-full"
        )}
      >
        <header className="flex items-start justify-between gap-4 border-b border-[var(--border-hairline)] px-5 py-4 sm:px-6 sm:py-5">
          <div className="flex min-w-0 items-center gap-3.5">
            {icon && (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] text-[var(--accent-primary)]">
                {icon}
              </div>
            )}
            <div className="min-w-0">
              {eyebrow && (
                <span className="block font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  {eyebrow}
                </span>
              )}
              <div className="mt-0.5 flex flex-wrap items-center gap-2.5">
                <h2 className="truncate text-lg font-semibold tracking-[-0.03em] text-[var(--text-primary)] sm:text-xl">
                  {title}
                </h2>
                {badge}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border-input)] bg-transparent text-[var(--text-secondary)] transition-colors hover:border-[var(--border-bracket)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6">{children}</div>
      </aside>
    </div>
  );
}
