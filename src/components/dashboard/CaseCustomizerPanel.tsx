"use client";

import { BRUNETTE_CHILD_MIN_AGE } from "@/modules/avatar/brunetteVariants";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ChevronDown, Share2 } from "lucide-react";
import {
  type CustomizerSex,
  type ProductionCaseEntry,
} from "@/lib/patient-engine-client";
import type { GenerationStreamProgress } from "@/lib/patient-engine-stream";
import { Button, DifficultySlider } from "@/components/ui";
import { GenerationProgressStrip } from "@/components/ui/GenerationProgressStrip";
import { cn } from "@/lib/utils";

/** Temporary flag: hide sex picker until male 3D avatar assets are available (Issue #14). */
export const SHOW_SEX_PICKER = false;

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
  sex: SHOW_SEX_PICKER ? "any" : "female",
  selectedCaseKey: "",
  selectedPersonalityId: "",
};

const AGE_MIN = BRUNETTE_CHILD_MIN_AGE;
const AGE_MAX = 90;
const AGE_DEFAULT_PREVIEW = 45;

const SEX_OPTIONS: { value: CustomizerSex; label: string }[] = [
  { value: "any", label: "Any" },
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
];

function formatSexShort(sex: string): string {
  const lower = sex.trim().toLowerCase();
  if (lower.startsWith("f")) return "F";
  if (lower.startsWith("m")) return "M";
  return sex.slice(0, 1).toUpperCase() || "?";
}

function formatSpecialtyLabel(entry: ProductionCaseEntry): string {
  return entry.specialty?.trim() || entry.department;
}

const SPECIALTY_BADGE = "rounded-[2px] border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em]";

/** Conflict cases (specialty "Conflict · …" in the case file) get a red badge. */
function specialtyBadgeClass(entry: ProductionCaseEntry): string {
  return /^conflict\b/i.test(entry.specialty?.trim() ?? "")
    ? `${SPECIALTY_BADGE} border-red-600/50 bg-red-500/10 text-red-700 dark:border-red-500/50 dark:text-red-400`
    : `${SPECIALTY_BADGE} border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]`;
}

