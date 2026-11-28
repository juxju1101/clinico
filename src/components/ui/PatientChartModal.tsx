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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0E11]/85 p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-none border border-white/[0.14] bg-[#11151A] text-[#F3F5F7]">
          {/* Chart Header */}
          <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] px-5 py-4 sm:px-6">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[2px] border border-white/[0.12] bg-[#0B0E11] text-[#9BA3AE]">
                <FileText className="h-4 w-4" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#9BA3AE]">
                    Patient Chart
                  </span>
                  <span className="rounded-[2px] border border-white/[0.1] bg-[#0B0E11] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-[#646D78]">
                    {chart.recordId}
                  </span>
                  {typeof difficulty === "number" && (
                    <span className="rounded-[2px] border border-white/[0.12] bg-[#0B0E11] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-[#F3F5F7]">
                      Lv.{difficulty}
                    </span>
                  )}
                </div>
                <h2 className="mt-1 text-base font-medium tracking-tight text-[#F3F5F7]">
                  {profile.patientName}
                </h2>
                <p className="text-xs text-[#646D78]">{demographicsSubtitle}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close patient chart"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/[0.14] bg-transparent text-[#9BA3AE] transition-colors hover:border-white/[0.3] hover:text-[#F3F5F7]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Scrollable Clinical Sections */}
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4 sm:px-6">
            {/* Section 1: EHR Intake ("On File at Triage") */}
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
                <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[#9BA3AE]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#646D78]" />
                  <span>EHR Intake · On File at Triage</span>
                </div>
                <span className="font-mono text-[10px] text-[#646D78]">
                  Triage &amp; Insurance
                </span>
              </div>

              {/* Setting & Chief Complaint */}
              <div className="rounded-none border border-white/[0.08] bg-[#0B0E11] p-3.5">
                <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#646D78]">
                  <Stethoscope className="h-3.5 w-3.5" />
                  <span>{chart.setting}</span>
                </div>
                <p className="mt-1.5 text-xs font-medium text-[#F3F5F7] sm:text-sm">
                  Chief Complaint: {chart.chiefComplaint}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#9BA3AE]">
                  {chart.triageNote}
                </p>
              </div>

              {/* Vital Signs */}
              <section aria-label="Vital signs" className="space-y-2">
                <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#9BA3AE]">
                  <HeartPulse className="h-3.5 w-3.5 text-[#646D78]" />
                  <span>Vital Signs (Triage)</span>
                </div>
                <div className="grid grid-cols-2 divide-y divide-white/[0.08] border border-white/[0.08] bg-[#0B0E11] sm:grid-cols-5 sm:divide-x sm:divide-y-0">
                  {vitalsList.map((item) => (
                    <div key={item.label} className="px-3 py-2.5">
                      <div className="font-mono text-[10px] uppercase tracking-wider text-[#646D78]">
                        {item.label}
                      </div>
                      <div className="mt-0.5 font-mono text-xs font-medium tabular-nums text-[#F3F5F7]">
                        {item.value}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Allergies */}
              <section
                aria-label="Allergies"
                className="flex items-start gap-2.5 rounded-none border border-white/[0.08] bg-[#0B0E11] p-3.5"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#9BA3AE]" />
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#9BA3AE]">
                    Allergies
                  </div>
                  <p className="mt-0.5 text-xs text-[#F3F5F7]">
                    {chart.allergies}
                  </p>
                </div>
              </section>

              {/* Prior History & Medications on File */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <section
                  aria-label="Prior history on file"
                  className="rounded-none border border-white/[0.08] bg-[#0B0E11] p-3.5"
                >
                  <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#9BA3AE]">
                    <ClipboardList className="h-3.5 w-3.5 text-[#646D78]" />
                    <span>Prior Medical History</span>
                  </div>
                  <ul className="mt-2 space-y-1.5">
                    {chart.priorHistory.map((entry) => (
                      <li
                        key={entry}
                        className="flex items-start gap-2 text-xs leading-relaxed text-[#9BA3AE]"
                      >
                        <span className="mt-1.5 h-[3px] w-[3px] shrink-0 rounded-full bg-[#646D78]" />
                        <span>{entry}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                <section
                  aria-label="Medications on file"
                  className="rounded-none border border-white/[0.08] bg-[#0B0E11] p-3.5"
                >
                  <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#9BA3AE]">
                    <Pill className="h-3.5 w-3.5 text-[#646D78]" />
                    <span>Medications on File</span>
                  </div>
                  <ul className="mt-2 space-y-1.5">
                    {chart.medicationsOnFile.map((med) => (
                      <li
                        key={med}
                        className="flex items-start gap-2 text-xs leading-relaxed text-[#9BA3AE]"
                      >
                        <span className="mt-1.5 h-[3px] w-[3px] shrink-0 rounded-full bg-[#646D78]" />
                        <span>{med}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>

              {onFileFacts.length > 0 && (
                <section
                  aria-label="Additional EHR baseline notes"
                  className="rounded-none border border-white/[0.08] bg-[#0B0E11] p-3.5"
                >
                  <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#9BA3AE]">
                    EHR Baseline Notes
                  </div>
                  <ul className="mt-2 space-y-1.5">
                    {onFileFacts.map((fact) => (
                      <li
                        key={fact.id}
                        className="flex items-start gap-2 text-xs leading-relaxed text-[#9BA3AE]"
                      >
                        <span className="mt-1.5 h-[3px] w-[3px] shrink-0 rounded-full bg-[#646D78]" />
                        <span>{fact.label}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>

            {/* Section 2: Anamnesis Findings to Discover (Fog of War) */}
            {anamnesisFacts.length > 0 && (
              <div className="space-y-3 border-t border-white/[0.08] pt-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#9BA3AE]">
                    Anamnesis Findings to Discover
                  </span>
                  <span className="font-mono text-[10px] text-[#646D78]">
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
          <div className="flex items-center justify-between border-t border-white/[0.08] px-5 py-3 sm:px-6">
            <span className="font-mono text-[10px] text-[#646D78]">
              {profile.roleName} · EHR Intake Record
            </span>
            <Button variant="primary" size="sm" onClick={onClose}>
              Close Chart
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
