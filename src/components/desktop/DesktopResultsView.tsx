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
  LogIn,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldAlert,
  UserPlus,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { SharePatientModal } from "@/components/share/SharePatientModal";
import {
  resolveDiscoveredFactIds,
  useResultSession,
} from "@/hooks/useResultSession";
import { useSharePatient } from "@/hooks/useSharePatient";
import { formatDispositionAction } from "@/lib/session-evaluation";
import { buildLoadedCaseBlueprintFromSession } from "@/lib/shared-patients";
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

export type DesktopResultsContentProps = Omit<
  ReturnType<typeof useResultSession>,
  "isAuthLoading"
> & {
  isAuthLoading?: boolean;
};

export function DesktopResultsView() {
  const state = useResultSession();
  return <DesktopResultsContent {...state} />;
}

export function DesktopResultsContent({
  session,
  metrics,
  tier,
  redoHref,
  evaluation,
  isEvaluating,
  evaluationError,
  isAuthLoading: isResultAuthLoading,
  reEvaluate,
}: DesktopResultsContentProps) {
  const { user, isLoading: isAuthContextLoading, openAuthModal } = useAuth();
  const isAuthLoading = isResultAuthLoading ?? isAuthContextLoading;
  const {
    isSharing,
    isModalOpen: isShareModalOpen,
    shareResult,
    shareError,
    sharePatient,
    closeModal: closeShareModal,
  } = useSharePatient();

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
    if (isAuthLoading) {
      return (
        <DesktopFrame label="Consultation results summary">
          <DesktopHeader
            brand="Clinico"
            subtitle="Assessment Record"
            backLabel="Overview"
            backHref="/"
          />
          <main className="flex flex-1 items-center justify-center px-6 py-16">
            <div className="flex items-center gap-3 font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
              <RefreshCw className="h-4 w-4 animate-spin text-[var(--accent-primary)]" />
              <span>Loading assessment record…</span>
            </div>
          </main>
        </DesktopFrame>
      );
    }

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
  const showEvaluationSkeleton =
    isEvaluating ||
    (session.status === "completed" &&
      !evaluation &&
      session.evaluationStatus !== "failed" &&
      !evaluationError &&
      session.messages.length > 0);
  const overallScore = evaluation?.overallScore ?? metrics.overallPct;
  const factCoverage = evaluation?.factCoverage;
  const wrapUpEval = evaluation?.wrapUpEvaluation;
  const eqEval = evaluation?.emotionalIntelligence;
  const doctorWrapUp = session.doctorWrapUp;
  const currentSession = session;

  function handleShareSessionPatient() {
    const blueprint =
      currentSession.patientCase ??
      buildLoadedCaseBlueprintFromSession(currentSession);
    void sharePatient({
      ...(blueprint ? { loadedCase: blueprint } : {}),
      roleId: currentSession.roleId,
      caseKey: currentSession.caseKey,
      caseId: currentSession.caseId,
      personalityId: currentSession.personalityId,
    });
  }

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
        {!isAuthLoading && !user && (
          <div className="flex flex-wrap items-center justify-between gap-3 border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-4 py-3">
            <span className="text-xs text-[var(--text-secondary)]">
              Guest session —{" "}
              <span className="text-[var(--text-muted)]">
                not saved to an account. Sign up or log in to keep this grading.
              </span>
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => openAuthModal("login")}
              >
                <LogIn className="h-3.5 w-3.5" />
                Log In
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => openAuthModal("signup")}
              >
                <UserPlus className="h-3.5 w-3.5" />
                Sign Up to Save
              </Button>
            </div>
          </div>
        )}
        {/* Editorial Header */}
        <header className="flex flex-col justify-between gap-6 border-b border-[var(--border-hairline)] pb-8 lg:flex-row lg:items-end">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3 font-mono text-xs uppercase tracking-[0.14em]">
              <span className="inline-flex items-center gap-2 text-[var(--accent-primary)]">
                <span className="h-[5px] w-[5px] rounded-full bg-[var(--accent-primary)]" />
                {showEvaluationSkeleton ? "Evaluating" : tier.label}
              </span>
              <span className="text-[var(--text-muted)]">
                {session.roleName} · Lv.{session.difficulty}
              </span>
              {!showEvaluationSkeleton && evaluation && (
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
              {showEvaluationSkeleton
                ? "Evaluating clinical performance..."
                : (evaluation?.summary ?? session.evaluationSummary ?? tier.subtitle)}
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
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={isSharing}
              onClick={handleShareSessionPatient}
            >
              <Share2 className="h-4 w-4 text-[var(--accent-primary)]" />
              {isSharing ? "Sharing…" : "Share patient"}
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
        {showEvaluationSkeleton && (
          <ViewfinderFrame className="relative overflow-hidden border border-[var(--accent-primary)]/40 bg-[var(--bg-surface-elevated)] px-6 py-4">
            <LidarDotMatrix variant="grid" />
            <div
              data-testid="results-evaluation-skeleton"
              className="relative z-10 flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3">
                <RefreshCw className="h-4 w-4 animate-spin text-[var(--accent-primary)]" />
                <div>
                  <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--accent-primary)]">
                    Evaluating clinical performance...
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

        {evaluationError && !showEvaluationSkeleton && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-none border border-rose-600/40 bg-[var(--bg-surface-elevated)] px-5 py-3.5 text-xs text-[var(--text-secondary)] dark:border-rose-500/40">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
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
                {showEvaluationSkeleton ? (
                  <div className="mt-3 flex items-center gap-2">
                    <div
                      aria-hidden="true"
                      className="h-14 w-28 animate-pulse bg-[var(--bg-surface-elevated)]"
                    />
                  </div>
                ) : (
                  <div className="mt-3 flex items-baseline gap-1.5">
                    <span className="text-[52px] font-semibold leading-[1.05] tracking-[-0.03em] tabular-nums text-[var(--text-primary)] xl:text-[64px]">
                      {overallScore}
                    </span>
                    <span className="text-base font-normal text-[var(--text-muted)]">
                      %
                    </span>
                  </div>
                )}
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
                {showEvaluationSkeleton ? (
                  <div className="mt-3 flex items-center gap-2">
                    <div
                      aria-hidden="true"
                      className="h-14 w-24 animate-pulse bg-[var(--bg-surface-elevated)]"
                    />
                  </div>
                ) : (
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
                )}
              </div>

              <div className="pl-6 pt-6 lg:pt-0">
                {showEvaluationSkeleton ? (
                  <>
                    <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                      Fact Coverage
                    </div>
                    <div className="mt-3 flex items-center gap-2">
                      <div
                        aria-hidden="true"
                        className="h-14 w-24 animate-pulse bg-[var(--bg-surface-elevated)]"
                      />
                    </div>
                  </>
                ) : factCoverage &&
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

        {/* 4-Column Evaluation Breakdown Row */}
        {!showEvaluationSkeleton &&
          (doctorWrapUp || wrapUpEval || eqEval || evaluation) && (
          <section
            aria-label="Evaluation breakdown"
            className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4"
          >
            {/* Card 1: Clinical Wrap-Up & Disposition */}
            {(doctorWrapUp || wrapUpEval) && (
              <ViewfinderFrame className="flex flex-col border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <ClipboardCheck className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
                    <h2 className="truncate text-sm font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                      Clinical Wrap-Up &amp; Disposition
                    </h2>
                  </div>
                  {wrapUpEval?.prematureClosure.wasPremature && (
                    <span
                      className={cn(
                        "inline-flex shrink-0 items-center gap-1 rounded-[2px] border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.06em]",
                        wrapUpEval.prematureClosure.severity === "critical"
                          ? "border-rose-600/50 bg-rose-500/10 text-rose-800 dark:border-rose-500/60 dark:text-rose-400"
                          : "border-amber-600/50 bg-amber-500/10 text-amber-800 dark:border-amber-500/60 dark:text-amber-400"
                      )}
                    >
                      <AlertTriangle className="h-2.5 w-2.5" />
                      Premature ({wrapUpEval.prematureClosure.severity})
                    </span>
                  )}
                </div>

                <div className="flex-1 space-y-3 px-4 py-3.5">
                  {wrapUpEval?.prematureClosure.wasPremature && (
                    <div
                      role="alert"
                      title={wrapUpEval.prematureClosure.explanation}
                      className={cn(
                        "rounded-[2px] border-l-2 px-2.5 py-2 text-[11px] leading-snug",
                        wrapUpEval.prematureClosure.severity === "critical"
                          ? "border-l-rose-600 bg-rose-500/10 text-rose-950 dark:border-l-rose-500 dark:text-rose-200"
                          : "border-l-amber-600 bg-amber-500/10 text-amber-950 dark:border-l-amber-500 dark:text-[var(--text-secondary)]"
                      )}
                    >
                      <div className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--text-primary)]">
                        Premature Closure Alert
                      </div>
                      <p className="mt-0.5 line-clamp-3">
                        {wrapUpEval.prematureClosure.explanation}
                      </p>
                    </div>
                  )}

                  {doctorWrapUp && (
                    <div className="space-y-2 border-b border-[var(--border-hairline)] pb-2.5">
                      <div>
                        <div className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                          Suspected Diagnosis
                        </div>
                        <div className="mt-0.5 line-clamp-2 text-xs font-medium text-[var(--text-primary)]">
                          {doctorWrapUp.suspectedDiagnosis || (
                            <span className="text-[var(--text-muted)]">
                              Not specified
                            </span>
                          )}
                        </div>
                      </div>

                      {doctorWrapUp.findingsKeywords.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {doctorWrapUp.findingsKeywords
                            .slice(0, 4)
                            .map((kw, idx) => (
                              <span
                                key={`${kw}-${idx}`}
                                className="rounded-[2px] border border-[var(--border-input)] bg-[var(--bg-surface-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]"
                              >
                                {kw}
                              </span>
                            ))}
                        </div>
                      )}

                      <div>
                        <div className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                          Disposition &amp; Plan
                        </div>
                        <div className="mt-0.5 text-xs font-medium text-[var(--text-primary)]">
                          {formatDispositionAction(
                            doctorWrapUp.dispositionAction
                          )}
                        </div>
                        {doctorWrapUp.dispositionNotes && (
                          <p
                            title={doctorWrapUp.dispositionNotes}
                            className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-[var(--text-secondary)]"
                          >
                            {doctorWrapUp.dispositionNotes}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {wrapUpEval && (
                    <div className="space-y-2.5">
                      <div className="space-y-1">
                        <ProgressBar
                          label="Diagnosis Accuracy"
                          percentage={wrapUpEval.diagnosisScore}
                          size="sm"
                        />
                        <p
                          title={wrapUpEval.diagnosisFeedback}
                          className="line-clamp-2 text-[11px] leading-snug text-[var(--text-secondary)]"
                        >
                          {wrapUpEval.diagnosisFeedback}
                        </p>
                      </div>

                      <div className="space-y-1">
                        <ProgressBar
                          label="Disposition Appropriateness"
                          percentage={wrapUpEval.dispositionScore}
                          tone="secondary"
                          size="sm"
                        />
                        <p
                          title={wrapUpEval.dispositionFeedback}
                          className="line-clamp-2 text-[11px] leading-snug text-[var(--text-secondary)]"
                        >
                          {wrapUpEval.dispositionFeedback}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </ViewfinderFrame>
            )}

            {/* Card 2: Emotional Intelligence (EQ) */}
            {eqEval && (
              <ViewfinderFrame className="flex flex-col border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <HeartHandshake className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
                    <h2 className="truncate text-sm font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                      Emotional Intelligence (EQ)
                    </h2>
                  </div>
                  <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-[var(--accent-primary)]">
                    {eqEval.score}%
                  </span>
                </div>

                <div className="flex-1 space-y-3 px-4 py-3.5">
                  <div className="space-y-2 border-b border-[var(--border-hairline)] pb-2.5">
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
                    <div className="space-y-1">
                      <div className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--accent-primary)]">
                        Bedside Highlights
                      </div>
                      <ul className="space-y-1">
                        {eqEval.highlights.map((item, idx) => (
                          <li
                            key={`eq-h-${idx}`}
                            title={item}
                            className="flex items-start gap-1.5 text-[11px] leading-snug text-[var(--text-secondary)]"
                          >
                            <span className="mt-1.5 h-[4px] w-[4px] shrink-0 rounded-full bg-[var(--accent-primary)]" />
                            <span className="line-clamp-2">{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {eqEval.growthAreas.length > 0 && (
                    <div className="space-y-1">
                      <div className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                        EQ Growth Areas
                      </div>
                      <ul className="space-y-1">
                        {eqEval.growthAreas.map((item, idx) => (
                          <li
                            key={`eq-g-${idx}`}
                            title={item}
                            className="flex items-start gap-1.5 text-[11px] leading-snug text-[var(--text-secondary)]"
                          >
                            <span className="mt-1.5 h-[4px] w-[4px] shrink-0 rounded-full bg-[var(--accent-secondary)]" />
                            <span className="line-clamp-2">{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </ViewfinderFrame>
            )}

            {/* Card 3: Demonstrated Skills */}
            {evaluation && (
              <ViewfinderFrame className="flex flex-col border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
                    <h2 className="truncate text-sm font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                      Demonstrated Skills
                    </h2>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                    {evaluation.skillsDemonstrated.length} observed
                  </span>
                </div>

                <div className="max-h-[360px] flex-1 divide-y divide-[var(--border-hairline)] overflow-y-auto px-4 py-1">
                  {evaluation.skillsDemonstrated.length === 0 ? (
                    <p className="py-3 text-xs leading-relaxed text-[var(--text-muted)]">
                      No concrete clinical skills demonstrated yet. Try
                      structured HPI and red-flag questions.
                    </p>
                  ) : (
                    evaluation.skillsDemonstrated.map((item, idx) => {
                      const domainTag = formatDomainLabel(item.domain);
                      return (
                        <div
                          key={`${item.skill}-${idx}`}
                          className="space-y-1 py-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="text-xs font-medium text-[var(--text-primary)]">
                              {item.skill}
                            </span>
                            {domainTag && (
                              <span className="rounded-none border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.06em] text-[var(--accent-primary)]">
                                {domainTag}
                              </span>
                            )}
                          </div>
                          <p
                            title={item.evidence}
                            className="line-clamp-2 text-[11px] leading-snug text-[var(--text-secondary)]"
                          >
                            {item.evidence}
                          </p>
                        </div>
                      );
                    })
                  )}
                </div>
              </ViewfinderFrame>
            )}

            {/* Card 4: Skills to Work On */}
            {evaluation && (
              <ViewfinderFrame className="flex flex-col border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[var(--accent-secondary)]" />
                    <h2 className="truncate text-sm font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                      Skills to Work On
                    </h2>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                    {evaluation.skillsToWorkOn.length} focus
                  </span>
                </div>

                <div className="max-h-[360px] flex-1 divide-y divide-[var(--border-hairline)] overflow-y-auto px-4 py-1">
                  {evaluation.skillsToWorkOn.length === 0 ? (
                    <p className="py-3 text-xs leading-relaxed text-[var(--text-muted)]">
                      No major clinical gaps identified in this consultation.
                    </p>
                  ) : (
                    evaluation.skillsToWorkOn.map((item, idx) => (
                      <div
                        key={`${item.skill}-${idx}`}
                        className="space-y-1 py-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-xs font-medium text-[var(--text-primary)]">
                            {item.skill}
                          </span>
                          {item.priority && (
                            <span
                              className={cn(
                                "rounded-none border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.06em]",
                                item.priority === "high"
                                  ? "border-rose-600/50 text-rose-700 dark:border-rose-500/50 dark:text-rose-400"
                                  : item.priority === "medium"
                                    ? "border-[var(--accent-secondary)]/50 text-[var(--accent-secondary)]"
                                    : "border-[var(--border-hairline)] text-[var(--text-muted)]"
                              )}
                            >
                              {item.priority}
                            </span>
                          )}
                        </div>
                        <p
                          title={item.recommendation}
                          className="line-clamp-2 text-[11px] leading-snug text-[var(--text-secondary)]"
                        >
                          {item.recommendation}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </ViewfinderFrame>
            )}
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
                {user ? (
                  <Link
                    href="/profile"
                    className="font-mono text-xs text-[var(--text-secondary)] transition-colors hover:text-[var(--accent-primary)]"
                  >
                    View in archive →
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => openAuthModal("login")}
                    className="font-mono text-xs text-[var(--text-secondary)] transition-colors hover:text-[var(--accent-primary)]"
                  >
                    View in archive →
                  </button>
                )}
              </div>

              <div className="divide-y divide-[var(--border-hairline)] border-b border-[var(--border-hairline)]">
                {showEvaluationSkeleton ? (
                  [
                    "History Taking",
                    "Red-Flag Screening",
                    "Clinical Reasoning",
                    "Communication",
                  ].map((label) => (
                    <div key={label} className="space-y-2 py-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-[var(--text-secondary)]">
                          {label}
                        </span>
                        <span
                          aria-hidden="true"
                          className="h-3 w-10 animate-pulse bg-[var(--bg-surface-elevated)]"
                        />
                      </div>
                      <div
                        aria-hidden="true"
                        className="h-1.5 w-full animate-pulse bg-[var(--bg-surface-elevated)]"
                      />
                    </div>
                  ))
                ) : (
                  <>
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
                  </>
                )}
              </div>
            </div>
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
                      {showEvaluationSkeleton
                        ? "Fact sheet"
                        : `Fact sheet (${discoveredFactsCount}/${anamnesisFacts.length})`}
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
                showEvaluationSkeleton ? (
                  <div className="space-y-3 py-2">
                    {[1, 2, 3, 4].map((n) => (
                      <div
                        key={n}
                        aria-hidden="true"
                        className="h-12 w-full animate-pulse bg-[var(--bg-canvas)]"
                      />
                    ))}
                  </div>
                ) : (
                  <FactSheetPanel
                    facts={anamnesisFacts}
                    revealedFactIds={effectiveRevealedFactIds}
                    revealAll
                    defaultCollapsed
                  />
                )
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

      <SharePatientModal
        open={isShareModalOpen}
        onClose={closeShareModal}
        shareResult={shareResult}
        isLoading={isSharing}
        error={shareError}
      />
    </DesktopFrame>
  );
}
