"use client";

import { useEffect } from "react";
import { ExternalLink, X } from "lucide-react";
import type { PatientProfile } from "@/lib/clinical-presets";
import { resolveIcd10Diagnosis } from "@/lib/icd10";
import type { FactItem } from "@/types/patient";
import { Button } from "./Button";
import { FactSheetPanel } from "./FactSheetPanel";

/**
 * Combines `chart.ageSex` with any non-redundant segments from `profile.patientMeta`
 * (e.g., occupation or caregiver info) so age and sex are never duplicated.
 */
export function formatChartDemographics(
  ageSex: string,
  patientMeta?: string
): string {
  const base = ageSex.trim();
  if (!patientMeta) return base;

  const baseParts = base
    .split("·")
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
  const baseHasAge = baseParts.some((part) => /^\d+\s*y(?:rs?)?$/.test(part));
  const baseHasSex = baseParts.some((part) =>
    /^(female|male|non-binary|intersex)$/.test(part)
  );

  const extraParts = patientMeta
    .split("·")
    .map((part) => part.trim())
    .filter((part) => {
      if (!part) return false;
      const lower = part.toLowerCase();
      if (baseParts.includes(lower)) return false;
      if (baseHasAge && /^\d+\s*y(?:rs?)?$/.test(lower)) return false;
      if (baseHasSex && /^(female|male|non-binary|intersex)$/.test(lower)) {
        return false;
      }
      return true;
    });

  return extraParts.length > 0 ? `${base} · ${extraParts.join(" · ")}` : base;
}

export interface PatientChartModalProps {
  open: boolean;
  onClose: () => void;
  profile: PatientProfile;
  difficulty?: number;
  facts?: FactItem[];
  revealedFactIds?: string[];
  /** Live mode hides undiscovered facts (Fog of War); review mode reveals all. */
  mode?: "live" | "review";
  revealAll?: boolean;
}

