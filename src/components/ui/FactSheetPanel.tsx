"use client";

import { CheckCircle2, Circle } from "lucide-react";
import { cn } from "@/lib/utils";
import type { FactItem } from "@/types/patient";

export interface FactSheetPanelProps {
  facts: FactItem[];
  revealedFactIds: string[];
  showUnrevealedDetails?: boolean;
  className?: string;
}

export function FactSheetPanel({
  facts,
  revealedFactIds,
  showUnrevealedDetails = false,
  className,
}: FactSheetPanelProps) {
  const revealedSet = new Set(revealedFactIds);

  return (
    <div
      className={cn(
        "flex flex-col gap-2 rounded-xl border border-border bg-surface p-4 shadow-subtle",
        className
      )}
    >
      <div className="flex items-center justify-between border-b border-border pb-2">
        <h3 className="text-sm font-semibold text-foreground">
          Clinical Fact Sheet
        </h3>
        <span className="font-mono text-xs text-secondary">
          {revealedFactIds.length}/{facts.length} revealed
        </span>
      </div>
      <ul className="flex flex-col gap-2">
        {facts.map((fact) => {
          const isRevealed = revealedSet.has(fact.id);
          return (
            <li
              key={fact.id}
              className={cn(
                "flex items-start gap-2.5 rounded-lg border p-2.5 text-xs transition-colors",
                isRevealed
                  ? "border-primary/45 bg-primary/10 text-foreground"
                  : "border-border bg-surface-muted/60 text-muted"
              )}
            >
              {isRevealed ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              ) : (
                <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted/60" />
              )}
              <div className="flex flex-col gap-0.5">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-foreground">
                    {fact.label}
                  </span>
                  {fact.isCritical && (
                    <span className="rounded border border-rose-500/35 bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-medium text-rose-600 dark:text-rose-300">
                      Critical
                    </span>
                  )}
                </div>
                {(isRevealed || showUnrevealedDetails) && (
                  <p className="text-muted">{fact.detail}</p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
