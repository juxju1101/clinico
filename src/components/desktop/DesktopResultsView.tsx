"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  HeartHandshake,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";
import {
  resolveDiscoveredFactIds,
  useResultSession,
} from "@/hooks/useResultSession";
import { formatDispositionAction } from "@/lib/session-evaluation";
import { cn } from "@/lib/utils";
import {
  Button,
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

function formatDomainLabel(domain?: string): string | null {
  switch (domain) {
    case "historyTaking":
      return "History";
    case "redFlagScreening":
      return "Red Flags";
    case "clinicalReasoning":
      return "Reasoning";
    case "communication":
      return "Communication";
    case "emotionalIntelligence":
      return "EQ";
    case "clinicalWrapUp":
      return "Wrap-Up";
    default:
      return domain ?? null;
  }
}

export function DesktopResultsView() {
  const {
    session,
    metrics,
    tier,
    redoHref,
    evaluation,
    isEvaluating,
    evaluationError,
    reEvaluate,
  } = useResultSession();

  const anamnesisFacts = useMemo(
    () => (session?.patientCase?.facts ?? []).filter((f) => !f.onFile),
    [session?.patientCase?.facts]
  );

  const effectiveRevealedFactIds = useMemo(
    () =>
      resolveDiscoveredFactIds(
        anamnesisFacts,
        evaluation?.factCoverage,
        session?.revealedFactIds
      ),
    [anamnesisFacts, evaluation?.factCoverage, session?.revealedFactIds]
  );

  const discoveredFactsCount = effectiveRevealedFactIds.length;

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
  const overallScore = evaluation?.overallScore ?? metrics.overallPct;
  const factCoverage = evaluation?.factCoverage;
  const wrapUpEval = evaluation?.wrapUpEvaluation;
  const eqEval = evaluation?.emotionalIntelligence;
  const doctorWrapUp = session.doctorWrapUp;

  return (
    <DesktopFrame label="Consultation results summary">
      <DesktopHeader
        brand="Clinico"
        subtitle="Assessment Record"
        backLabel="Overview"
        backHref="/"
        right={<TimerBadge seconds={session.elapsedSeconds} />}
      />

      <main className="flex w-full flex-1 flex-col gap-12 px-6 py-10 sm:px-8 lg:px-12 lg:py-14">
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
              {evaluation && (
                <span
                  title="Semantic evaluation engine"
                  className="inline-flex items-center gap-1.5 rounded-none border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-2 py-0.5 font-mono text-[10px] tracking-[0.08em] text-[var(--text-muted)]"
                >
                  <Cpu className="h-3 w-3 text-[var(--accent-secondary)]" />
                  {evaluation.evaluatorModel}
                </span>
              )}
            </div>

            <h1 className="text-4xl font-semibold leading-[1.05] tracking-[-0.03em] text-[var(--text-primary)] lg:text-5xl">
              {session.patientName}
            </h1>

            <p className="max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)]">
              {evaluation?.summary ?? session.evaluationSummary ?? tier.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 lg:shrink-0">
            <Button
              variant="outline"
              size="lg"
              disabled={isEvaluating}
              onClick={() => void reEvaluate()}
            >
              <RefreshCw
                className={cn(
                  "h-4 w-4 text-[var(--text-secondary)]",
                  isEvaluating && "animate-spin"
                )}
              />
              {isEvaluating ? "Evaluating…" : "Re-evaluate"}
            </Button>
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

        {/* LiDAR Semantic Evaluation Loading / Error State */}
        {isEvaluating && (
          <ViewfinderFrame className="relative overflow-hidden border border-[var(--accent-primary)]/40 bg-[var(--bg-surface-elevated)] px-6 py-4">
            <LidarDotMatrix variant="grid" />
            <div className="relative z-10 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <RefreshCw className="h-4 w-4 animate-spin text-[var(--accent-primary)]" />
                <div>
                  <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--accent-primary)]">
                    Semantic Evaluation Active
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                    Scoring consultation transcript against ground-truth clinical
                    findings, red flags, and communication rubric…
                  </p>
                </div>
              </div>
              <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                Scanning
              </span>
            </div>
          </ViewfinderFrame>
        )}

        {evaluationError && !isEvaluating && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-none border border-rose-500/40 bg-[var(--bg-surface-elevated)] px-5 py-3.5 text-xs text-[var(--text-secondary)]">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>Semantic evaluation note: {evaluationError}</span>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void reEvaluate()}
            >
              Retry evaluation
            </Button>
          </div>
        )}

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
                    {overallScore}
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
                  Red Flags
                </div>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span className="text-[52px] font-semibold leading-[1.05] tracking-[-0.03em] tabular-nums text-[var(--text-primary)] xl:text-[64px]">
                    {factCoverage && factCoverage.redFlagsTotal > 0
                      ? `${factCoverage.redFlagsElicited}/${factCoverage.redFlagsTotal}`
                      : `${evaluation?.domainScores.redFlagScreening ?? metrics.redFlagRecognitionPct}%`}
                  </span>
                  <span className="text-base font-normal text-[var(--text-muted)]">
                    {factCoverage && factCoverage.redFlagsTotal > 0
                      ? "caught"
                      : "score"}
                  </span>
                </div>
              </div>

              <div className="pl-6 pt-6 lg:pt-0">
                {factCoverage &&
                factCoverage.elicited.length + factCoverage.missed.length > 0 ? (
                  <>
                    <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                      Fact Coverage
                    </div>
                    <div className="mt-3 flex items-baseline gap-1.5">
                      <span className="text-[52px] font-semibold leading-[1.05] tracking-[-0.03em] tabular-nums text-[var(--text-primary)] xl:text-[64px]">
                        {factCoverage.elicited.length}/
                        {factCoverage.elicited.length +
                          factCoverage.missed.length}
                      </span>
                      <span className="text-base font-normal text-[var(--text-muted)]">
                        facts
                      </span>
                    </div>
                  </>
                ) : anamnesisFacts.length > 0 ? (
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

        {/* Clinical Wrap-Up & Disposition Assessment + Emotional Intelligence (EQ) */}
        {(doctorWrapUp || wrapUpEval || eqEval) && (
          <section
            aria-label="Clinical wrap-up and emotional intelligence assessment"
            className="grid grid-cols-1 gap-5 lg:grid-cols-2"
          >
            {/* Card 1: Clinical Wrap-Up & Disposition Assessment */}
            {(doctorWrapUp || wrapUpEval) && (
              <ViewfinderFrame className="flex flex-col border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-6 py-4">
                  <div className="flex items-center gap-2.5">
                    <ClipboardCheck className="h-4 w-4 text-[var(--accent-primary)]" />
                    <h2 className="text-base font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                      Clinical Wrap-Up &amp; Disposition
                    </h2>
                  </div>
                  {wrapUpEval?.prematureClosure.wasPremature && (
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-[2px] border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em]",
                        wrapUpEval.prematureClosure.severity === "critical"
                          ? "border-rose-500/60 bg-rose-500/10 text-rose-400"
                          : "border-amber-500/60 bg-amber-500/10 text-amber-400"
                      )}
                    >
                      <AlertTriangle className="h-3 w-3" />
                      Premature Closure ({wrapUpEval.prematureClosure.severity})
                    </span>
                  )}
                </div>

                <div className="flex-1 space-y-5 px-6 py-5">
                  {wrapUpEval?.prematureClosure.wasPremature && (
                    <div
                      role="alert"
                      className={cn(
                        "rounded-[2px] border-l-2 px-3.5 py-2.5 text-xs leading-relaxed",
                        wrapUpEval.prematureClosure.severity === "critical"
                          ? "border-l-rose-500 bg-rose-500/10 text-rose-200"
                          : "border-l-amber-500 bg-amber-500/10 text-[var(--text-secondary)]"
                      )}
                    >
                      <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-primary)]">
                        Premature Closure Alert
                      </div>
                      <p className="mt-1">
                        {wrapUpEval.prematureClosure.explanation}
                      </p>
                    </div>
                  )}

                  {doctorWrapUp && (
                    <div className="space-y-3 border-b border-[var(--border-hairline)] pb-4">
                      <div>
                        <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                          Suspected Diagnosis
                        </div>
                        <div className="mt-1 text-[13px] font-medium text-[var(--text-primary)]">
                          {doctorWrapUp.suspectedDiagnosis || (
                            <span className="text-[var(--text-muted)]">
                              Not specified
                            </span>
                          )}
                        </div>
                      </div>

                      {doctorWrapUp.findingsKeywords.length > 0 && (
                        <div>
                          <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                            Submitted Findings &amp; Keywords
                          </div>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {doctorWrapUp.findingsKeywords.map((kw, idx) => (
                              <span
                                key={`${kw}-${idx}`}
                                className="rounded-[2px] border border-[var(--border-input)] bg-[var(--bg-surface-elevated)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]"
                              >
                                {kw}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      <div>
                        <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                          Disposition &amp; Plan
                        </div>
                        <div className="mt-1 text-[13px] font-medium text-[var(--text-primary)]">
                          {formatDispositionAction(
                            doctorWrapUp.dispositionAction
                          )}
                        </div>
                        {doctorWrapUp.dispositionNotes && (
                          <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                            {doctorWrapUp.dispositionNotes}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {wrapUpEval && (
                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <ProgressBar
                          label="Diagnosis Accuracy"
                          percentage={wrapUpEval.diagnosisScore}
                          size="sm"
                        />
                        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                          {wrapUpEval.diagnosisFeedback}
                        </p>
                      </div>

                      <div className="space-y-1.5">
                        <ProgressBar
                          label="Disposition Appropriateness"
                          percentage={wrapUpEval.dispositionScore}
                          tone="secondary"
                          size="sm"
                        />
                        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                          {wrapUpEval.dispositionFeedback}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </ViewfinderFrame>
            )}

            {/* Card 2: Emotional Intelligence (EQ) & Bedside Manner */}
            {eqEval && (
              <ViewfinderFrame className="flex flex-col border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
                <div className="flex items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-6 py-4">
                  <div className="flex items-center gap-2.5">
                    <HeartHandshake className="h-4 w-4 text-[var(--accent-primary)]" />
                    <h2 className="text-base font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                      Emotional Intelligence (EQ) &amp; Bedside Manner
                    </h2>
                  </div>
                  <span className="font-mono text-sm font-semibold tabular-nums text-[var(--accent-primary)]">
                    {eqEval.score}%
                  </span>
                </div>

                <div className="flex-1 space-y-5 px-6 py-5">
                  <div className="space-y-3 border-b border-[var(--border-hairline)] pb-4">
                    <ProgressBar
                      label="Empathy & Validation"
                      percentage={eqEval.empathyAndValidation}
                      size="sm"
                    />
                    <ProgressBar
                      label="Active Listening & Pacing"
                      percentage={eqEval.activeListeningAndPacing}
                      tone="secondary"
                      size="sm"
                    />
                    <ProgressBar
                      label="Patient-Centered Language"
                      percentage={eqEval.patientCenteredLanguage}
                      size="sm"
                    />
                  </div>

                  {eqEval.highlights.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--accent-primary)]">
                        Bedside Highlights
                      </div>
                      <ul className="space-y-1.5">
                        {eqEval.highlights.map((item, idx) => (
                          <li
                            key={`eq-h-${idx}`}
                            className="flex items-start gap-2 text-xs leading-relaxed text-[var(--text-secondary)]"
                          >
                            <span className="mt-1.5 h-[4px] w-[4px] shrink-0 rounded-full bg-[var(--accent-primary)]" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {eqEval.growthAreas.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                        EQ Growth Areas
                      </div>
                      <ul className="space-y-1.5">
                        {eqEval.growthAreas.map((item, idx) => (
                          <li
                            key={`eq-g-${idx}`}
                            className="flex items-start gap-2 text-xs leading-relaxed text-[var(--text-secondary)]"
                          >
                            <span className="mt-1.5 h-[4px] w-[4px] shrink-0 rounded-full bg-[var(--accent-secondary)]" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </ViewfinderFrame>
            )}
          </section>
        )}

        {/* Demonstrated Skills vs Skills to Work On (2 Scannable LiDAR Cards) */}
        {evaluation && (
          <section
            aria-label="Semantic skills feedback"
            className="grid grid-cols-1 gap-5 lg:grid-cols-2"
          >
            {/* Card 1: Demonstrated Skills */}
            <ViewfinderFrame className="flex flex-col border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
              <div className="flex items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-6 py-4">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-[var(--accent-primary)]" />
                  <h2 className="text-base font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                    Demonstrated Skills
                  </h2>
                </div>
                <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                  {evaluation.skillsDemonstrated.length} observed
                </span>
              </div>

              <div className="flex-1 divide-y divide-[var(--border-hairline)] px-6 py-2">
                {evaluation.skillsDemonstrated.length === 0 ? (
                  <p className="py-5 text-[13px] leading-relaxed text-[var(--text-muted)]">
                    No concrete clinical skills were demonstrated in this
                    transcript yet. Try asking structured HPI and red-flag
                    questions.
                  </p>
                ) : (
                  evaluation.skillsDemonstrated.map((item, idx) => {
                    const domainTag = formatDomainLabel(item.domain);
                    return (
                      <div key={`${item.skill}-${idx}`} className="space-y-1.5 py-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[13px] font-medium text-[var(--text-primary)]">
                            {item.skill}
                          </span>
                          {domainTag && (
                            <span className="rounded-none border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--accent-primary)]">
                              {domainTag}
                            </span>
                          )}
                        </div>
                        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                          {item.evidence}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>
            </ViewfinderFrame>

            {/* Card 2: Skills to Work On */}
            <ViewfinderFrame className="flex flex-col border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
              <div className="flex items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-6 py-4">
                <div className="flex items-center gap-2.5">
                  <ShieldAlert className="h-4 w-4 text-[var(--accent-secondary)]" />
                  <h2 className="text-base font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                    Skills to Work On
                  </h2>
                </div>
                <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                  {evaluation.skillsToWorkOn.length} focus
                </span>
              </div>

              <div className="flex-1 divide-y divide-[var(--border-hairline)] px-6 py-2">
                {evaluation.skillsToWorkOn.length === 0 ? (
                  <p className="py-5 text-[13px] leading-relaxed text-[var(--text-muted)]">
                    No major clinical gaps identified in this consultation.
                  </p>
                ) : (
                  evaluation.skillsToWorkOn.map((item, idx) => (
                    <div key={`${item.skill}-${idx}`} className="space-y-1.5 py-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[13px] font-medium text-[var(--text-primary)]">
                          {item.skill}
                        </span>
                        {item.priority && (
                          <span
                            className={cn(
                              "rounded-none border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em]",
                              item.priority === "high"
                                ? "border-rose-500/50 text-rose-400"
                                : item.priority === "medium"
                                  ? "border-[var(--accent-secondary)]/50 text-[var(--accent-secondary)]"
                                  : "border-[var(--border-hairline)] text-[var(--text-muted)]"
                            )}
                          >
                            {item.priority}
                          </span>
                        )}
                      </div>
                      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                        {item.recommendation}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </ViewfinderFrame>
          </section>
        )}

        {/* Asymmetric 40% / 60% Split: 4-Domain Competencies & Coverage (Left) + Sharp Session Review Readout (Right) */}
        <section
          aria-label="Clinical competency breakdown and session review"
          className="grid grid-cols-1 gap-12 lg:grid-cols-12"
        >
          {/* Left (40%): Domain Scores + Fact & Red-Flag Coverage */}
          <div className="space-y-8 lg:col-span-5">
            <div>
              <div className="flex items-baseline justify-between border-b border-[var(--border-hairline)] pb-3">
                <span className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  01 / Clinical Domains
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
                    label="History Taking"
                    percentage={
                      evaluation?.domainScores.historyTaking ??
                      metrics.historyCompletenessPct
                    }
                  />
                </div>
                <div className="py-4">
                  <ProgressBar
                    label="Red-Flag Screening"
                    percentage={
                      evaluation?.domainScores.redFlagScreening ??
                      metrics.redFlagRecognitionPct
                    }
                  />
                </div>
                <div className="py-4">
                  <ProgressBar
                    label="Clinical Reasoning"
                    percentage={
                      evaluation?.domainScores.clinicalReasoning ??
                      metrics.nextStepManagementPct
                    }
                    tone="secondary"
                  />
                </div>
                <div className="py-4">
                  <ProgressBar
                    label="Communication"
                    percentage={
                      evaluation?.domainScores.communication ??
                      metrics.rapportEmpathyPct
                    }
                  />
                </div>
              </div>
            </div>

            {factCoverage &&
              (factCoverage.elicited.length > 0 ||
                factCoverage.missed.length > 0) && (
                <div className="space-y-4 border-b border-[var(--border-hairline)] pb-6">
                  <div className="flex items-baseline justify-between">
                    <span className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                      02 / Fact & Red-Flag Coverage
                    </span>
                    <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                      {factCoverage.redFlagsElicited}/
                      {factCoverage.redFlagsTotal} red flags
                    </span>
                  </div>

                  {factCoverage.elicited.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--accent-primary)]">
                        Elicited ({factCoverage.elicited.length})
                      </div>
                      <ul className="space-y-1.5">
                        {factCoverage.elicited.map((item, idx) => (
                          <li
                            key={`${item.id ?? item.label}-${idx}`}
                            className="flex items-start gap-2 text-xs leading-relaxed text-[var(--text-secondary)]"
                          >
                            <span className="mt-1.5 h-[4px] w-[4px] shrink-0 rounded-full bg-[var(--accent-primary)]" />
                            <span>
                              {item.label}
                              {item.isRedFlag && (
                                <span className="ml-1.5 font-mono text-[10px] uppercase text-[var(--accent-primary)]">
                                  [Red Flag]
                                </span>
                              )}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {factCoverage.missed.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                        Missed ({factCoverage.missed.length})
                      </div>
                      <ul className="space-y-1.5">
                        {factCoverage.missed.map((item, idx) => (
                          <li
                            key={`${item.id ?? item.label}-${idx}`}
                            className="flex items-start gap-2 text-xs leading-relaxed text-[var(--text-secondary)]"
                          >
                            <span
                              className={cn(
                                "mt-1.5 h-[4px] w-[4px] shrink-0 rounded-full",
                                item.isRedFlag
                                  ? "bg-rose-400"
                                  : "bg-[var(--dot-subtle)]"
                              )}
                            />
                            <span>
                              {item.label}
                              {item.isRedFlag && (
                                <span className="ml-1.5 font-mono text-[10px] uppercase text-rose-400">
                                  [Red Flag]
                                </span>
                              )}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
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
                  revealedFactIds={effectiveRevealedFactIds}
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