export interface CaseCustomizerPanelProps {
  idPrefix: string;
  state: CaseCustomizerState;
  onChange: (updater: (prev: CaseCustomizerState) => CaseCustomizerState) => void;
  availableCases: ProductionCaseEntry[];
  isLaunching: boolean;
  launchKind: "start" | "surprise" | "share" | null;
  onStartConsultation: () => void;
  onSurpriseMe: () => void;
  onSharePatient?: () => void;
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
  onSharePatient,
  generationProgress,
  error,
  compact = false,
}: CaseCustomizerPanelProps) {
  const [isCasePickerOpen, setIsCasePickerOpen] = useState(false);
  const [activeCaseIndex, setActiveCaseIndex] = useState(0);
  const [dragAge, setDragAge] = useState<number | null>(null);
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const selectedCaseEntry = availableCases.find(
    (c) => c.key === state.selectedCaseKey
  );

  const effectiveCaseKey =
    state.selectedCaseKey && selectedCaseEntry
      ? state.selectedCaseKey
      : (availableCases[0]?.key ?? "");
  const effectiveCaseEntry =
    selectedCaseEntry ?? availableCases[0] ?? undefined;
  const selectedCaseIndex = Math.max(
    0,
    availableCases.findIndex((c) => c.key === effectiveCaseKey)
  );

  useEffect(() => {
    if (!isCasePickerOpen) return;
    function handlePointerDown(e: PointerEvent) {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setIsCasePickerOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setIsCasePickerOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isCasePickerOpen]);

  const selectCaseEntry = (entry: ProductionCaseEntry) => {
    onChange((prev) => ({
      ...prev,
      selectedCaseKey: entry.key,
      selectedPersonalityId: entry.defaultPersonalityId ?? "",
    }));
    setIsCasePickerOpen(false);
  };

  const handleCasePickerKeyDown = (e: React.KeyboardEvent) => {
    if (availableCases.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!isCasePickerOpen) {
        setActiveCaseIndex(selectedCaseIndex);
        setIsCasePickerOpen(true);
      } else {
        setActiveCaseIndex((prev) => (prev + 1) % availableCases.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!isCasePickerOpen) {
        setActiveCaseIndex(selectedCaseIndex);
        setIsCasePickerOpen(true);
      } else {
        setActiveCaseIndex(
          (prev) => (prev - 1 + availableCases.length) % availableCases.length
        );
      }
    } else if (e.key === "Home" && isCasePickerOpen) {
      e.preventDefault();
      setActiveCaseIndex(0);
    } else if (e.key === "End" && isCasePickerOpen) {
      e.preventDefault();
      setActiveCaseIndex(availableCases.length - 1);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (!isCasePickerOpen) {
        setActiveCaseIndex(selectedCaseIndex);
        setIsCasePickerOpen(true);
      } else {
        const entry = availableCases[activeCaseIndex];
        if (entry) {
          selectCaseEntry(entry);
          triggerRef.current?.focus();
        }
      }
    }
  };

  const isAgeAny = state.age === null && dragAge === null;
  const numericAge = dragAge ?? state.age ?? AGE_DEFAULT_PREVIEW;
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
              No pre-built cases available for this specialty. Switch to{" "}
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
              <div className="space-y-1.5" ref={pickerRef}>
                <span
                  id={`${idPrefix}-case-label`}
                  className="block font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]"
                >
                  Pre-built Case
                </span>
                <div className="relative">
                  <button
                    ref={triggerRef}
                    id={`${idPrefix}-case-select`}
                    type="button"
                    role="combobox"
                    aria-labelledby={`${idPrefix}-case-label`}
                    aria-haspopup="listbox"
                    aria-expanded={isCasePickerOpen}
                    aria-controls={`${idPrefix}-case-listbox`}
                    aria-activedescendant={
                      isCasePickerOpen && availableCases[activeCaseIndex]
                        ? `${idPrefix}-case-opt-${activeCaseIndex}`
                        : undefined
                    }
                    onClick={() => {
                      setActiveCaseIndex(selectedCaseIndex);
                      setIsCasePickerOpen((prev) => !prev);
                    }}
                    onKeyDown={handleCasePickerKeyDown}
                    className="flex w-full items-center justify-between gap-2 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-left text-[13px] text-[var(--text-primary)] shadow-none transition-colors hover:border-[var(--border-bracket)] focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-primary)]"
                  >
                    {effectiveCaseEntry ? (
                      <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="truncate font-medium text-[var(--text-primary)]">
                            {effectiveCaseEntry.patientName}
                          </span>
                          <span className="shrink-0 font-mono text-xs tabular-nums text-[var(--text-muted)]">
                            {effectiveCaseEntry.age}
                            {formatSexShort(effectiveCaseEntry.sex)}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          <span className={specialtyBadgeClass(effectiveCaseEntry)}>
                            {formatSpecialtyLabel(effectiveCaseEntry)}
                          </span>
                          <span className="font-mono text-xs font-medium tabular-nums text-[var(--accent-primary)]">
                            Lv.{effectiveCaseEntry.difficulty}
                          </span>
                        </span>
                      </span>
                    ) : (
                      <span className="text-[var(--text-muted)]">
                        Select a case…
                      </span>
                    )}
                    <ChevronDown
                      className={cn(
                        "h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] transition-transform duration-150",
                        isCasePickerOpen && "rotate-180"
                      )}
                    />
                  </button>

                  {isCasePickerOpen && (
                    <ul
                      id={`${idPrefix}-case-listbox`}
                      role="listbox"
                      aria-labelledby={`${idPrefix}-case-label`}
                      className="absolute left-0 right-0 top-full z-40 mt-1 max-h-72 divide-y divide-[var(--border-hairline)] overflow-y-auto rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] shadow-none"
                    >
                      {availableCases.map((entry, idx) => {
                        const isSelected = entry.key === effectiveCaseKey;
                        const isActive = idx === activeCaseIndex;
                        return (
                          <li
                            key={entry.key}
                            id={`${idPrefix}-case-opt-${idx}`}
                            role="option"
                            aria-selected={isSelected}
                            onMouseEnter={() => setActiveCaseIndex(idx)}
                            onClick={() => {
                              selectCaseEntry(entry);
                              triggerRef.current?.focus();
                            }}
                            className={cn(
                              "flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-[13px] transition-colors",
                              isSelected || isActive
                                ? "bg-[var(--accent-primary-soft)]"
                                : "hover:bg-[var(--accent-primary-soft)]"
                            )}
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <span
                                className={cn(
                                  "h-1.5 w-1.5 shrink-0 rounded-full",
                                  isSelected
                                    ? "bg-[var(--accent-primary)]"
                                    : "bg-transparent"
                                )}
                              />
                              <span
                                className={cn(
                                  "truncate",
                                  isSelected
                                    ? "font-medium text-[var(--text-primary)]"
                                    : "text-[var(--text-primary)]"
                                )}
                              >
                                {entry.patientName}
                              </span>
                              <span className="shrink-0 font-mono text-xs tabular-nums text-[var(--text-muted)]">
                                {entry.age}
                                {formatSexShort(entry.sex)}
                              </span>
                            </span>
                            <span className="flex shrink-0 items-center gap-1.5">
                              <span className={specialtyBadgeClass(entry)}>
                                {formatSpecialtyLabel(entry)}
                              </span>
                              <span className="font-mono text-xs font-medium tabular-nums text-[var(--accent-primary)]">
                                Lv.{entry.difficulty}
                              </span>
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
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

          {/* Age slider + Any pill */}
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
                    "h-full transition-none",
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
                onPointerDown={() => {
                  setDragAge(numericAge);
                }}
                onInput={(e) => {
                  const next = Number((e.target as HTMLInputElement).value);
                  setDragAge(next);
                  onChange((prev) => ({ ...prev, age: next }));
                }}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setDragAge(next);
                  onChange((prev) => ({ ...prev, age: next }));
                }}
                onPointerUp={() => {
                  setDragAge(null);
                }}
                onBlur={() => {
                  setDragAge(null);
                }}
                aria-label="Patient age"
                className="absolute inset-0 h-full w-full cursor-pointer appearance-none bg-transparent focus:outline-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-primary)] [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-[var(--age-accent)] [&::-moz-range-thumb]:transition-none [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[var(--age-accent)] [&::-webkit-slider-thumb]:transition-none"
              />
            </div>

            <div className="flex justify-between font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
              <span>{AGE_MIN}</span>
              <span>{AGE_MAX}</span>
            </div>
          </div>

          {/* Sex Segmented Selector */}
          {SHOW_SEX_PICKER && (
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
          )}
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

        {onSharePatient && (
          <Button
            variant="outline"
            size="lg"
            className="w-full text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            disabled={
              isLaunching ||
              (state.mode === "prebuilt" && availableCases.length === 0)
            }
            onClick={onSharePatient}
            title="Create this patient and generate a shareable practice link"
          >
            <Share2 className="h-4 w-4 text-[var(--accent-primary)]" />
            {isLaunching && launchKind === "share"
              ? "Creating share link…"
              : "Create & share patient"}
          </Button>
        )}
      </div>
    </div>
  );
}
