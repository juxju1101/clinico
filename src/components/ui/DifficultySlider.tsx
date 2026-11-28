"use client";

import { cn } from "@/lib/utils";
import { DIFFICULTY_TIERS } from "@/lib/clinical-presets";

export interface DifficultySliderProps {
  value: number;
  onChange: (value: number) => void;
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
  min = 1,
  max = 10,
  label = "Patient Difficulty",
  helperText,
  showPresets = false,
  className,
}: DifficultySliderProps) {
  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {showPresets && (
        <div className="grid grid-cols-3 gap-2">
          {DIFFICULTY_TIERS.map((tier) => {
            const isActive =
              (tier.id === "easy" && value <= 3) ||
              (tier.id === "medium" && value >= 4 && value <= 7) ||
              (tier.id === "hard" && value >= 8);
            return (
              <button
                key={tier.id}
                type="button"
                onClick={() => onChange(tier.level)}
                className={cn(
                  "rounded-xl border px-2.5 py-2.5 text-center transition-colors",
                  isActive
                    ? "border-primary bg-surface-elevated text-foreground shadow-subtle"
                    : "border-border bg-surface text-muted hover:border-border-strong hover:text-foreground"
                )}
              >
                <div className="text-xs font-medium">{tier.label}</div>
                <div className="mt-0.5 font-mono text-[11px] text-secondary">
                  Lv. {tier.level}
                </div>
              </button>
            );
          })}
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 shadow-subtle">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-foreground">{label}</span>
          <span className="rounded-md border border-primary/40 bg-primary/10 px-2 py-0.5 font-mono text-xs font-medium text-foreground dark:text-primary">
            {value} / {max}
          </span>
        </div>
        <input
          type="range"
          min={min}
          max={max}
          step={1}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          aria-label={label}
          className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-surface-muted accent-primary"
        />
        <div className="flex justify-between font-mono text-[10px] text-muted">
          <span>Cooperative ({min})</span>
          <span>Guarded</span>
          <span>Challenging ({max})</span>
        </div>
        {helperText && (
          <p className="border-t border-border pt-3 text-xs leading-relaxed text-muted">
            {helperText}
          </p>
        )}
      </div>
    </div>
  );
}
