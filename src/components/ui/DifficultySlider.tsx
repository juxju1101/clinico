"use client";

import { useState, type CSSProperties } from "react";
import { cn } from "@/lib/utils";

export interface DifficultySliderProps {
  value: number | null;
  onChange: (value: number) => void;
  onSelectAuto?: () => void;
  min?: number;
  max?: number;
  label?: string;
  /** @deprecated Descriptions are intentionally omitted in the LiDAR scale UI. */
  helperText?: string;
  /** @deprecated Tier preset buzzwords are intentionally omitted. */
  showPresets?: boolean;
  className?: string;
}

const COLOR_SKY: [number, number, number] = [105, 209, 250]; // #69D1FA
const COLOR_LIME: [number, number, number] = [155, 226, 90]; // #9BE25A
const COLOR_AMBER: [number, number, number] = [229, 181, 79]; // #E5B54F

function lerpChannel(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

function interpolateRgb(
  from: [number, number, number],
  to: [number, number, number],
  t: number
): string {
  const clamped = Math.max(0, Math.min(1, t));
  return `rgb(${lerpChannel(from[0], to[0], clamped)}, ${lerpChannel(from[1], to[1], clamped)}, ${lerpChannel(from[2], to[2], clamped)})`;
}

function getLidarAccentColor(level: number, min: number, max: number): string {
  const span = Math.max(1, max - min);
  const normalized = Math.max(0, Math.min(1, (level - min) / span));
  // 1..5 (0..0.44): sky-blue (#69D1FA) -> lime-sage (#9BE25A)
  // 5..8 (0.44..0.78): lime-sage (#9BE25A) -> warm amber (#E5B54F)
  // 8..10 (0.78..1): warm amber (#E5B54F)
  if (normalized <= 0.45) {
    return interpolateRgb(COLOR_SKY, COLOR_LIME, normalized / 0.45);
  }
  if (normalized <= 0.78) {
    return interpolateRgb(COLOR_LIME, COLOR_AMBER, (normalized - 0.45) / 0.33);
  }
  return "#E5B54F";
}

export function DifficultySlider({
  value,
  onChange,
  onSelectAuto,
  min = 1,
  max = 10,
  label = "Difficulty",
  className,
}: DifficultySliderProps) {
  const [dragValue, setDragValue] = useState<number | null>(null);

  const isAuto = value === null && dragValue === null;
  const numericValue = dragValue ?? value ?? 5;
  const pct = Math.max(
    0,
    Math.min(100, ((numericValue - min) / (max - min)) * 100)
  );
  const accentColor = isAuto
    ? "var(--text-muted)"
    : getLidarAccentColor(numericValue, min, max);

  const ticks = Array.from({ length: max - min + 1 }, (_, idx) => min + idx);

  const sliderStyle = {
    "--slider-accent": accentColor,
  } as CSSProperties;

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
          {label}
        </span>

        <div className="flex items-center gap-3">
          {onSelectAuto && (
            <button
              type="button"
              aria-pressed={isAuto}
              onClick={onSelectAuto}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-[0.08em] transition-colors",
                isAuto
                  ? "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] font-medium text-[var(--accent-primary)]"
                  : "border-[var(--border-hairline)] bg-transparent text-[var(--text-muted)] hover:border-[var(--border-bracket)] hover:text-[var(--text-secondary)]"
              )}
            >
              <span
                className={cn(
                  "h-[5px] w-[5px] rounded-full transition-colors",
                  isAuto
                    ? "bg-[var(--accent-primary)]"
                    : "bg-[var(--dot-subtle)]"
                )}
              />
              <span>Auto</span>
            </button>
          )}

          <div className="flex items-baseline gap-1">
            <span className="text-2xl font-medium leading-[1.05] tracking-[-0.035em] tabular-nums text-[var(--text-primary)]">
              {isAuto ? "Auto" : numericValue}
            </span>
            {!isAuto && (
              <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                /{max}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="relative flex h-5 items-center" style={sliderStyle}>
        <div className="h-[2px] w-full bg-[var(--border-input)]">
          <div
            className="h-full transition-none"
            style={{
              width: `${pct}%`,
              backgroundColor: accentColor,
              boxShadow: isAuto ? "none" : `0 0 8px ${accentColor}44`,
            }}
          />
        </div>
        <input
          type="range"
          min={min}
          max={max}
          step={1}
          value={numericValue}
          onPointerDown={() => {
            setDragValue(numericValue);
          }}
          onInput={(e) => {
            const next = Number((e.target as HTMLInputElement).value);
            setDragValue(next);
            onChange(next);
          }}
          onChange={(e) => {
            const next = Number(e.target.value);
            setDragValue(next);
            onChange(next);
          }}
          onPointerUp={() => {
            setDragValue(null);
          }}
          onBlur={() => {
            setDragValue(null);
          }}
          aria-label={label}
          className="absolute inset-0 h-full w-full cursor-pointer appearance-none bg-transparent focus:outline-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-primary)] [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-[var(--slider-accent)] [&::-moz-range-thumb]:transition-none [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[var(--slider-accent)] [&::-webkit-slider-thumb]:transition-none"
        />
      </div>

      <div
        className="grid gap-0.5"
        style={{ gridTemplateColumns: `repeat(${ticks.length}, minmax(0, 1fr))` }}
      >
        {ticks.map((tick) => {
          const isCurrent = !isAuto && tick === numericValue;
          const isLit = !isAuto && tick <= numericValue;
          const tickColor = isCurrent
            ? getLidarAccentColor(tick, min, max)
            : undefined;
          return (
            <button
              key={tick}
              type="button"
              onClick={() => onChange(tick)}
              className={cn(
                "flex flex-col items-center gap-1 py-0.5 font-mono text-[11px] tabular-nums transition-colors",
                isCurrent
                  ? "font-semibold"
                  : isLit
                    ? "text-[var(--text-secondary)]"
                    : "text-[var(--text-muted)] opacity-60 hover:opacity-100"
              )}
              style={tickColor ? { color: tickColor } : undefined}
              aria-label={`Difficulty ${tick}`}
            >
              <span
                className={cn(
                  "h-1 w-px transition-colors",
                  isLit ? "opacity-100" : "bg-[var(--border-hairline)] opacity-60"
                )}
                style={
                  isLit
                    ? {
                        backgroundColor: isCurrent
                          ? tickColor
                          : getLidarAccentColor(tick, min, max),
                      }
                    : undefined
                }
              />
              <span>{tick}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
