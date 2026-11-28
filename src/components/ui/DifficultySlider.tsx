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
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));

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
                  "rounded-[2px] border px-2.5 py-2 text-left transition-colors",
                  isActive
                    ? "border-[#C2F038]/60 bg-[#0B0E11] text-[#F3F5F7]"
                    : "border-white/[0.08] bg-[#0B0E11] text-[#646D78] hover:border-white/[0.18] hover:text-[#9BA3AE]"
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium">{tier.label}</span>
                  {isActive && (
                    <span className="h-[5px] w-[5px] rounded-full bg-[#C2F038]" />
                  )}
                </div>
                <div className="mt-1 font-mono text-[11px] tabular-nums text-[#9BA3AE]">
                  Lv.{tier.level}
                </div>
              </button>
            );
          })}
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-[2px] border border-white/[0.08] bg-[#0B0E11] p-3.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-[#9BA3AE]">{label}</span>
          <span className="font-mono text-xs font-medium tabular-nums text-[#F3F5F7]">
            Lv.{value} <span className="text-[#646D78]">/ {max}</span>
          </span>
        </div>

        <div className="relative flex h-4 items-center">
          <div className="h-[2px] w-full bg-white/[0.12]">
            <div
              className="h-full bg-[#C2F038]"
              style={{ width: `${pct}%` }}
            />
          </div>
          <input
            type="range"
            min={min}
            max={max}
            step={1}
            value={value}
            onChange={(e) => onChange(Number(e.target.value))}
            aria-label={label}
            className="absolute inset-0 h-full w-full cursor-pointer appearance-none bg-transparent accent-[#C2F038] [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-[#C2F038] [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[#C2F038]"
          />
        </div>

        <div className="flex justify-between font-mono text-[10px] tabular-nums text-[#646D78]">
          <span>Cooperative ({min})</span>
          <span>Guarded</span>
          <span>Challenging ({max})</span>
        </div>
        {helperText && (
          <p className="border-t border-white/[0.08] pt-2.5 text-xs leading-relaxed text-[#646D78]">
            {helperText}
          </p>
        )}
      </div>
    </div>
  );
}
