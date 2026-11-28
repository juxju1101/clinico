"use client";

import { useState, useSyncExternalStore, type CSSProperties } from "react";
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

const DARK_COLOR_SKY: [number, number, number] = [105, 209, 250]; // #69D1FA
const DARK_COLOR_LIME: [number, number, number] = [155, 226, 90]; // #9BE25A
const DARK_COLOR_AMBER: [number, number, number] = [229, 181, 79]; // #E5B54F

const LIGHT_COLOR_SKY: [number, number, number] = [12, 98, 154]; // #0c629a
const LIGHT_COLOR_MINT: [number, number, number] = [10, 107, 89]; // #0a6b59
const LIGHT_COLOR_AMBER: [number, number, number] = [180, 83, 9]; // #b45309

function subscribeDarkMode(callback: () => void) {
  if (typeof document === "undefined" || typeof MutationObserver === "undefined") {
    return () => {};
  }
  const observer = new MutationObserver(() => callback());
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });
  return () => observer.disconnect();
}

function getDarkModeSnapshot(): boolean {
  if (typeof document === "undefined") return true;
  return document.documentElement.classList.contains("dark");
}

function getDarkModeServerSnapshot(): boolean {
  return true;
}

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

function getLidarAccentColor(
  level: number,
  min: number,
  max: number,
  isDark: boolean
): string {
  const span = Math.max(1, max - min);
  const normalized = Math.max(0, Math.min(1, (level - min) / span));
  const sky = isDark ? DARK_COLOR_SKY : LIGHT_COLOR_SKY;
  const mid = isDark ? DARK_COLOR_LIME : LIGHT_COLOR_MINT;
  const amber = isDark ? DARK_COLOR_AMBER : LIGHT_COLOR_AMBER;
  // Dark: #69D1FA -> #9BE25A -> #E5B54F
  // Light: #0c629a -> #0a6b59 -> #b45309
  if (normalized <= 0.45) {
    return interpolateRgb(sky, mid, normalized / 0.45);
  }
  if (normalized <= 0.78) {
    return interpolateRgb(mid, amber, (normalized - 0.45) / 0.33);
  }
  return isDark ? "#E5B54F" : "#b45309";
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
  const isDark = useSyncExternalStore(
    subscribeDarkMode,
    getDarkModeSnapshot,
    getDarkModeServerSnapshot
  );

  const isAuto = value === null && dragValue === null;
  const numericValue = dragValue ?? value ?? 5;
  const pct = Math.max(
    0,
    Math.min(100, ((numericValue - min) / (max - min)) * 100)
  );
  const accentColor = isAuto
    ? "var(--text-muted)"
    : getLidarAccentColor(numericValue, min, max, isDark);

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
            ? getLidarAccentColor(tick, min, max, isDark)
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
                          : getLidarAccentColor(tick, min, max, isDark),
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
