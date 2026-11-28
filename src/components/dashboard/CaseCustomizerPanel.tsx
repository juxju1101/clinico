"use client";

import { getDifficultySummary } from "@/lib/clinical-presets";
import {
  PERSONALITY_OPTIONS,
  type CustomizerSex,
  type ProductionCaseEntry,
} from "@/lib/patient-engine-client";
import { Button, DifficultySlider } from "@/components/ui";
import { cn } from "@/lib/utils";

export type CaseSourceMode = "generate" | "prebuilt";

export interface CaseCustomizerState {
  mode: CaseSourceMode;
  difficulty: number | null;
  age: string;
  sex: CustomizerSex;
  personality: string;
  chiefComplaint: string;
  selectedCaseKey: string;
  selectedPersonalityId: string;
}

export const INITIAL_CUSTOMIZER_STATE: CaseCustomizerState = {
  mode: "generate",
  difficulty: null,
  age: "",
  sex: "any",
  personality: "Any",
  chiefComplaint: "",
  selectedCaseKey: "",
  selectedPersonalityId: "",
};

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

  const difficultyHelper =
    state.difficulty === null
      ? "Generator selects clinical complexity automatically (1–10)."
      : getDifficultySummary(state.difficulty);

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
          {/* Difficulty 2px Track + Auto Mode */}
          <DifficultySlider
            label="Difficulty"
            value={state.difficulty}
            onChange={(value) =>
              onChange((prev) => ({ ...prev, difficulty: value }))
            }
            onSelectAuto={() =>
              onChange((prev) => ({ ...prev, difficulty: null }))
            }
            showPresets
            helperText={difficultyHelper}
          />

          {/* Age & Sex row */}
          <div className="grid grid-cols-1 gap-3.5 border-t border-[var(--border-hairline)] pt-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor={`${idPrefix}-age-input`}
                className="block font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]"
              >
                Age
              </label>
              <input
                id={`${idPrefix}-age-input`}
                type="number"
                min={0}
                max={120}
                inputMode="numeric"
                value={state.age}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, age: e.target.value }))
                }
                placeholder="Any age"
                className="w-full rounded-[2px] border border-[var(--border-input)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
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

          {/* Personality (Sharp 2px hairline selector buttons) */}
          <div className="space-y-2">
            <span className="block font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
              Personality
            </span>
            <div className="flex flex-wrap gap-1.5">
              {PERSONALITY_OPTIONS.map((option) => {
                const active = state.personality === option;
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() =>
                      onChange((prev) => ({ ...prev, personality: option }))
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
                    <span>{option}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Clinical Focus */}
          <div className="space-y-1.5">
            <label
              htmlFor={`${idPrefix}-chief-complaint`}
              className="block font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]"
            >
              Clinical Focus
            </label>
            <input
              id={`${idPrefix}-chief-complaint`}
              type="text"
              maxLength={200}
              value={state.chiefComplaint}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  chiefComplaint: e.target.value,
                }))
              }
              placeholder="Any presentation (optional)"
              className="w-full rounded-[2px] border border-[var(--border-input)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* Action Buttons: Full-width Primary CTA + quiet outline Surprise me */}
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
          title="Randomize difficulty, age, sex, and personality and launch immediately"
        >
          {isLaunching && launchKind === "surprise"
            ? "Generating case…"
            : "Surprise me"}
        </Button>
      </div>
    </div>
  );
}
