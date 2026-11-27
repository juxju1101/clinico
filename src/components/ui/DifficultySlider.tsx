"use client";

import { cn } from "@/lib/utils";

export interface DifficultySliderProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  label?: string;
  className?: string;
}

export function DifficultySlider({
  value,
  onChange,
  min = 1,
  max = 10,
  label = "Patient Difficulty",
  className,
}: DifficultySliderProps) {
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium text-slate-200">{label}</span>
        <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-xs text-sky-300">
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
        className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-800 accent-sky-500"
      />
      <div className="flex justify-between text-[11px] text-slate-500">
        <span>Cooperative</span>
        <span>Guarded</span>
        <span>Challenging</span>
      </div>
    </div>
  );
}
