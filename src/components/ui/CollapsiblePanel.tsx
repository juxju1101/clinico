"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Panel } from "./Panel";

export interface CollapsiblePanelProps {
  id?: string;
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  badge?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  defaultOpen?: boolean;
  compact?: boolean;
  className?: string;
  contentClassName?: string;
  children: ReactNode;
}

export function CollapsiblePanel({
  id,
  title,
  subtitle,
  icon,
  badge,
  open,
  onOpenChange,
  defaultOpen = false,
  compact = false,
  className,
  contentClassName,
  children,
}: CollapsiblePanelProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const isControlled = open !== undefined;
  const isOpen = isControlled ? open : uncontrolledOpen;
  const contentId = useId();

  const handleToggle = () => {
    const next = !isOpen;
    if (!isControlled) {
      setUncontrolledOpen(next);
    }
    onOpenChange?.(next);
  };

  return (
    <div id={id} className="scroll-mt-6">
      <Panel className={cn("overflow-hidden", className)}>
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={contentId}
          onClick={handleToggle}
          className={cn(
            "flex w-full items-center justify-between gap-3 text-left transition-colors hover:bg-surface-elevated/60 focus-visible:outline-none",
            compact ? "px-4 py-3.5" : "px-6 py-4"
          )}
        >
        <div className="flex min-w-0 items-center gap-2.5">
          {icon && <span className="shrink-0">{icon}</span>}
          <div className="min-w-0">
            <h2
              className={cn(
                "truncate font-semibold text-foreground",
                compact ? "text-xs" : "text-base"
              )}
            >
              {title}
            </h2>
            {subtitle && (
              <p
                className={cn(
                  "truncate text-muted",
                  compact ? "text-[11px]" : "text-xs"
                )}
              >
                {subtitle}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          {badge}
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "h-4 w-4 text-muted transition-transform duration-200",
              isOpen && "rotate-180 text-foreground"
            )}
          />
        </div>
      </button>

      {isOpen && (
        <div
          id={contentId}
          className={cn(
            "border-t border-border",
            compact ? "px-4 py-3.5" : "p-6",
            contentClassName
          )}
        >
          {children}
        </div>
      )}
      </Panel>
    </div>
  );
}