export function PatientChartModal({
  open,
  onClose,
  profile,
  difficulty,
  facts,
  revealedFactIds,
  mode = "live",
  revealAll = false,
}: PatientChartModalProps) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const { chart } = profile;
  const demographicsSubtitle = formatChartDemographics(
    chart.ageSex,
    profile.patientMeta
  );

  const onFileFacts = (facts ?? []).filter((f) => f.onFile);
  const anamnesisFacts = (facts ?? []).filter((f) => !f.onFile);
  const showAllFacts = revealAll || mode === "review";
  const revealedSet = new Set(revealedFactIds ?? []);
  const discoveredAnamnesisCount = anamnesisFacts.filter((f) =>
    revealedSet.has(f.id)
  ).length;

  const trimmedComplaint = chart.chiefComplaint.trim();
  const trimmedTriageNote = chart.triageNote.trim();
  const showTriageNote =
    Boolean(trimmedTriageNote) &&
    trimmedTriageNote.toLowerCase() !== trimmedComplaint.toLowerCase();

  const vitalsList = [
    { label: "BP", value: chart.vitals.bp },
    { label: "HR", value: chart.vitals.hr },
    { label: "RR", value: chart.vitals.rr },
    { label: "TEMP", value: chart.vitals.temp },
    { label: "SPO2", value: chart.vitals.spo2 },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Patient chart for ${profile.patientName}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-backdrop)] p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-none border border-[var(--border-input)] bg-[var(--bg-canvas)] text-[var(--text-primary)]">
          {/* EHR Sheet Header */}
          <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--border-hairline)] px-6 py-4">
            <div className="min-w-0">
              <div className="font-mono text-xs uppercase tracking-[0.12em] tabular-nums text-[var(--text-muted)]">
                {chart.recordId}
                {typeof difficulty === "number" ? ` · LV.${difficulty}` : ""}
              </div>
              <h2 className="mt-1 text-2xl font-medium leading-[1.05] tracking-[-0.035em] text-[var(--text-primary)]">
                {profile.patientName}
              </h2>
              <p className="mt-1 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                {demographicsSubtitle}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close patient chart"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border-input)] bg-transparent text-[var(--text-secondary)] transition-colors hover:border-[var(--border-bracket)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Scrollable Specification Body */}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {/* Section 01: On-File Medical History */}
            <div className="border-b border-[var(--border-hairline)]">
              <div className="flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-6 py-2.5">
                <h3 className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-primary)]">
                  01 // On-File Medical History
                </h3>
                <span className="font-mono text-xs text-[var(--text-muted)]">
                  {chart.setting}
                </span>
              </div>

              {/* Past Medical History at the very top of the scrollable body */}
              <section
                aria-label="Past medical history"
                className="grid grid-cols-1 gap-2 border-b border-[var(--border-hairline)] px-6 py-4 sm:grid-cols-12 sm:gap-6"
              >
                <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)] sm:col-span-4">
                  Past Medical History
                </div>
                <div className="sm:col-span-8">
                  {chart.priorHistory.length > 0 ? (
                    <ul className="space-y-2">
                      {chart.priorHistory.map((entry) => {
                        const icd = resolveIcd10Diagnosis(entry);
                        return (
                          <li
                            key={entry}
                            className="flex flex-wrap items-center justify-between gap-2 text-[13px] leading-relaxed text-[var(--text-primary)]"
                          >
                            <span>{entry}</span>
                            {icd && (
                              <span className="inline-flex shrink-0 items-center gap-1.5">
                                <span
                                  title={icd.label}
                                  className="inline-flex items-center rounded-full border border-[var(--accent-primary)]/35 bg-[var(--accent-primary-soft)] px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-[var(--accent-primary)]"
                                >
                                  {icd.code}
                                </span>
                                <a
                                  href={icd.wikipediaUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`Wikipedia article for ${icd.label}`}
                                  className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--border-hairline)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-secondary)] hover:text-[var(--accent-secondary)]"
                                >
                                  <span>Wiki</span>
                                  <ExternalLink className="h-2.5 w-2.5" />
                                </a>
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="text-[13px] text-[var(--text-muted)]">
                      None on file
                    </p>
                  )}
                </div>
              </section>

              {/* Intake Vitals Spec-Table */}
              <section
                aria-label="Vital signs"
                className="grid grid-cols-2 border-b border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] sm:grid-cols-5 [&>*]:border-[var(--border-hairline)] [&>*:nth-child(odd)]:border-r [&>*:nth-child(n+3)]:border-t sm:[&>*]:border-t-0 sm:[&>*:not(:last-child)]:border-r"
              >
                {vitalsList.map((item, idx) => (
                  <div
                    key={item.label}
                    className={
                      idx === vitalsList.length - 1
                        ? "col-span-2 !border-r-0 px-4 py-3 sm:col-span-1"
                        : "px-4 py-3"
                    }
                  >
                    <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                      {item.label}
                    </div>
                    <div className="mt-1 font-mono text-[13px] font-normal tabular-nums text-[var(--text-primary)]">
                      {item.value}
                    </div>
                  </div>
                ))}
              </section>

              {/* Hairline On-File Spec-Rows */}
              <div className="divide-y divide-[var(--border-hairline)] px-6">
                <section
                  aria-label="Chief complaint"
                  className="grid grid-cols-1 gap-2 py-4 sm:grid-cols-12 sm:gap-6"
                >
                  <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)] sm:col-span-4">
                    Chief Complaint
                  </div>
                  <div className="space-y-1 sm:col-span-8">
                    <div className="text-[13px] font-medium text-[var(--text-primary)]">
                      {chart.chiefComplaint}
                    </div>
                    {showTriageNote && (
                      <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
                        {trimmedTriageNote}
                      </p>
                    )}
                  </div>
                </section>

                <section
                  aria-label="Medications on file"
                  className="grid grid-cols-1 gap-2 py-4 sm:grid-cols-12 sm:gap-6"
                >
                  <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)] sm:col-span-4">
                    Medications on File
                  </div>
                  <div className="sm:col-span-8">
                    {chart.medicationsOnFile.length > 0 ? (
                      <ul className="space-y-1.5">
                        {chart.medicationsOnFile.map((med) => (
                          <li
                            key={med}
                            className="text-[13px] leading-relaxed text-[var(--text-secondary)]"
                          >
                            {med}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[13px] text-[var(--text-muted)]">
                        None on file
                      </p>
                    )}
                  </div>
                </section>

                <section
                  aria-label="Allergies"
                  className="grid grid-cols-1 gap-2 py-4 sm:grid-cols-12 sm:gap-6"
                >
                  <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)] sm:col-span-4">
                    Allergies
                  </div>
                  <p className="text-[13px] leading-relaxed text-[var(--text-primary)] sm:col-span-8">
                    {chart.allergies.trim() ? (
                      chart.allergies
                    ) : (
                      <span className="text-[var(--text-muted)]">
                        None on file
                      </span>
                    )}
                  </p>
                </section>

                {onFileFacts.length > 0 && (
                  <section
                    aria-label="Additional EHR baseline notes"
                    className="grid grid-cols-1 gap-2 py-4 sm:grid-cols-12 sm:gap-6"
                  >
                    <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)] sm:col-span-4">
                      EHR Baseline Notes
                    </div>
                    <ul className="space-y-1.5 sm:col-span-8">
                      {onFileFacts.map((fact) => (
                        <li
                          key={fact.id}
                          className="text-[13px] leading-relaxed text-[var(--text-secondary)]"
                        >
                          {fact.label}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            </div>

            {/* Section 02: Interrogation Findings (Fog of War) */}
            {anamnesisFacts.length > 0 && (
              <section aria-label="Interrogation findings">
                <div className="flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-6 py-2.5">
                  <h3 className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-primary)]">
                    02 // Interrogation Findings
                  </h3>
                  <div className="flex items-center gap-3 font-mono text-xs">
                    <span className="tabular-nums text-[var(--accent-primary)]">
                      {discoveredAnamnesisCount}/{anamnesisFacts.length} discovered
                    </span>
                    <span className="text-[var(--text-muted)]">
                      {showAllFacts
                        ? "Post-consultation review"
                        : "Live consultation"}
                    </span>
                  </div>
                </div>
                <div className="px-6 py-3">
                  <FactSheetPanel
                    facts={anamnesisFacts}
                    revealedFactIds={revealedFactIds ?? []}
                    revealAll={showAllFacts}
                    hideHeader
                    defaultCollapsed
                  />
                </div>
              </section>
            )}
          </div>

          {/* Footer */}
          <div className="flex shrink-0 items-center justify-between border-t border-[var(--border-hairline)] px-6 py-3.5">
            <span className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
              {profile.roleName}
            </span>
            <Button variant="primary" size="sm" onClick={onClose}>
              Close chart
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
