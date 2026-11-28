"use client";

import type { CSSProperties } from "react";
import {
  type CustomizerSex,
  type ProductionCaseEntry,
} from "@/lib/patient-engine-client";
import type { GenerationStreamProgress } from "@/lib/patient-engine-stream";
import { Button, DifficultySlider } from "@/components/ui";
import { GenerationProgressStrip } from "@/components/ui/GenerationProgressStrip";
import { cn } from "@/lib/utils";

export type CaseSourceMode = "generate" | "prebuilt";

export interface CaseCustomizerState {
  mode: CaseSourceMode;
  difficulty: number | null;
  age: number | null;
  sex: CustomizerSex;
  selectedCaseKey: string;
  selectedPersonalityId: string;
}

export const INITIAL_CUSTOMIZER_STATE: CaseCustomizerState = {
  mode: "generate",
  difficulty: null,
  age: null,
  sex: "any",
  selectedCaseKey: "",
  selectedPersonalityId: "",
};

const AGE_MIN = 18;
const AGE_MAX = 90;
const AGE_DEFAULT_PREVIEW = 45;

const SEX_OPTIONS: { value: CustomizerSex; label: string }[] = [
  { value: "any", label: "Any" },
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
];

export interface CaseCustomizerPanelProps {
  idPrefix: string;
  state: CaseCustomizerState;
  onChange: (updater: (prev: CaseCustomizerState) => CaseCustomizerState) => void;
  availableCases: ProductionCaseEntry[];
  isLaunching: boolean;
  launchKind: "start" | "surprise" | null;
  onStartConsultation: () => void;
  onSurpriseMe: () => void;
  generationProgress?: GenerationStreamProgress | null;
  error?: string | null;
  compact?: boolean;
}

