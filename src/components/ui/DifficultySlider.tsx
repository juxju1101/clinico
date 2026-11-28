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
        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
          {label}
        </span>
        <div className="flex items-baseline gap-1">
          <span className="text-2xl font-light leading-none tracking-[-0.02em] tabular-nums text-[#F3F5F7]">
            {isAuto ? "Auto" : `Lv.${numericValue}`}
          </span>
          {!isAuto && (
            <span className="font-mono text-[11px] tabular-nums text-[#646D78]">
              /{max}
            </span>
          )}
        </div>
      </div>

      {showPresets && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-white/[0.08] pb-2.5">
          {onSelectAuto && (
            <button
              type="button"
              onClick={onSelectAuto}
              className={cn(
                "inline-flex items-center gap-1.5 text-xs transition-colors",
                isAuto
                  ? "font-medium text-[#F3F5F7]"
                  : "text-[#646D78] hover:text-[#9BA3AE]"
              )}
            >
              <span
                className={cn(
                  "h-[4px] w-[4px] rounded-full",
                  isAuto ? "bg-[#C2F038]" : "bg-white/[0.16]"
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
                    ? "font-medium text-[#F3F5F7]"
                    : "text-[#646D78] hover:text-[#9BA3AE]"
                )}
              >
                <span
                  className={cn(
                    "h-[4px] w-[4px] rounded-full",
                    isActive ? "bg-[#C2F038]" : "bg-white/[0.16]"
                  )}
                />
                <span>{tier.label}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="relative flex h-5 items-center">
        <div className="h-[2px] w-full bg-white/[0.12]">
          <div
            className={cn(
              "h-full transition-colors",
              isAuto ? "bg-white/25" : "bg-[#C2F038]"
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
          className="absolute inset-0 h-full w-full cursor-pointer appearance-none bg-transparent accent-[#C2F038] [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-[#C2F038] [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[#C2F038]"
        />
      </div>

      <div className="flex justify-between font-mono text-[10px] tabular-nums text-[#646D78]">
        <span>{min} · Cooperative</span>
        <span>Guarded</span>
        <span>{max} · Challenging</span>
      </div>

      {helperText && (
        <p className="text-xs leading-relaxed text-[#646D78]">{helperText}</p>
      )}
    </div>
  );
}
