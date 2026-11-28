"use client";

import { Dices, Loader2, Sparkles } from "lucide-react";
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

  return (
    <div className={cn("flex flex-col", compact ? "gap-4" : "gap-5")}>
      {/* Mode quick-select: Generate Custom Case vs Pre-built Cases */}
      <div
        role="tablist"
        aria-label="Case source"
        className="grid grid-cols-2 gap-1 rounded-[2px] border border-white/[0.08] bg-[#0B0E11] p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={state.mode === "generate"}
          onClick={() =>
            onChange((prev) => ({ ...prev, mode: "generate" }))
          }
          className={cn(
            "flex items-center justify-center gap-1.5 rounded-[2px] px-2.5 py-1.5 text-xs font-medium transition-colors",
            state.mode === "generate"
              ? "bg-[#11151A] text-[#F3F5F7]"
              : "text-[#646D78] hover:text-[#9BA3AE]"
          )}
        >
          <Sparkles
            className={cn(
              "h-3.5 w-3.5",
              state.mode === "generate" ? "text-[#C2F038]" : "text-[#646D78]"
            )}
          />
          <span>Generate Custom</span>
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
            "flex items-center justify-center gap-1.5 rounded-[2px] px-2.5 py-1.5 text-xs font-medium transition-colors",
            state.mode === "prebuilt"
              ? "bg-[#11151A] text-[#F3F5F7]"
              : "text-[#646D78] hover:text-[#9BA3AE]"
          )}
        >
          <span>Pre-built Cases</span>
          {availableCases.length > 0 && (
            <span className="font-mono text-[10px] tabular-nums text-[#646D78]">
              {availableCases.length}
            </span>
          )}
        </button>
      </div>

      {state.mode === "prebuilt" ? (
        <div className="space-y-3">
          {availableCases.length === 0 ? (
            <div className="rounded-[2px] border border-white/[0.08] bg-[#0B0E11] p-4 text-center text-xs text-[#646D78]">
              No pre-built cases available in this environment. Switch to{" "}
              <button
                type="button"
                onClick={() =>
                  onChange((prev) => ({ ...prev, mode: "generate" }))
                }
                className="font-medium text-[#C2F038] underline underline-offset-2"
              >
                Generate Custom
              </button>{" "}
              or use Surprise Me.
            </div>
          ) : (
            <>
              <div className="space-y-1.5">
                <label
                  htmlFor={`${idPrefix}-case-select`}
                  className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#9BA3AE]"
                >
                  Select Pre-built Case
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
                  className="w-full rounded-[2px] border border-white/[0.14] bg-[#0B0E11] px-3 py-2 text-xs text-[#F3F5F7] focus:border-[#C2F038] focus:outline-none"
                >
                  {availableCases.map((entry) => (
                    <option key={entry.key} value={entry.key}>
                      {entry.label}
                    </option>
                  ))}
                </select>
              </div>

              {effectiveCaseEntry && (
                <div className="space-y-2.5 rounded-[2px] border border-white/[0.08] bg-[#0B0E11] p-3.5 text-xs">
                  <div className="text-[11px] text-[#9BA3AE]">
                    {effectiveCaseEntry.setting} ·{" "}
                    {effectiveCaseEntry.referralReason}
                  </div>
                  {effectiveCaseEntry.personalities.length > 1 && (
                    <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
                      <span className="block font-mono text-[10px] uppercase tracking-[0.1em] text-[#646D78]">
                        Paired Personality Variant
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
                                "rounded-full border px-3 py-1 text-[11px] font-medium transition-colors",
                                active
                                  ? "border-[#C2F038] bg-[#C2F038]/10 text-[#F3F5F7]"
                                  : "border-white/[0.12] bg-transparent text-[#646D78] hover:border-white/[0.25] hover:text-[#9BA3AE]"
                              )}
                            >
                              {p.label}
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
        <div className={cn("flex flex-col", compact ? "gap-3.5" : "gap-4")}>
          {/* Difficulty / Easiness (Any or 1-10) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#9BA3AE]">
                Difficulty / Easiness
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onChange((prev) => ({
                      ...prev,
                      difficulty: prev.difficulty === null ? 5 : null,
                    }))
                  }
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors",
                    state.difficulty === null
                      ? "border-[#C2F038] bg-[#C2F038]/10 text-[#F3F5F7]"
                      : "border-white/[0.12] bg-transparent text-[#646D78] hover:border-white/[0.25]"
                  )}
                >
                  Any
                </button>
                {state.difficulty === null && (
                  <button
                    type="button"
                    onClick={() =>
                      onChange((prev) => ({ ...prev, difficulty: 5 }))
                    }
                    className="rounded-full border border-white/[0.12] bg-transparent px-2.5 py-0.5 text-[11px] font-medium text-[#9BA3AE] transition-colors hover:border-white/[0.28] hover:text-[#F3F5F7]"
                  >
                    Set 1–10
                  </button>
                )}
              </div>
            </div>

            {state.difficulty === null ? (
              <div className="rounded-[2px] border border-white/[0.08] bg-[#0B0E11] px-3.5 py-2.5 text-xs text-[#646D78]">
                Any difficulty (generator chooses 1–10).{" "}
                <button
                  type="button"
                  onClick={() =>
                    onChange((prev) => ({ ...prev, difficulty: 5 }))
                  }
                  className="font-medium text-[#C2F038] underline underline-offset-2"
                >
                  Customize slider
                </button>
              </div>
            ) : (
              <DifficultySlider
                label="Difficulty Level"
                value={state.difficulty}
                onChange={(value) =>
                  onChange((prev) => ({ ...prev, difficulty: value }))
                }
                showPresets
                helperText={getDifficultySummary(state.difficulty)}
              />
            )}
          </div>

          {/* Age & Sex row */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor={`${idPrefix}-age-input`}
                className="block font-mono text-[11px] uppercase tracking-[0.1em] text-[#9BA3AE]"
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
                className="w-full rounded-[2px] border border-white/[0.14] bg-[#0B0E11] px-3 py-2 text-xs tabular-nums text-[#F3F5F7] placeholder:text-[#646D78] focus:border-[#C2F038] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <span className="block font-mono text-[11px] uppercase tracking-[0.1em] text-[#9BA3AE]">
                Sex
              </span>
              <div
                role="radiogroup"
                aria-label="Patient sex"
                className="grid grid-cols-3 gap-1 rounded-[2px] border border-white/[0.14] bg-[#0B0E11] p-1"
              >
                {SEX_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={state.sex === opt.value}
                    onClick={() =>
                      onChange((prev) => ({ ...prev, sex: opt.value }))
                    }
                    className={cn(
                      "rounded-[2px] px-2 py-1 text-[11px] font-medium transition-colors",
                      state.sex === opt.value
                        ? "bg-[#11151A] text-[#F3F5F7]"
                        : "text-[#646D78] hover:text-[#9BA3AE]"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Personality */}
          <div className="space-y-1.5">
            <span className="block font-mono text-[11px] uppercase tracking-[0.1em] text-[#9BA3AE]">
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
                      "rounded-full border px-3 py-1 text-[11px] font-medium transition-colors",
                      active
                        ? "border-[#C2F038] bg-[#C2F038]/10 text-[#F3F5F7]"
                        : "border-white/[0.12] bg-transparent text-[#646D78] hover:border-white/[0.25] hover:text-[#9BA3AE]"
                    )}
                  >
                    {option}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Clinical Focus / Chief Complaint */}
          <div className="space-y-1.5">
            <label
              htmlFor={`${idPrefix}-chief-complaint`}
              className="block font-mono text-[11px] uppercase tracking-[0.1em] text-[#9BA3AE]"
            >
              Clinical Focus / Chief Complaint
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
              className="w-full rounded-[2px] border border-white/[0.14] bg-[#0B0E11] px-3 py-2 text-xs text-[#F3F5F7] placeholder:text-[#646D78] focus:border-[#C2F038] focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* Action Buttons: Start Consultation (Laser-Lime Pill) + Surprise Me (Ghost Pill) */}
      <div className="flex flex-col gap-2.5 pt-2 sm:flex-row">
        <Button
          variant="primary"
          size="lg"
          className="flex-1"
          disabled={
            isLaunching ||
            (state.mode === "prebuilt" && availableCases.length === 0)
          }
          onClick={onStartConsultation}
        >
          {isLaunching && launchKind === "start" ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Preparing Case…
            </>
          ) : (
            "Start Consultation"
          )}
        </Button>

        <Button
          variant="outline"
          size="lg"
          className="sm:w-auto"
          disabled={isLaunching}
          onClick={onSurpriseMe}
          title="Randomize difficulty, age, sex, and personality and launch immediately"
        >
          {isLaunching && launchKind === "surprise" ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Rolling…
            </>
          ) : (
            <>
              <Dices className="h-4 w-4 text-[#9BA3AE]" />
              Surprise Me
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
