"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export interface GenerationProgressStripProps {
  /** Current 1-based step index (e.g. 2). */
  step: number;
  /** Total number of steps (e.g. 4). */
  totalSteps: number;
  /** Current stage label (e.g. "Synthesizing clinical vignette"). */
  label: string;
  /** Elapsed milliseconds reported by the generator, used as baseline for live ticking. */
  elapsedMs?: number;
  /** Whether generation is currently active (enables live timer ticking and indicator pulse). */
  isGenerating?: boolean;
  /** Optional error message to display in-strip. */
  error?: string | null;
  className?: string;
}

export function GenerationProgressStrip({
  step,
  totalSteps,
  label,
  elapsedMs = 0,
  isGenerating = true,
  error = null,
  className,
}: GenerationProgressStripProps) {
  const safeTotal = Math.max(1, Math.round(totalSteps));
  const clampedStep = Math.max(0, Math.min(safeTotal, Math.round(step)));
  const isComplete = !isGenerating && !error && clampedStep >= safeTotal;

  const [liveMs, setLiveMs] = useState<number>(elapsedMs);

  useEffect(() => {
    if (!isGenerating) return;
    const anchor = performance.now() - elapsedMs;
    const id = window.setInterval(() => {
      setLiveMs(Math.max(0, Math.round(performance.now() - anchor)));
    }, 100);
    return () => window.clearInterval(id);
  }, [isGenerating, elapsedMs]);

  const effectiveMs = isGenerating ? Math.max(elapsedMs, liveMs) : elapsedMs;
  const displaySeconds = (Math.max(0, effectiveMs) / 1000).toFixed(1);
  const stepCounter = `${String(clampedStep).padStart(2, "0")}/${String(safeTotal).padStart(2, "0")}`;

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex flex-col gap-2 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-3 py-2.5",
        className
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className={cn(
              "h-[6px] w-[6px] shrink-0 rounded-full",
              error
                ? "bg-rose-500"
                : isComplete
                  ? "bg-[var(--accent-secondary)]"
                  : "animate-pulse bg-[var(--accent-primary)]"
            )}
          />
          <span className="shrink-0 font-mono text-[11px] font-medium tracking-wider text-[var(--accent-primary)] tabular-nums">
            {stepCounter}
          </span>
          <span className="truncate text-xs text-[var(--text-primary)]">
            {error ? error : label}
          </span>
        </div>

        <span className="shrink-0 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
          {displaySeconds}s
        </span>
      </div>

      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={safeTotal}
        aria-valuenow={clampedStep}
        className="grid gap-1"
        style={{ gridTemplateColumns: `repeat(${safeTotal}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: safeTotal }, (_, idx) => {
          const segmentNumber = idx + 1;
          const isDone = segmentNumber < clampedStep || isComplete;
          const isActive = !isComplete && segmentNumber === clampedStep && isGenerating;

          return (
            <div
              key={segmentNumber}
              className={cn(
                "h-[2px] w-full rounded-none transition-colors duration-300",
                error && isActive
                  ? "bg-rose-500"
                  : isDone
                    ? "bg-[var(--accent-secondary)]"
                    : isActive
                      ? "bg-[var(--accent-primary)]"
                      : "bg-[var(--border-hairline)]"
              )}
            />
          );
        })}
      </div>
    </div>
  );
}
