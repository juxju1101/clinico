"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface CollapsiblePanelProps {
  title: string;
  eyebrow?: string;
  badge?: ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
  className?: string;
}

export function CollapsiblePanel({
  title,
  eyebrow,
  badge,
  defaultOpen = false,
  open: controlledOpen,
  onOpenChange,
  children,
  className,
}: CollapsiblePanelProps) {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const isOpen = controlledOpen ?? internalOpen;

  function toggle() {
    const next = !isOpen;
    if (controlledOpen === undefined) {
      setInternalOpen(next);
    }
    onOpenChange?.(next);
  }

  return (
    <section
      className={cn(
        "rounded-none border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)]",
        className
      )}
    >
      <button
        type="button"
        onClick={toggle}
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition-colors hover:bg-[var(--bg-surface-hover)]"
      >
        <div className="min-w-0">
          {eyebrow && (
            <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
              {eyebrow}
            </div>
          )}
          <div className="mt-0.5 flex items-center gap-2">
            <span
              className={cn(
                "h-[5px] w-[5px] shrink-0 rounded-full transition-colors",
                isOpen
                  ? "bg-[var(--accent-primary)]"
                  : "bg-[var(--dot-subtle)]"
              )}
            />
            <span className="truncate text-sm font-normal text-[var(--text-primary)]">
              {title}
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          {badge}
          <span
            className={cn(
              "inline-flex h-7 w-7 items-center justify-center rounded-full border transition-colors",
              isOpen
                ? "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]"
                : "border-[var(--border-input)] bg-transparent text-[var(--text-secondary)]"
            )}
          >
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 transition-transform duration-200",
                isOpen && "rotate-180"
              )}
            />
          </span>
        </div>
      </button>

      {isOpen && (
        <div className="border-t border-[var(--border-hairline)] px-5 py-4">
          {children}
        </div>
      )}
    </section>
  );
}
