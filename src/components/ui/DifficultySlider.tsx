"use client";

import { cn } from "@/lib/utils";
import { DIFFICULTY_TIERS } from "@/lib/clinical-presets";

export interface DifficultySliderProps {
  value: number | null;
  onChange: (value: number) => void;
  onSelectAuto?: () => void;
  min?: number;
  max?: number;
  label?: string;
  helperText?: string;
  showPresets?: boolean;
  className?: string;
}

export function DifficultySlider({
  value,
  onChange,
  onSelectAuto,
  min = 1,
  max = 10,
  label = "Difficulty",
  helperText,
  showPresets = false,
  className,
}: DifficultySliderProps) {
  const isAuto = value === null;
  const numericValue = value ?? 5;
  const pct = Math.max(
    0,
    Math.min(100, ((numericValue - min) / (max - min)) * 100)
  );

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
          {label}
        </span>
        <div className="flex items-baseline gap-1">
          <span className="text-2xl font-medium leading-[1.05] tracking-[-0.035em] tabular-nums text-[var(--text-primary)]">
            {isAuto ? "Auto" : `Lv.${numericValue}`}
          </span>
          {!isAuto && (
            <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
              /{max}
            </span>
          )}
        </div>
      </div>

      {showPresets && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-[var(--border-hairline)] pb-2.5">
          {onSelectAuto && (
            <button
              type="button"
              onClick={onSelectAuto}
              className={cn(
                "inline-flex items-center gap-1.5 text-xs transition-colors",
                isAuto
                  ? "font-medium text-[var(--text-primary)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
              )}
            >
              <span
                className={cn(
                  "h-[5px] w-[5px] rounded-full",
                  isAuto
                    ? "bg-[var(--accent-primary)]"
                    : "bg-[var(--dot-subtle)]"
                )}
              />
              <span>Auto</span>
            </button>
          )}
          {DIFFICULTY_TIERS.map((tier) => {
            const isActive =
              !isAuto &&
              ((tier.id === "easy" && numericValue <= 3) ||
                (tier.id === "medium" &&
                  numericValue >= 4 &&
                  numericValue <= 7) ||
                (tier.id === "hard" && numericValue >= 8));
            return (
              <button
                key={tier.id}
                type="button"
                onClick={() => onChange(tier.level)}
                className={cn(
                  "inline-flex items-center gap-1.5 text-xs transition-colors",
                  isActive
                    ? "font-medium text-[var(--text-primary)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
                )}
              >
                <span
                  className={cn(
                    "h-[5px] w-[5px] rounded-full",
                    isActive
                      ? "bg-[var(--accent-primary)]"
                      : "bg-[var(--dot-subtle)]"
                  )}
                />
                <span>{tier.label}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="relative flex h-5 items-center">
        <div className="h-[2px] w-full bg-[var(--border-input)]">
          <div
            className={cn(
              "h-full transition-colors",
              isAuto ? "bg-[var(--text-muted)]" : "bg-[var(--accent-secondary)]"
            )}
            style={{ width: `${pct}%` }}
          />
        </div>
        <input
          type="range"
          min={min}
          max={max}
          step={1}
          value={numericValue}
          onChange={(e) => onChange(Number(e.target.value))}
          aria-label={label}
          className="absolute inset-0 h-full w-full cursor-pointer appearance-none bg-transparent accent-[var(--accent-secondary)] [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-[var(--accent-secondary)] [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[var(--accent-secondary)]"
        />
      </div>

      <div className="flex justify-between font-mono text-xs tabular-nums text-[var(--text-muted)]">
        <span>{min} · Cooperative</span>
        <span>Guarded</span>
        <span>{max} · Challenging</span>
      </div>

      {helperText && (
        <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
          {helperText}
        </p>
      )}
    </div>
  );
}
