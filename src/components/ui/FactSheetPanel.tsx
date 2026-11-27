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
        "flex flex-col gap-2 rounded-xl border border-slate-800 bg-slate-900/60 p-4",
        className
      )}
    >
      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <h3 className="text-sm font-semibold text-slate-100">
          Clinical Fact Sheet
        </h3>
        <span className="font-mono text-xs text-slate-400">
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
                "flex items-start gap-2.5 rounded-lg border p-2.5 text-xs",
                isRevealed
                  ? "border-emerald-800/60 bg-emerald-950/25 text-slate-200"
                  : "border-slate-800/80 bg-slate-950/40 text-slate-400"
              )}
            >
              {isRevealed ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" />
              )}
              <div className="flex flex-col gap-0.5">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-slate-200">
                    {fact.label}
                  </span>
                  {fact.isCritical && (
                    <span className="rounded bg-rose-950/80 px-1.5 py-0.5 text-[10px] font-medium text-rose-300">
                      Critical
                    </span>
                  )}
                </div>
                {(isRevealed || showUnrevealedDetails) && (
                  <p className="text-slate-400">{fact.detail}</p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
