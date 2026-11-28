"use client";

import { useEffect } from "react";
import { X } from "lucide-react";
import type { PatientProfile } from "@/lib/clinical-presets";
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
          <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--border-hairline)] px-6 py-5">
            <div className="min-w-0">
              <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                EHR SPECIFICATION // {chart.recordId}
                {typeof difficulty === "number" ? ` · LV.${difficulty}` : ""}
              </div>
              <h2 className="mt-1.5 text-2xl font-medium leading-[1.05] tracking-[-0.035em] text-[var(--text-primary)]">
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
            {/* Top Intake Vitals Spec-Table */}
            <section
              aria-label="Vital signs"
              className="grid grid-cols-2 border-b border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] sm:grid-cols-5 [&>*]:border-[var(--border-hairline)] [&>*:nth-child(odd)]:border-r [&>*:nth-child(n+3)]:border-t sm:[&>*]:border-t-0 sm:[&>*:not(:last-child)]:border-r"
            >
              {vitalsList.map((item, idx) => (
                <div
                  key={item.label}
                  className={
                    idx === vitalsList.length - 1
                      ? "col-span-2 !border-r-0 px-4 py-3.5 sm:col-span-1"
                      : "px-4 py-3.5"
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

            {/* Hairline Intake Spec-Rows */}
            <div className="divide-y divide-[var(--border-hairline)] border-b border-[var(--border-hairline)] px-6">
              <div className="grid grid-cols-1 gap-2 py-4 sm:grid-cols-12 sm:gap-6">
                <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)] sm:col-span-4">
                  Setting &amp; Complaint
                </div>
                <div className="space-y-1 sm:col-span-8">
                  <div className="text-[13px] font-medium text-[var(--text-primary)]">
                    {chart.chiefComplaint}
                  </div>
                  <div className="font-mono text-xs text-[var(--text-muted)]">
                    {chart.setting}
                  </div>
                  <p className="pt-1 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                    {chart.triageNote}
                  </p>
                </div>
              </div>

              <section
                aria-label="Allergies"
                className="grid grid-cols-1 gap-2 py-4 sm:grid-cols-12 sm:gap-6"
              >
                <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)] sm:col-span-4">
                  Allergies
                </div>
                <p className="text-[13px] leading-relaxed text-[var(--text-primary)] sm:col-span-8">
                  {chart.allergies}
                </p>
              </section>

              <section
                aria-label="Prior history on file"
                className="grid grid-cols-1 gap-2 py-4 sm:grid-cols-12 sm:gap-6"
              >
                <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)] sm:col-span-4">
                  Prior Medical History
                </div>
                <ul className="space-y-1.5 sm:col-span-8">
                  {chart.priorHistory.map((entry) => (
                    <li
                      key={entry}
                      className="flex items-start gap-2.5 text-[13px] leading-relaxed text-[var(--text-secondary)]"
                    >
                      <span className="mt-2 h-[3px] w-[3px] shrink-0 rounded-full bg-[var(--text-muted)]" />
                      <span>{entry}</span>
                    </li>
                  ))}
                </ul>
              </section>

              <section
                aria-label="Medications on file"
                className="grid grid-cols-1 gap-2 py-4 sm:grid-cols-12 sm:gap-6"
              >
                <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)] sm:col-span-4">
                  Medications on File
                </div>
                <ul className="space-y-1.5 sm:col-span-8">
                  {chart.medicationsOnFile.map((med) => (
                    <li
                      key={med}
                      className="flex items-start gap-2.5 text-[13px] leading-relaxed text-[var(--text-secondary)]"
                    >
                      <span className="mt-2 h-[3px] w-[3px] shrink-0 rounded-full bg-[var(--text-muted)]" />
                      <span>{med}</span>
                    </li>
                  ))}
                </ul>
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
                        className="flex items-start gap-2.5 text-[13px] leading-relaxed text-[var(--text-secondary)]"
                      >
                        <span className="mt-2 h-[3px] w-[3px] shrink-0 rounded-full bg-[var(--text-muted)]" />
                        <span>{fact.label}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>

            {/* Section 2: Collapsible Anamnesis Domain Rows (Fog of War) */}
            {anamnesisFacts.length > 0 && (
              <div className="space-y-3 px-6 py-5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    Anamnesis Domains
                  </span>
                  <span className="font-mono text-xs text-[var(--text-muted)]">
                    {showAllFacts
                      ? "Post-consultation review"
                      : "Live consultation"}
                  </span>
                </div>
                <FactSheetPanel
                  facts={anamnesisFacts}
                  revealedFactIds={revealedFactIds ?? []}
                  revealAll={showAllFacts}
                />
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex shrink-0 items-center justify-between border-t border-[var(--border-hairline)] px-6 py-3.5">
            <span className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
              {profile.roleName} · Intake Specification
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
