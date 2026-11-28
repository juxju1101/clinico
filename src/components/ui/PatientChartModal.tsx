"use client";

import { useEffect } from "react";
import {
  AlertTriangle,
  ClipboardList,
  FileText,
  HeartPulse,
  Pill,
  ShieldCheck,
  Stethoscope,
  X,
} from "lucide-react";
import type { PatientProfile } from "@/lib/clinical-presets";
import type { FactItem } from "@/types/patient";
import { Button } from "./Button";
import { FactSheetPanel } from "./FactSheetPanel";
import { Panel } from "./Panel";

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
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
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
    { label: "Temp", value: chart.vitals.temp },
    { label: "SpO₂", value: chart.vitals.spo2 },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Patient chart for ${profile.patientName}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <Panel
          variant="elevated"
          className="flex max-h-[88dvh] w-full flex-col overflow-hidden border-border-strong shadow-panel"
        >
          {/* Chart Header */}
          <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/40 bg-primary/10 text-primary">
                <FileText className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-secondary">
                    Patient Chart
                  </span>
                  <span className="rounded border border-border bg-surface-muted px-1.5 py-0.5 font-mono text-[10px] text-muted">
                    {chart.recordId}
                  </span>
                  {typeof difficulty === "number" && (
                    <span className="rounded border border-primary/40 bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-foreground dark:text-primary">
                      Lv.{difficulty}
                    </span>
                  )}
                </div>
                <h2 className="mt-0.5 text-lg font-semibold tracking-tight text-foreground">
                  {profile.patientName}
                </h2>
                <p className="text-xs text-muted">{demographicsSubtitle}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close patient chart"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-muted transition-colors hover:border-primary hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Scrollable Clinical Sections */}
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4 sm:px-6">
            {/* Section 1: EHR Intake / Insurance Card Data ("On File at Triage") */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-secondary">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>EHR Intake · On File at Triage</span>
                </div>
                <span className="rounded border border-border bg-surface-muted px-1.5 py-0.5 font-mono text-[10px] text-muted">
                  Triage &amp; Insurance Card
                </span>
              </div>

              {/* Setting & Chief Complaint */}
              <div className="rounded-xl border border-border bg-surface-muted/50 p-3.5">
                <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-secondary">
                  <Stethoscope className="h-3.5 w-3.5" />
                  <span>{chart.setting}</span>
                </div>
                <p className="mt-1.5 text-xs font-semibold text-foreground sm:text-sm">
                  Chief Complaint: {chart.chiefComplaint}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  {chart.triageNote}
                </p>
              </div>

              {/* Vital Signs */}
              <section aria-label="Vital signs" className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <HeartPulse className="h-3.5 w-3.5 text-primary" />
                  <span>Vital Signs (Triage)</span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {vitalsList.map((item) => (
                    <div
                      key={item.label}
                      className="rounded-xl border border-border bg-surface px-3 py-2.5 shadow-subtle"
                    >
                      <div className="font-mono text-[10px] uppercase tracking-wider text-muted">
                        {item.label}
                      </div>
                      <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-foreground">
                        {item.value}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Allergies */}
              <section
                aria-label="Allergies"
                className="flex items-start gap-2.5 rounded-xl border border-secondary/35 bg-secondary/5 p-3.5"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-secondary" />
                <div>
                  <div className="text-xs font-semibold text-foreground">
                    Allergies
                  </div>
                  <p className="mt-0.5 text-xs text-muted">{chart.allergies}</p>
                </div>
              </section>

              {/* Prior History & Medications on File */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <section
                  aria-label="Prior history on file"
                  className="rounded-xl border border-border bg-surface p-3.5 shadow-subtle"
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <ClipboardList className="h-3.5 w-3.5 text-primary" />
                    <span>Prior Medical History</span>
                  </div>
                  <ul className="mt-2 space-y-1.5">
                    {chart.priorHistory.map((entry) => (
                      <li
                        key={entry}
                        className="flex items-start gap-2 text-xs leading-relaxed text-muted"
                      >
                        <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-primary" />
                        <span>{entry}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                <section
                  aria-label="Medications on file"
                  className="rounded-xl border border-border bg-surface p-3.5 shadow-subtle"
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <Pill className="h-3.5 w-3.5 text-secondary" />
                    <span>Medications on File</span>
                  </div>
                  <ul className="mt-2 space-y-1.5">
                    {chart.medicationsOnFile.map((med) => (
                      <li
                        key={med}
                        className="flex items-start gap-2 text-xs leading-relaxed text-muted"
                      >
                        <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-secondary" />
                        <span>{med}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>

              {onFileFacts.length > 0 && (
                <section
                  aria-label="Additional EHR baseline notes"
                  className="rounded-xl border border-border bg-surface p-3.5 shadow-subtle"
                >
                  <div className="text-xs font-semibold text-foreground">
                    EHR Baseline Notes
                  </div>
                  <ul className="mt-2 space-y-1.5">
                    {onFileFacts.map((fact) => (
                      <li
                        key={fact.id}
                        className="flex items-start gap-2 text-xs leading-relaxed text-muted"
                      >
                        <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-primary" />
                        <span>{fact.label}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>

            {/* Section 2: Anamnesis Findings to Discover (Fog of War) */}
            {anamnesisFacts.length > 0 && (
              <div className="space-y-3 border-t border-border pt-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                    Anamnesis Findings to Discover
                  </span>
                  <span className="font-mono text-[10px] text-muted">
                    {showAllFacts ? "Post-consultation review" : "Live consultation"}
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
          <div className="flex items-center justify-between border-t border-border px-5 py-3 sm:px-6">
            <span className="font-mono text-[10px] text-muted">
              {profile.roleName} · EHR Intake Record
            </span>
            <Button variant="primary" size="sm" onClick={onClose}>
              Close Chart
            </Button>
          </div>
        </Panel>
      </div>
    </div>
  );
}
