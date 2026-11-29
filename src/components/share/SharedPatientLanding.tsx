"use client";

import Link from "next/link";
import {
  ArrowRight,
  Clock,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  UserCheck,
} from "lucide-react";
import {
  buildStartSharedConsultationHref,
  formatSharedSpecialtyLabel,
  type SharedPatientPreview,
} from "@/lib/shared-patients";
import {
  DesktopFrame,
  DesktopHeader,
  LidarDotMatrix,
  ViewfinderFrame,
  buttonVariants,
} from "@/components/ui";

export interface SharedPatientLandingProps {
  preview: SharedPatientPreview | null;
}

export function SharedPatientLanding({ preview }: SharedPatientLandingProps) {
  if (!preview) {
    return (
      <DesktopFrame label="Shared patient not found">
        <DesktopHeader
          brand="Clinico"
          subtitle="Shared Patient"
          backLabel="Overview"
          backHref="/"
        />
        <main className="flex flex-1 flex-col items-start justify-center px-6 py-16 sm:px-8 lg:px-12">
          <div className="max-w-lg space-y-4 border-l-2 border-[var(--accent-primary)] pl-5">
            <div className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--text-muted)]">
              Shared Blueprint // Unavailable
            </div>
            <h1 className="text-3xl font-semibold leading-[1.05] tracking-[-0.03em] text-[var(--text-primary)]">
              Shared patient link not found.
            </h1>
            <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
              This share link may be invalid or no longer available. You can
              configure and start a new clinical consultation instead.
            </p>
            <div className="pt-2">
              <Link
                href="/configure"
                className={buttonVariants({ variant: "primary", size: "md" })}
              >
                <span>Configure consultation</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </main>
      </DesktopFrame>
    );
  }

  const startHref = buildStartSharedConsultationHref(preview);
  const specialtyLabel = formatSharedSpecialtyLabel(preview.specialty);
  const demographicParts = [
    preview.patientAge !== null ? `${preview.patientAge}y` : null,
    preview.patientSex ?? null,
    preview.intervieweeRelationship &&
    preview.intervieweeRelationship !== "self"
      ? `via ${
          preview.intervieweeName
            ? `${preview.intervieweeName} (${preview.intervieweeRelationship})`
            : preview.intervieweeRelationship
        }`
      : null,
  ].filter(Boolean);

  return (
    <DesktopFrame label="Shared patient preview">
      <DesktopHeader
        brand="Clinico"
        subtitle="Shared Patient"
        backLabel="Overview"
        backHref="/"
        right={
          <Link
            href="/configure"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Configure new
          </Link>
        }
      />

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-5 py-10 sm:px-8 lg:py-14">
        <ViewfinderFrame className="relative overflow-hidden border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] p-6 sm:p-10">
          <LidarDotMatrix variant="grid" />

          <div className="relative z-10 space-y-8">
            {/* Header & Attribution */}
            <header className="space-y-4 border-b border-[var(--border-hairline)] pb-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-[0.14em] text-[var(--accent-primary)]">
                  <span className="h-[5px] w-[5px] rounded-full bg-[var(--accent-primary)]" />
                  <span>Shared Patient Case</span>
                </div>
                {preview.createdByUsername && (
                  <span className="inline-flex items-center gap-1.5 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 font-mono text-xs text-[var(--text-secondary)]">
                    <UserCheck className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                    <span>Shared by @{preview.createdByUsername}</span>
                  </span>
                )}
              </div>

              <div className="space-y-2">
                <h1 className="text-3xl font-semibold leading-[1.05] tracking-[-0.03em] text-[var(--text-primary)] sm:text-4xl">
                  {preview.patientName}
                </h1>
                {demographicParts.length > 0 && (
                  <p className="font-mono text-xs uppercase tracking-[0.08em] text-[var(--text-muted)]">
                    {demographicParts.join(" · ")}
                  </p>
                )}
              </div>
            </header>

            {/* Clinical Brief & Metadata Grid */}
            <section
              aria-label="Patient briefing"
              className="grid grid-cols-1 gap-4 sm:grid-cols-3"
            >
              <div className="border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
                <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  <Stethoscope className="h-3 w-3 text-[var(--accent-primary)]" />
                  <span>Specialty</span>
                </div>
                <div className="mt-1.5 text-sm font-medium text-[var(--text-primary)]">
                  {specialtyLabel}
                </div>
              </div>

              <div className="border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
                <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  <Sparkles className="h-3 w-3 text-[var(--accent-primary)]" />
                  <span>Difficulty</span>
                </div>
                <div className="mt-1.5 font-mono text-sm font-medium tabular-nums text-[var(--accent-primary)]">
                  Lv.{preview.difficulty} / 10
                </div>
              </div>

              <div className="border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
                <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  <Clock className="h-3 w-3 text-[var(--accent-secondary)]" />
                  <span>Personality</span>
                </div>
                <div className="mt-1.5 text-sm font-medium text-[var(--text-primary)]">
                  {preview.personalityLabel}
                </div>
              </div>
            </section>

            {/* Chief Complaint */}
            <section
              aria-label="Chief complaint"
              className="space-y-2 border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5"
            >
              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                Presenting Context
              </div>
              <p className="text-sm leading-relaxed text-[var(--text-primary)]">
                {preview.chiefComplaint}
              </p>
              {preview.setting && (
                <p className="font-mono text-xs text-[var(--text-muted)]">
                  Setting: {preview.setting}
                </p>
              )}
            </section>

            {/* Fresh Start Isolation Notice */}
            <div className="flex items-start gap-3 border-l-2 border-l-[var(--accent-primary)] bg-[var(--bg-canvas)] px-4 py-3 text-xs leading-relaxed text-[var(--text-secondary)]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
              <span>
                You will start a fresh consultation from turn 1 with a 00:00
                timer and 0 discovered findings. Your conversation and grading
                remain completely private to your session.
              </span>
            </div>

            {/* CTA */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border-hairline)] pt-6">
              <Link
                href="/configure"
                className="font-mono text-xs text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
              >
                Or configure your own patient →
              </Link>
              <Link
                href={startHref}
                className={buttonVariants({ variant: "primary", size: "lg" })}
              >
                <span>Start Consultation</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </ViewfinderFrame>
      </main>
    </DesktopFrame>
  );
}
