"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Plus, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui";
import {
  DISPOSITION_ACTIONS,
  DISPOSITION_ACTION_LABELS,
  type DispositionAction,
  type DoctorWrapUp,
} from "@/lib/session-evaluation";
import { cn } from "@/lib/utils";
import type { FactItem } from "@/types/patient";

export interface ConcludeConsultationModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (wrapUp: DoctorWrapUp) => void | Promise<void>;
  patientName: string;
  roleName: string;
  /** Facts from the active case — ONLY facts in revealedFactIds are surfaced as quick-picks. */
  facts: FactItem[];
  revealedFactIds: string[];
  turnCount: number;
  isSubmitting?: boolean;
}

const DISPOSITION_SHORT_HINTS: Record<DispositionAction, string> = {
  discharge_home: "Reassurance & return precautions",
  refer_specialist: "Outpatient specialty consult",
  prescribe_medication: "Targeted pharmacotherapy",
  order_diagnostics: "Targeted workup & follow-up",
  emergency_inpatient: "Immediate ED / admission",
};

const SUBMIT_TIMEOUT_MS = 8000;

function normalizeKeyword(raw: string): string {
  return raw.replace(/,+$/g, "").replace(/\s+/g, " ").trim();
}

export function ConcludeConsultationModal({
  open,
  onClose,
  onSubmit,
  patientName,
  roleName,
  facts,
  revealedFactIds,
  turnCount,
  isSubmitting = false,
}: ConcludeConsultationModalProps) {
  const [keywords, setKeywords] = useState<string[]>([]);
  const [keywordDraft, setKeywordDraft] = useState("");
  const [suspectedDiagnosis, setSuspectedDiagnosis] = useState("");
  const [dispositionAction, setDispositionAction] = useState<
    DispositionAction | ""
  >("");
  const [dispositionNotes, setDispositionNotes] = useState("");
  const [dispositionError, setDispositionError] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [prevOpen, setPrevOpen] = useState(open);
  const keywordInputRef = useRef<HTMLInputElement | null>(null);

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setIsSaving(false);
    }
  }

  const saving = isSaving || isSubmitting;

  // ONLY derive quick-pick suggestions from facts the clinician already discovered in chat.
  const discoveredSuggestions = useMemo(() => {
    const revealedSet = new Set(revealedFactIds);
    const seen = new Set<string>();
    const suggestions: string[] = [];

    for (const fact of facts) {
      if (fact.onFile) continue;
      if (!revealedSet.has(fact.id)) continue;
      const label = fact.label.trim();
      if (!label) continue;
      const key = label.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      suggestions.push(label);
    }
    return suggestions;
  }, [facts, revealedFactIds]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, saving, onClose]);

  if (!open) return null;

  const addKeyword = (raw: string) => {
    const cleaned = normalizeKeyword(raw);
    if (!cleaned) return;
    setKeywords((prev) => {
      if (prev.some((k) => k.toLowerCase() === cleaned.toLowerCase())) {
        return prev;
      }
      return [...prev, cleaned];
    });
  };

  const removeKeyword = (target: string) => {
    setKeywords((prev) => prev.filter((k) => k !== target));
  };

  const handleKeywordKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      if (keywordDraft.trim()) {
        addKeyword(keywordDraft);
        setKeywordDraft("");
      }
    } else if (
      e.key === "Backspace" &&
      keywordDraft.length === 0 &&
      keywords.length > 0
    ) {
      e.preventDefault();
      setKeywords((prev) => prev.slice(0, -1));
    }
  };

  const handleKeywordChange = (value: string) => {
    if (value.includes(",")) {
      const parts = value.split(",");
      const remainder = parts.pop() ?? "";
      for (const part of parts) {
        addKeyword(part);
      }
      setKeywordDraft(remainder);
      return;
    }
    setKeywordDraft(value);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!dispositionAction) {
      setDispositionError(true);
      return;
    }

    const pendingKeyword = normalizeKeyword(keywordDraft);
    const finalKeywords = pendingKeyword
      ? Array.from(
          new Set([
            ...keywords,
            ...(keywords.some(
              (k) => k.toLowerCase() === pendingKeyword.toLowerCase()
            )
              ? []
              : [pendingKeyword]),
          ])
        )
      : keywords;

    setIsSaving(true);
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(new Error("Consultation wrap-up timed out"));
        }, SUBMIT_TIMEOUT_MS);
      });
      await Promise.race([
        Promise.resolve(
          onSubmit({
            findingsKeywords: finalKeywords,
            suspectedDiagnosis: suspectedDiagnosis.trim(),
            dispositionAction,
            dispositionNotes: dispositionNotes.trim(),
          })
        ),
        timeoutPromise,
      ]);
    } catch {
      // Parent handles fallback persistence and navigation on timeout/error
    } finally {
      if (timeoutId !== undefined) {
        clearTimeout(timeoutId);
      }
      setIsSaving(false);
    }
  };

  const selectedKeywordSet = new Set(keywords.map((k) => k.toLowerCase()));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="conclude-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-backdrop)] p-3 backdrop-blur-sm sm:p-6"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        className="w-full max-w-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <form
          onSubmit={handleSubmit}
          className="flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-[2px] border border-[var(--border-input)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
        >
          {/* Header */}
          <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--border-hairline)] px-6 py-4">
            <div className="min-w-0">
              <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-primary)]">
                Clinical Wrap-Up // {roleName}
              </div>
              <h2
                id="conclude-modal-title"
                className="mt-1 text-xl font-semibold leading-[1.1] tracking-[-0.03em] text-[var(--text-primary)]"
              >
                Conclude consultation — {patientName}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Record your key findings, working diagnosis, and disposition
                plan before grading. You can resume the interview if you still
                have questions.
              </p>
            </div>

            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              aria-label="Close wrap-up modal"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[2px] border border-[var(--border-input)] bg-transparent text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)] disabled:opacity-45"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-6 py-5">
            {/* Section 1: Clinical Keywords & Suspected Diagnosis */}
            <section className="space-y-4">
              <div className="flex items-baseline justify-between border-b border-[var(--border-hairline)] pb-2">
                <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  01 / Clinical Keywords &amp; Working Diagnosis
                </span>
                <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                  {turnCount} {turnCount === 1 ? "turn" : "turns"}
                </span>
              </div>

              {/* Keyword Chips Input */}
              <div className="space-y-2">
                <label
                  htmlFor="wrapup-keywords-input"
                  className="block font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--text-secondary)]"
                >
                  Clinical Findings &amp; Keywords
                </label>
                <div
                  onClick={() => keywordInputRef.current?.focus()}
                  className="flex min-h-[44px] flex-wrap items-center gap-1.5 rounded-[2px] border border-[var(--border-input)] bg-[var(--bg-canvas)] px-2.5 py-2 transition-colors focus-within:border-[var(--accent-primary)]"
                >
                  {keywords.map((kw) => (
                    <span
                      key={kw}
                      className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--accent-primary)]/45 bg-[var(--accent-primary-soft)] px-2 py-0.5 font-mono text-xs text-[var(--accent-primary)]"
                    >
                      <span>{kw}</span>
                      <button
                        type="button"
                        onClick={() => removeKeyword(kw)}
                        aria-label={`Remove keyword ${kw}`}
                        className="text-[var(--accent-primary)]/80 transition-colors hover:text-[var(--text-primary)]"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                  <input
                    ref={keywordInputRef}
                    id="wrapup-keywords-input"
                    type="text"
                    value={keywordDraft}
                    onChange={(e) => handleKeywordChange(e.target.value)}
                    onKeyDown={handleKeywordKeyDown}
                    placeholder={
                      keywords.length === 0
                        ? 'Type finding and press Enter or "," (e.g. menorrhagia, exertional dyspnea)'
                        : "Add another keyword…"
                    }
                    className="min-w-[180px] flex-1 bg-transparent text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                  />
                </div>

                {/* Discovered-only Quick-Pick Suggestions */}
                {discoveredSuggestions.length > 0 ? (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                      <Sparkles className="h-3 w-3 text-[var(--accent-primary)]" />
                      <span>Quick-pick from your discovered findings</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {discoveredSuggestions.map((suggestion) => {
                        const isSelected = selectedKeywordSet.has(
                          suggestion.toLowerCase()
                        );
                        return (
                          <button
                            key={suggestion}
                            type="button"
                            onClick={() =>
                              isSelected
                                ? removeKeyword(
                                    keywords.find(
                                      (k) =>
                                        k.toLowerCase() ===
                                        suggestion.toLowerCase()
                                    ) ?? suggestion
                                  )
                                : addKeyword(suggestion)
                            }
                            className={cn(
                              "inline-flex items-center gap-1 rounded-[2px] border px-2 py-1 text-left font-mono text-[11px] transition-colors",
                              isSelected
                                ? "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]"
                                : "border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent-primary)]/60 hover:text-[var(--text-primary)]"
                            )}
                          >
                            <Plus
                              className={cn(
                                "h-3 w-3 shrink-0 transition-transform",
                                isSelected && "rotate-45"
                              )}
                            />
                            <span className="max-w-[260px] truncate">
                              {suggestion}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <p className="font-mono text-[10px] text-[var(--text-muted)]">
                    Press Enter or comma to add keywords. Quick-picks appear as
                    findings are elicited in the interview.
                  </p>
                )}
              </div>

              {/* Suspected Diagnosis Input */}
              <div className="space-y-1.5">
                <label
                  htmlFor="wrapup-diagnosis-input"
                  className="block font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--text-secondary)]"
                >
                  Working / Suspected Diagnosis
                </label>
                <input
                  id="wrapup-diagnosis-input"
                  type="text"
                  value={suspectedDiagnosis}
                  onChange={(e) => setSuspectedDiagnosis(e.target.value)}
                  placeholder="e.g. Acute Coronary Syndrome (NSTEMI), Iron Deficiency Anemia…"
                  className="w-full rounded-[2px] border border-[var(--border-input)] bg-[var(--bg-canvas)] px-3 py-2.5 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors focus:border-[var(--accent-primary)] focus:outline-none"
                />
              </div>
            </section>

            {/* Section 2: Patient Disposition & Plan */}
            <section className="space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2">
                <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  02 / Patient Disposition &amp; Plan
                </span>
                <span
                  className={cn(
                    "font-mono text-[10px] uppercase tracking-[0.1em]",
                    dispositionError
                      ? "text-rose-700 dark:text-rose-400"
                      : "text-[var(--text-muted)]"
                  )}
                >
                  {dispositionAction ? "Selected" : "Required"}
                </span>
              </div>

              <div
                role="radiogroup"
                aria-label="Patient disposition"
                aria-required="true"
                className={cn(
                  "grid grid-cols-1 gap-2 sm:grid-cols-2",
                  dispositionError &&
                    "rounded-[2px] ring-1 ring-rose-600/60 dark:ring-rose-500/60"
                )}
              >
                {DISPOSITION_ACTIONS.map((action) => {
                  const selected = dispositionAction === action;
                  return (
                    <button
                      key={action}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => {
                        setDispositionAction(action);
                        setDispositionError(false);
                      }}
                      className={cn(
                        "flex flex-col items-start rounded-[2px] border px-3 py-2.5 text-left transition-colors",
                        selected
                          ? "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--text-primary)]"
                          : "border-[var(--border-input)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--accent-primary)]/60 hover:text-[var(--text-primary)]"
                      )}
                    >
                      <span
                        className={cn(
                          "text-xs font-medium",
                          selected
                            ? "text-[var(--accent-primary)]"
                            : "text-[var(--text-primary)]"
                        )}
                      >
                        {DISPOSITION_ACTION_LABELS[action]}
                      </span>
                      <span className="mt-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                        {DISPOSITION_SHORT_HINTS[action]}
                      </span>
                    </button>
                  );
                })}
              </div>

              {dispositionError && (
                <p
                  role="alert"
                  className="rounded-[2px] border border-rose-600/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/40 dark:text-rose-400"
                >
                  Please select a patient disposition before submitting for
                  grading.
                </p>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="wrapup-disposition-notes"
                  className="block font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--text-secondary)]"
                >
                  Specific Plan / Interventions
                </label>
                <textarea
                  id="wrapup-disposition-notes"
                  rows={2}
                  value={dispositionNotes}
                  onChange={(e) => setDispositionNotes(e.target.value)}
                  placeholder='e.g. "Orthopedics referral -> custom shoe insoles" or "CBC, ferritin & gynecology referral"'
                  className="w-full resize-none rounded-[2px] border border-[var(--border-input)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors focus:border-[var(--accent-primary)] focus:outline-none"
                />
              </div>
            </section>
          </div>

          {/* Footer */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-6 py-3.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saving}
              onClick={onClose}
            >
              Resume consultation
            </Button>
            <div className="flex flex-wrap items-center gap-3">
              {!dispositionAction && (
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  Select a disposition above to submit
                </span>
              )}
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={saving || !dispositionAction}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {saving ? "Grading…" : "Submit & Grade Consultation"}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
