"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, RotateCcw } from "lucide-react";
import { useResultSession } from "@/hooks/useResultSession";
import { cn } from "@/lib/utils";
import {
  ChatTranscript,
  DesktopFrame,
  DesktopHeader,
  FactSheetPanel,
  LidarDotMatrix,
  ProgressBar,
  TimerBadge,
  ViewfinderFrame,
  buttonVariants,
} from "@/components/ui";

export function DesktopResultsView() {
  const { session, metrics, tier, redoHref } = useResultSession();

  const anamnesisFacts = useMemo(
    () => (session?.patientCase?.facts ?? []).filter((f) => !f.onFile),
    [session?.patientCase?.facts]
  );

  const discoveredFactsCount = useMemo(() => {
    const revealedSet = new Set(session?.revealedFactIds ?? []);
    return anamnesisFacts.filter((f) => revealedSet.has(f.id)).length;
  }, [anamnesisFacts, session?.revealedFactIds]);

  const [reviewTab, setReviewTab] = useState<"facts" | "transcript" | null>(
    null
  );

  const activeTab =
    anamnesisFacts.length > 0 ? (reviewTab ?? "facts") : "transcript";

  if (!session || !metrics || !tier) {
    return (
      <DesktopFrame label="Consultation results summary">
        <DesktopHeader
          brand="Clinico"
          subtitle="Assessment Record"
          backLabel="Overview"
          backHref="/"
        />
        <main className="flex flex-1 flex-col items-start justify-center px-6 py-16 sm:px-8 lg:px-12">
          <div className="max-w-lg space-y-4 border-l-2 border-[var(--accent-primary)] pl-5">
            <div className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--text-muted)]">
              Assessment Archive // Empty
            </div>
            <h1 className="text-3xl font-semibold leading-[1.05] tracking-[-0.03em] text-[var(--text-primary)]">
              No consultation records found.
            </h1>
            <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
              Start a simulated consultation from the configurator to review your
              clinical telemetry and fact-sheet coverage.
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

  const durationMinutes = Math.floor(session.elapsedSeconds / 60);
  const durationSeconds = session.elapsedSeconds % 60;
  const formattedDuration = `${String(durationMinutes).padStart(2, "0")}:${String(durationSeconds).padStart(2, "0")}`;

  return (
    <DesktopFrame label="Consultation results summary">
      <DesktopHeader
        brand="Clinico"
        subtitle="Assessment Record"
        backLabel="Overview"
        backHref="/"
        right={<TimerBadge seconds={session.elapsedSeconds} />}
      />

      <main className="flex w-full flex-1 flex-col gap-14 px-6 py-12 sm:px-8 lg:px-12 lg:py-16">
        {/* Editorial Header */}
        <header className="flex flex-col justify-between gap-6 border-b border-[var(--border-hairline)] pb-8 lg:flex-row lg:items-end">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3 font-mono text-xs uppercase tracking-[0.14em]">
              <span className="inline-flex items-center gap-2 text-[var(--accent-primary)]">
                <span className="h-[5px] w-[5px] rounded-full bg-[var(--accent-primary)]" />
                {tier.label}
              </span>
              <span className="text-[var(--text-muted)]">
                {session.roleName} · Lv.{session.difficulty}
              </span>
            </div>

            <h1 className="text-4xl font-semibold leading-[1.05] tracking-[-0.03em] text-[var(--text-primary)] lg:text-5xl">
              {session.patientName}
            </h1>

            <p className="max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)]">
              {tier.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 lg:shrink-0">
            <Link
              href={redoHref}
              className={buttonVariants({
                variant: "outline",
                size: "lg",
              })}
            >
              <RotateCcw className="h-4 w-4 text-[var(--text-secondary)]" />
              Redo
            </Link>
            <Link
              href="/configure"
              className={buttonVariants({
                variant: "primary",
                size: "lg",
              })}
            >
              <span>New consultation</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </header>

        {/* Hero Telemetry Strip */}
        <section aria-label="Consultation telemetry summary">
          <ViewfinderFrame className="relative overflow-hidden bg-[var(--bg-canvas)] px-8 py-8 lg:px-10 lg:py-10">
            <LidarDotMatrix variant="grid" />

            <div className="relative z-10 grid grid-cols-2 lg:grid-cols-4 [&>*:nth-child(-n+2)]:border-b lg:[&>*:nth-child(-n+2)]:border-b-0 [&>*:nth-child(odd)]:border-r lg:[&>*:not(:last-child)]:border-r [&>*]:border-[var(--border-hairline)]">
              <div className="pb-6 pr-6 lg:pb-0">
                <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  Overall score
                </div>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span className="text-[52px] font-semibold leading-[1.05] tracking-[-0.03em] tabular-nums text-[var(--text-primary)] xl:text-[64px]">
                    {metrics.overallPct}
                  </span>
                  <span className="text-base font-normal text-[var(--text-muted)]">
                    %
                  </span>
                </div>
              </div>

              <div className="pb-6 pl-6 pr-6 lg:pb-0">
                <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  Duration
                </div>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span className="text-[52px] font-semibold leading-[1.05] tracking-[-0.03em] tabular-nums text-[var(--text-primary)] xl:text-[64px]">
                    {formattedDuration}
                  </span>
                  <span className="text-base font-normal text-[var(--text-muted)]">
                    min
                  </span>
                </div>
              </div>

              <div className="pr-6 pt-6 lg:pl-6 lg:pt-0">
                <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  Difficulty
                </div>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span className="text-[52px] font-semibold leading-[1.05] tracking-[-0.03em] tabular-nums text-[var(--text-primary)] xl:text-[64px]">
                    Lv.{session.difficulty}
                  </span>
                  <span className="text-base font-normal text-[var(--text-muted)]">
                    /10
                  </span>
                </div>
              </div>

              <div className="pl-6 pt-6 lg:pt-0">
                {anamnesisFacts.length > 0 ? (
                  <>
                    <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                      Findings
                    </div>
                    <div className="mt-3 flex items-baseline gap-1.5">
                      <span className="text-[52px] font-semibold leading-[1.05] tracking-[-0.03em] tabular-nums text-[var(--text-primary)] xl:text-[64px]">
                        {discoveredFactsCount}/{anamnesisFacts.length}
                      </span>
                      <span className="text-base font-normal text-[var(--text-muted)]">
                        facts
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                      Exchange
                    </div>
                    <div className="mt-3 flex items-baseline gap-1.5">
                      <span className="text-[52px] font-semibold leading-[1.05] tracking-[-0.03em] tabular-nums text-[var(--text-primary)] xl:text-[64px]">
                        {session.messages.length}
                      </span>
                      <span className="text-base font-normal text-[var(--text-muted)]">
                        turns
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>
          </ViewfinderFrame>
        </section>

        {/* Asymmetric 40% / 60% Split: Competency Spec-Rows (Left) + Sharp Session Review Readout (Right) */}
        <section
          aria-label="Clinical competency breakdown and session review"
          className="grid grid-cols-1 gap-12 lg:grid-cols-12"
        >
          {/* Left (40%): Frameless 5-Dimension Clinical Competency Spec-Rows */}
          <div className="space-y-8 lg:col-span-5">
            <div>
              <div className="flex items-baseline justify-between border-b border-[var(--border-hairline)] pb-3">
                <span className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  01 / Clinical Competencies
                </span>
                <Link
                  href="/profile"
                  className="font-mono text-xs text-[var(--text-secondary)] transition-colors hover:text-[var(--accent-primary)]"
                >
                  View in archive →
                </Link>
              </div>

              <div className="divide-y divide-[var(--border-hairline)] border-b border-[var(--border-hairline)]">
                <div className="py-4">
                  <ProgressBar
                    label="History Completeness"
                    percentage={metrics.historyCompletenessPct}
                  />
                </div>
                <div className="py-4">
                  <ProgressBar
                    label="Rapport & Empathy"
                    percentage={metrics.rapportEmpathyPct}
                  />
                </div>
                <div className="py-4">
                  <ProgressBar
                    label="Question Structure"
                    percentage={metrics.questionStructurePct}
                    tone="secondary"
                  />
                </div>
                <div className="py-4">
                  <ProgressBar
                    label="Red Flag Recognition"
                    percentage={metrics.redFlagRecognitionPct}
                  />
                </div>
                <div className="py-4">
                  <ProgressBar
                    label="Next-Step Management"
                    percentage={metrics.nextStepManagementPct}
                    tone="secondary"
                  />
                </div>
              </div>
            </div>

            {session.evaluationSummary && (
              <div className="space-y-3 border-b border-[var(--border-hairline)] pb-6">
                <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  02 / Assessment Note
                </div>
                <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
                  {session.evaluationSummary}
                </p>
              </div>
            )}

            {session.strengths && session.strengths.length > 0 && (
              <div className="space-y-2.5 border-b border-[var(--border-hairline)] pb-6">
                <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  Observed Strengths
                </div>
                <ul className="space-y-1.5">
                  {session.strengths.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2.5 text-[13px] leading-relaxed text-[var(--text-secondary)]"
                    >
                      <span className="mt-2 h-[4px] w-[4px] shrink-0 rounded-full bg-[var(--accent-primary)]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {session.improvements && session.improvements.length > 0 && (
              <div className="space-y-2.5 border-b border-[var(--border-hairline)] pb-6">
                <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  Focus Areas
                </div>
                <ul className="space-y-1.5">
                  {session.improvements.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2.5 text-[13px] leading-relaxed text-[var(--text-secondary)]"
                    >
                      <span className="mt-2 h-[4px] w-[4px] shrink-0 rounded-full bg-[var(--dot-subtle)]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Right (60%): Sharp 0px Session Review Readout */}
          <div className="lg:col-span-7">
            <div className="rounded-none border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] p-7">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
                <div className="flex items-center gap-6">
                  {anamnesisFacts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setReviewTab("facts")}
                      className={cn(
                        "-mb-[17px] border-b-2 pb-4 text-[13px] font-medium transition-colors",
                        activeTab === "facts"
                          ? "border-[var(--accent-secondary)] text-[var(--text-primary)]"
                          : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
                      )}
                    >
                      Fact sheet ({discoveredFactsCount}/{anamnesisFacts.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setReviewTab("transcript")}
                    className={cn(
                      "-mb-[17px] border-b-2 pb-4 text-[13px] font-medium transition-colors",
                      activeTab === "transcript"
                        ? "border-[var(--accent-secondary)] text-[var(--text-primary)]"
                        : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
                    )}
                  >
                    Transcript ({session.messages.length})
                  </button>
                </div>

                <span className="font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]">
                  {session.patientMeta}
                </span>
              </div>

              {activeTab === "facts" && anamnesisFacts.length > 0 ? (
                <FactSheetPanel
                  facts={anamnesisFacts}
                  revealedFactIds={session.revealedFactIds ?? []}
                  revealAll
                />
              ) : (
                <ChatTranscript
                  messages={session.messages}
                  size="md"
                  className="max-h-[520px]"
                />
              )}
            </div>
          </div>
        </section>
      </main>
    </DesktopFrame>
  );
}