export function CaseCustomizerPanel({
  idPrefix,
  state,
  onChange,
  availableCases,
  isLaunching,
  launchKind,
  onStartConsultation,
  onSurpriseMe,
  generationProgress,
  error,
  compact = false,
}: CaseCustomizerPanelProps) {
  const selectedCaseEntry = availableCases.find(
    (c) => c.key === state.selectedCaseKey
  );

  const effectiveCaseKey =
    state.selectedCaseKey && selectedCaseEntry
      ? state.selectedCaseKey
      : (availableCases[0]?.key ?? "");
  const effectiveCaseEntry =
    selectedCaseEntry ?? availableCases[0] ?? undefined;

  const isAgeAny = state.age === null;
  const numericAge = state.age ?? AGE_DEFAULT_PREVIEW;
  const agePct = Math.max(
    0,
    Math.min(100, ((numericAge - AGE_MIN) / (AGE_MAX - AGE_MIN)) * 100)
  );
  const ageSliderStyle = {
    "--age-accent": isAgeAny ? "var(--text-muted)" : "var(--accent-primary)",
  } as CSSProperties;

  return (
    <div className={cn("flex flex-col", compact ? "gap-5" : "gap-6")}>
      {/* Flat Hairline Underline Mode Tabs */}
      <div
        role="tablist"
        aria-label="Case source"
        className="flex items-center gap-6 border-b border-[var(--border-hairline)]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={state.mode === "generate"}
          onClick={() =>
            onChange((prev) => ({ ...prev, mode: "generate" }))
          }
          className={cn(
            "-mb-px border-b-2 pb-2.5 text-[13px] font-normal transition-colors",
            state.mode === "generate"
              ? "border-[var(--accent-secondary)] text-[var(--text-primary)]"
              : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
          )}
        >
          Generate custom
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={state.mode === "prebuilt"}
          onClick={() =>
            onChange((prev) => {
              const nextKey =
                prev.selectedCaseKey || availableCases[0]?.key || "";
              const match = availableCases.find((c) => c.key === nextKey);
              return {
                ...prev,
                mode: "prebuilt",
                selectedCaseKey: nextKey,
                selectedPersonalityId:
                  prev.selectedPersonalityId ||
                  match?.defaultPersonalityId ||
                  "",
              };
            })
          }
          className={cn(
            "-mb-px flex items-center gap-2 border-b-2 pb-2.5 text-[13px] font-normal transition-colors",
            state.mode === "prebuilt"
              ? "border-[var(--accent-secondary)] text-[var(--text-primary)]"
              : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
          )}
        >
          <span>Pre-built cases</span>
          {availableCases.length > 0 && (
            <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
              {availableCases.length}
            </span>
          )}
        </button>
      </div>

      {state.mode === "prebuilt" ? (
        <div className="space-y-4">
          {availableCases.length === 0 ? (
            <div className="border-y border-[var(--border-hairline)] py-4 text-[13px] leading-relaxed text-[var(--text-secondary)]">
              No pre-built cases available in this environment. Switch to{" "}
              <button
                type="button"
                onClick={() =>
                  onChange((prev) => ({ ...prev, mode: "generate" }))
                }
                className="font-medium text-[var(--accent-primary)] underline underline-offset-2"
              >
                Generate custom
              </button>{" "}
              or use Surprise me.
            </div>
          ) : (
            <>
              <div className="space-y-1.5">
                <label
                  htmlFor={`${idPrefix}-case-select`}
                  className="block font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]"
                >
                  Pre-built Case
                </label>
                <select
                  id={`${idPrefix}-case-select`}
                  value={effectiveCaseKey}
                  onChange={(e) => {
                    const nextKey = e.target.value;
                    const match = availableCases.find((c) => c.key === nextKey);
                    onChange((prev) => ({
                      ...prev,
                      selectedCaseKey: nextKey,
                      selectedPersonalityId: match?.defaultPersonalityId ?? "",
                    }));
                  }}
                  className="w-full rounded-[2px] border border-[var(--border-input)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                >
                  {availableCases.map((entry) => (
                    <option key={entry.key} value={entry.key}>
                      {entry.label}
                    </option>
                  ))}
                </select>
              </div>

              {effectiveCaseEntry && (
                <div className="space-y-3 border-t border-[var(--border-hairline)] pt-3.5 text-[13px]">
                  <div className="leading-relaxed text-[var(--text-secondary)]">
                    {effectiveCaseEntry.setting} ·{" "}
                    {effectiveCaseEntry.referralReason}
                  </div>
                  {effectiveCaseEntry.personalities.length > 1 && (
                    <div className="space-y-2 border-t border-[var(--border-hairline)] pt-3">
                      <span className="block font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                        Personality Variant
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {effectiveCaseEntry.personalities.map((p) => {
                          const active =
                            (state.selectedPersonalityId ||
                              effectiveCaseEntry.defaultPersonalityId) === p.id;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() =>
                                onChange((prev) => ({
                                  ...prev,
                                  selectedPersonalityId: p.id,
                                }))
                              }
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1 text-xs transition-colors",
                                active
                                  ? "border-[var(--accent-primary)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
                                  : "border-[var(--border-hairline)] bg-transparent text-[var(--text-muted)] hover:border-[var(--border-bracket)] hover:text-[var(--text-secondary)]"
                              )}
                            >
                              {active && (
                                <span className="h-[5px] w-[5px] rounded-full bg-[var(--accent-primary)]" />
                              )}
                              <span>{p.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <div className={cn("flex flex-col", compact ? "gap-4" : "gap-5")}>
          {/* Difficulty 2px LiDAR Track + Auto Mode */}
          <DifficultySlider
            label="Difficulty"
            value={state.difficulty}
            onChange={(value) =>
              onChange((prev) => ({ ...prev, difficulty: value }))
            }
            onSelectAuto={() =>
              onChange((prev) => ({ ...prev, difficulty: null }))
            }
          />

          {/* Age LiDAR Slider (18-90) + Any pill */}
          <div className="flex flex-col gap-2.5 border-t border-[var(--border-hairline)] pt-4">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor={`${idPrefix}-age-slider`}
                className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]"
              >
                Age
              </label>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-pressed={isAgeAny}
                  onClick={() =>
                    onChange((prev) => ({ ...prev, age: null }))
                  }
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-[0.08em] transition-colors",
                    isAgeAny
                      ? "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] font-medium text-[var(--accent-primary)]"
                      : "border-[var(--border-hairline)] bg-transparent text-[var(--text-muted)] hover:border-[var(--border-bracket)] hover:text-[var(--text-secondary)]"
                  )}
                >
                  <span
                    className={cn(
                      "h-[5px] w-[5px] rounded-full transition-colors",
                      isAgeAny
                        ? "bg-[var(--accent-primary)]"
                        : "bg-[var(--dot-subtle)]"
                    )}
                  />
                  <span>Any</span>
                </button>

                <span className="font-mono text-sm font-medium tabular-nums text-[var(--text-primary)]">
                  {isAgeAny ? "Any" : `${state.age} yrs`}
                </span>
              </div>
            </div>

            <div className="relative flex h-5 items-center" style={ageSliderStyle}>
              <div className="h-[2px] w-full bg-[var(--border-input)]">
                <div
                  className={cn(
                    "h-full transition-[width,background-color] duration-150",
                    isAgeAny
                      ? "bg-[var(--text-muted)] opacity-50"
                      : "bg-[var(--accent-primary)]"
                  )}
                  style={{ width: `${agePct}%` }}
                />
              </div>
              <input
                id={`${idPrefix}-age-slider`}
                type="range"
                min={AGE_MIN}
                max={AGE_MAX}
                step={1}
                value={numericAge}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    age: Number(e.target.value),
                  }))
                }
                aria-label="Patient age"
                className="absolute inset-0 h-full w-full cursor-pointer appearance-none bg-transparent [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-[var(--age-accent)] [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[var(--age-accent)]"
              />
            </div>

            <div className="flex justify-between font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
              <span>{AGE_MIN}</span>
              <span>{AGE_MAX}</span>
            </div>
          </div>

          {/* Sex Segmented Selector */}
          <div className="space-y-1.5 border-t border-[var(--border-hairline)] pt-4">
            <span className="block font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
              Sex
            </span>
            <div
              role="radiogroup"
              aria-label="Patient sex"
              className="grid grid-cols-3 rounded-[2px] border border-[var(--border-input)] bg-[var(--bg-canvas)]"
            >
              {SEX_OPTIONS.map((opt, idx) => (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={state.sex === opt.value}
                  onClick={() =>
                    onChange((prev) => ({ ...prev, sex: opt.value }))
                  }
                  className={cn(
                    "px-2 py-2 text-xs font-normal transition-colors",
                    idx > 0 && "border-l border-[var(--border-hairline)]",
                    state.sex === opt.value
                      ? "bg-[var(--bg-surface-elevated)] text-[var(--accent-primary)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {(isLaunching || error) && (generationProgress || isLaunching) ? (
        <GenerationProgressStrip
          step={generationProgress?.step ?? 1}
          totalSteps={generationProgress?.totalSteps ?? 4}
          label={generationProgress?.label ?? "Validating clinical parameters"}
          elapsedMs={generationProgress?.elapsedMs ?? 0}
          isGenerating={isLaunching}
          error={error}
        />
      ) : error ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-[2px] border border-[#E5B54F]/40 bg-[#E5B54F]/10 px-3 py-2 text-xs text-[var(--text-primary)]"
        >
          <span className="h-[5px] w-[5px] shrink-0 rounded-full bg-[#E5B54F]" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* Action Buttons: Full-width Primary CTA + independent Surprise me */}
      <div className="flex flex-col gap-2.5 border-t border-[var(--border-hairline)] pt-5">
        <Button
          variant="primary"
          size="lg"
          className="w-full"
          disabled={
            isLaunching ||
            (state.mode === "prebuilt" && availableCases.length === 0)
          }
          onClick={onStartConsultation}
        >
          {isLaunching && launchKind === "start"
            ? "Preparing case…"
            : "Start consultation"}
        </Button>

        <Button
          variant="outline"
          size="lg"
          className="w-full text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          disabled={isLaunching}
          onClick={onSurpriseMe}
          title="Randomize difficulty, age, and sex and launch immediately"
        >
          {isLaunching && launchKind === "surprise"
            ? "Generating case…"
            : "Surprise me"}
        </Button>
      </div>
    </div>
  );
}
