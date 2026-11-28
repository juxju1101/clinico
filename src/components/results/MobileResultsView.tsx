"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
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
  FactSheetPanel,
  LidarDotMatrix,
  MobileFrame,
  MobileFrameFooter,
  MobileFrameHeader,
  ProgressBar,
  TimerBadge,
  ViewfinderFrame,
  buttonVariants,
} from "@/components/ui";

export interface MobileResultsExpandedSections {
  wrapUp?: boolean;
  eq?: boolean;
  demonstrated?: boolean;
  toWorkOn?: boolean;
  review?: boolean;
}

export type MobileResultsContentProps = Omit<
  ReturnType<typeof useResultSession>,
  "isAuthLoading"
> & {
  isAuthLoading?: boolean;
  defaultExpandedSections?: MobileResultsExpandedSections;
};

interface MobileAccordionCardProps {
  icon: ReactNode;
  title: string;
  headerBadge?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}

function MobileAccordionCard({
  icon,
  title,
  headerBadge,
  defaultOpen = false,
  children,
}: MobileAccordionCardProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  return (
    <ViewfinderFrame className="border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-[var(--bg-surface-hover)]"
      >
        <div className="flex min-w-0 items-center gap-2">
          {icon}
          <h2 className="truncate text-sm font-semibold text-[var(--text-primary)]">
            {title}
          </h2>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {headerBadge}
          <ChevronDown
            className={cn(
              "h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-200",
              isOpen && "rotate-180"
            )}
          />
        </div>
      </button>

      {isOpen && (
        <div className="border-t border-[var(--border-hairline)]">{children}</div>
      )}
    </ViewfinderFrame>
  );
}

export function MobileResultsView() {
  const state = useResultSession();
  return <MobileResultsContent {...state} />;
}

export function MobileResultsContent({
  session,
  metrics,
  tier,
  redoHref,
  evaluation,
  isEvaluating,
  evaluationError,
  isAuthLoading: isResultAuthLoading,
  reEvaluate,
  defaultExpandedSections,
}: MobileResultsContentProps) {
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
  const [isReviewOpen, setIsReviewOpen] = useState(
    defaultExpandedSections?.review ?? false
  );
  const activeTab =
    anamnesisFacts.length > 0 ? (reviewTab ?? "facts") : "transcript";

  if (!session || !metrics || !tier) {
    if (isAuthLoading) {
      return (
        <MobileFrame label="Consultation results">
          <MobileFrameHeader
            backLabel="Overview"
            backHref="/"
            center={
              <span className="text-xs font-normal text-[var(--text-primary)]">
                Assessment Record
              </span>
            }
          />
          <div className="flex flex-1 items-center justify-center px-5 py-12">
            <div className="flex items-center gap-2.5 font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-[var(--accent-primary)]" />
              <span>Loading assessment record…</span>
            </div>
          </div>
        </MobileFrame>
      );
    }

    return (
      <MobileFrame label="Consultation results">
        <MobileFrameHeader
          backLabel="Overview"
          backHref="/"
          center={
            <span className="text-xs font-normal text-[var(--text-primary)]">
              Assessment Record
            </span>
          }
        />
        <div className="flex flex-1 flex-col justify-center px-5 py-10">
          <div className="space-y-3 border-l-2 border-[var(--accent-primary)] pl-4">
            <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
              Archive Empty
            </div>
            <h1 className="text-xl font-medium leading-[1.05] tracking-[-0.035em] text-[var(--text-primary)]">
              No consultation records found.
            </h1>
            <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
              Start a consultation from the configurator to review telemetry and
              anamnesis coverage.
            </p>
          </div>
        </div>
        <MobileFrameFooter>
          <Link
            href="/configure"
            className={buttonVariants({
              variant: "primary",
              size: "md",
              className: "w-full",
            })}
          >
            <span>Configure consultation</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </MobileFrameFooter>
      </MobileFrame>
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
    <MobileFrame label="Consultation results">
      <MobileFrameHeader
        backLabel="Overview"
        backHref="/"
        center={
          <span className="text-xs font-normal text-[var(--text-primary)]">
            Assessment Record
          </span>
        }
        right={<TimerBadge seconds={session.elapsedSeconds} />}
      />

      <div className="flex-1 space-y-6 overflow-y-auto px-5 py-6">
        {!isAuthLoading && !user && (
          <div className="flex flex-col gap-2 border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-3.5 py-2.5">
            <span className="text-[11px] text-[var(--text-secondary)]">
              Guest session — not saved to an account.
            </span>
            <div className="grid grid-cols-2 gap-2">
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
                Sign Up
              </Button>
            </div>
          </div>
        )}
        {/* Editorial Header */}
        <header className="space-y-2 border-b border-[var(--border-hairline)] pb-5">
          <div className="flex items-center justify-between gap-2 font-mono text-xs uppercase tracking-[0.12em]">
            <span className="inline-flex items-center gap-1.5 text-[var(--accent-primary)]">
              <span className="h-[5px] w-[5px] rounded-full bg-[var(--accent-primary)]" />
              {showEvaluationSkeleton ? "Evaluating" : tier.label}
            </span>
            <span className="tabular-nums text-[var(--text-muted)]">
              {session.roleName} · Lv.{session.difficulty}
            </span>
          </div>

          <h1 className="text-2xl font-medium leading-[1.05] tracking-[-0.035em] text-[var(--text-primary)]">
            {session.patientName}
          </h1>
          <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
            {showEvaluationSkeleton
              ? "Evaluating clinical performance..."
              : (evaluation?.summary ?? session.evaluationSummary ?? tier.subtitle)}
          </p>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {!showEvaluationSkeleton && evaluation ? (
              <span className="inline-flex items-center gap-1.5 rounded-none border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-2 py-0.5 font-mono text-[10px] tracking-[0.06em] text-[var(--text-muted)]">
                <Cpu className="h-3 w-3 text-[var(--accent-secondary)]" />
                {evaluation.evaluatorModel}
              </span>
            ) : (
              <span />
            )}

            <Button
              variant="outline"
              size="sm"
              disabled={isEvaluating}
              onClick={() => void reEvaluate()}
            >
              <RefreshCw
                className={cn(
                  "h-3 w-3 text-[var(--text-secondary)]",
                  isEvaluating && "animate-spin"
                )}
              />
              {isEvaluating ? "Evaluating…" : "Re-evaluate"}
            </Button>
          </div>
        </header>

        {/* Loading / Error Banner */}
        {showEvaluationSkeleton && (
          <ViewfinderFrame className="relative overflow-hidden border border-[var(--accent-primary)]/40 bg-[var(--bg-surface-elevated)] px-4 py-3.5">
            <LidarDotMatrix variant="grid" />
            <div
              data-testid="results-evaluation-skeleton"
              className="relative z-10 flex items-start gap-2.5"
            >
              <RefreshCw className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-[var(--accent-primary)]" />
              <div>
                <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--accent-primary)]">
                  Evaluating clinical performance...
                </div>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Scoring transcript against clinical findings and red flags…
                </p>
              </div>
            </div>
          </ViewfinderFrame>
        )}

        {evaluationError && !showEvaluationSkeleton && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-none border border-rose-600/40 bg-[var(--bg-surface-elevated)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)] dark:border-rose-500/40">
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
              {evaluationError}
            </span>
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
        <ViewfinderFrame className="relative overflow-hidden bg-[var(--bg-canvas)] px-4 py-5">
          <LidarDotMatrix variant="grid" />

          <div className="relative z-10 grid grid-cols-2 [&>*:nth-child(-n+2)]:border-b [&>*:nth-child(odd)]:border-r [&>*]:border-[var(--border-hairline)]">
            <div className="pb-4 pr-3">
              <div className="font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]">
                Overall score
              </div>
              {showEvaluationSkeleton ? (
                <div className="mt-1.5">
                  <div
                    aria-hidden="true"
                    className="h-9 w-20 animate-pulse bg-[var(--bg-surface-elevated)]"
                  />
                </div>
              ) : (
                <div className="mt-1.5 flex items-baseline gap-1">
                  <span className="text-4xl font-medium leading-[1.05] tracking-[-0.035em] tabular-nums text-[var(--text-primary)]">
                    {overallScore}
                  </span>
                  <span className="text-xs text-[var(--text-muted)]">%</span>
                </div>
              )}
            </div>

            <div className="pb-4 pl-3">
              <div className="font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]">
                Duration
              </div>
              <div className="mt-1.5 flex items-baseline gap-1">
                <span className="text-4xl font-medium leading-[1.05] tracking-[-0.035em] tabular-nums text-[var(--text-primary)]">
                  {formattedDuration}
                </span>
                <span className="text-xs text-[var(--text-muted)]">min</span>
              </div>
            </div>

            <div className="pr-3 pt-4">
              <div className="font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]">
                Red Flags
              </div>
              {showEvaluationSkeleton ? (
                <div className="mt-1.5">
                  <div
                    aria-hidden="true"
                    className="h-9 w-16 animate-pulse bg-[var(--bg-surface-elevated)]"
                  />
                </div>
              ) : (
                <div className="mt-1.5 flex items-baseline gap-1">
                  <span className="text-4xl font-medium leading-[1.05] tracking-[-0.035em] tabular-nums text-[var(--text-primary)]">
                    {factCoverage && factCoverage.redFlagsTotal > 0
                      ? `${factCoverage.redFlagsElicited}/${factCoverage.redFlagsTotal}`
                      : `${evaluation?.domainScores.redFlagScreening ?? metrics.redFlagRecognitionPct}%`}
                  </span>
                </div>
              )}
            </div>

            <div className="pl-3 pt-4">
              {showEvaluationSkeleton ? (
                <>
                  <div className="font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]">
                    Coverage
                  </div>
                  <div className="mt-1.5">
                    <div
                      aria-hidden="true"
                      className="h-9 w-16 animate-pulse bg-[var(--bg-surface-elevated)]"
                    />
                  </div>
                </>
              ) : factCoverage &&
              factCoverage.elicited.length + factCoverage.missed.length > 0 ? (
                <>
                  <div className="font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]">
                    Coverage
                  </div>
                  <div className="mt-1.5 flex items-baseline gap-1">
                    <span className="text-4xl font-medium leading-[1.05] tracking-[-0.035em] tabular-nums text-[var(--text-primary)]">
                      {factCoverage.elicited.length}/
                      {factCoverage.elicited.length + factCoverage.missed.length}
                    </span>
                    <span className="text-xs text-[var(--text-muted)]">facts</span>
                  </div>
                </>
              ) : (
                <>
                  <div className="font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]">
                    Exchange
                  </div>
                  <div className="mt-1.5 flex items-baseline gap-1">
                    <span className="text-4xl font-medium leading-[1.05] tracking-[-0.035em] tabular-nums text-[var(--text-primary)]">
                      {session.messages.length}
                    </span>
                    <span className="text-xs text-[var(--text-muted)]">turns</span>
                  </div>
                </>
              )}
            </div>
          </div>
        </ViewfinderFrame>

        {/* 4-Domain Semantic Competencies */}
        <section aria-label="Clinical domains">
          <div className="flex items-baseline justify-between border-b border-[var(--border-hairline)] pb-2">
            <span className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
              01 / Clinical Domains
            </span>
            {user ? (
              <Link
                href="/profile"
                className="font-mono text-xs text-[var(--text-secondary)] hover:text-[var(--accent-primary)]"
              >
                Archive →
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal("login")}
                className="font-mono text-xs text-[var(--text-secondary)] hover:text-[var(--accent-primary)]"
              >
                Archive →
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
                <div key={label} className="space-y-1.5 py-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[var(--text-secondary)]">
                      {label}
                    </span>
                    <span
                      aria-hidden="true"
                      className="h-3 w-8 animate-pulse bg-[var(--bg-surface-elevated)]"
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
                <div className="py-3">
                  <ProgressBar
                    label="History Taking"
                    percentage={
                      evaluation?.domainScores.historyTaking ??
                      metrics.historyCompletenessPct
                    }
                    size="sm"
                  />
                </div>
                <div className="py-3">
                  <ProgressBar
                    label="Red-Flag Screening"
                    percentage={
                      evaluation?.domainScores.redFlagScreening ??
                      metrics.redFlagRecognitionPct
                    }
                    size="sm"
                  />
                </div>
                <div className="py-3">
                  <ProgressBar
                    label="Clinical Reasoning"
                    percentage={
                      evaluation?.domainScores.clinicalReasoning ??
                      metrics.nextStepManagementPct
                    }
                    tone="secondary"
                    size="sm"
                  />
                </div>
                <div className="py-3">
                  <ProgressBar
                    label="Communication"
                    percentage={
                      evaluation?.domainScores.communication ??
                      metrics.rapportEmpathyPct
                    }
                    size="sm"
                  />
                </div>
              </>
            )}
          </div>
        </section>

        {/* Clinical Wrap-Up & Disposition Assessment */}
        {!showEvaluationSkeleton && (doctorWrapUp || wrapUpEval) && (
          <section aria-label="Clinical wrap-up assessment">
            <MobileAccordionCard
              icon={
                <ClipboardCheck className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
              }
              title="Clinical Wrap-Up & Disposition"
              defaultOpen={defaultExpandedSections?.wrapUp ?? false}
              headerBadge={
                wrapUpEval?.prematureClosure.wasPremature ? (
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-[2px] border px-1.5 py-0.5 font-mono text-[9px] uppercase",
                      wrapUpEval.prematureClosure.severity === "critical"
                        ? "border-rose-600/50 bg-rose-500/10 text-rose-800 dark:border-rose-500/60 dark:text-rose-400"
                        : "border-amber-600/50 bg-amber-500/10 text-amber-800 dark:border-amber-500/60 dark:text-amber-400"
                    )}
                  >
                    <AlertTriangle className="h-2.5 w-2.5" />
                    Premature ({wrapUpEval.prematureClosure.severity})
                  </span>
                ) : wrapUpEval ? (
                  <span className="font-mono text-xs font-semibold tabular-nums text-[var(--accent-primary)]">
                    {wrapUpEval.diagnosisScore}%
                  </span>
                ) : null
              }
            >
              <div className="space-y-4 px-4 py-4">
                {wrapUpEval?.prematureClosure.wasPremature && (
                  <div
                    role="alert"
                    className={cn(
                      "rounded-[2px] border-l-2 px-3 py-2 text-xs leading-relaxed",
                      wrapUpEval.prematureClosure.severity === "critical"
                        ? "border-l-rose-600 bg-rose-500/10 text-rose-950 dark:border-l-rose-500 dark:text-rose-200"
                        : "border-l-amber-600 bg-amber-500/10 text-amber-950 dark:border-l-amber-500 dark:text-[var(--text-secondary)]"
                    )}
                  >
                    <div className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--text-primary)]">
                      Premature Closure Alert
                    </div>
                    <p className="mt-0.5">
                      {wrapUpEval.prematureClosure.explanation}
                    </p>
                  </div>
                )}

                {doctorWrapUp && (
                  <div className="space-y-2.5 border-b border-[var(--border-hairline)] pb-3">
                    <div>
                      <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                        Suspected Diagnosis
                      </div>
                      <div className="mt-0.5 text-xs font-medium text-[var(--text-primary)]">
                        {doctorWrapUp.suspectedDiagnosis || "Not specified"}
                      </div>
                    </div>
                    {doctorWrapUp.findingsKeywords.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {doctorWrapUp.findingsKeywords.map((kw, idx) => (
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
                      <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                        Disposition
                      </div>
                      <div className="mt-0.5 text-xs font-medium text-[var(--text-primary)]">
                        {formatDispositionAction(
                          doctorWrapUp.dispositionAction
                        )}
                      </div>
                      {doctorWrapUp.dispositionNotes && (
                        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                          {doctorWrapUp.dispositionNotes}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {wrapUpEval && (
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <ProgressBar
                        label="Diagnosis Accuracy"
                        percentage={wrapUpEval.diagnosisScore}
                        size="sm"
                      />
                      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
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
                      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                        {wrapUpEval.dispositionFeedback}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </MobileAccordionCard>
          </section>
        )}

        {/* Emotional Intelligence (EQ) & Bedside Manner */}
        {!showEvaluationSkeleton && eqEval && (
          <section aria-label="Emotional intelligence assessment">
            <MobileAccordionCard
              icon={
                <HeartHandshake className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
              }
              title="Emotional Intelligence (EQ)"
              defaultOpen={defaultExpandedSections?.eq ?? false}
              headerBadge={
                <span className="font-mono text-xs font-semibold tabular-nums text-[var(--accent-primary)]">
                  {eqEval.score}%
                </span>
              }
            >
              <div className="space-y-3.5 px-4 py-4">
                <div className="space-y-2.5 border-b border-[var(--border-hairline)] pb-3">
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
                  <ul className="space-y-1">
                    {eqEval.highlights.map((item, idx) => (
                      <li
                        key={`m-eq-h-${idx}`}
                        className="flex items-start gap-2 text-xs text-[var(--text-secondary)]"
                      >
                        <span className="mt-1.5 h-[4px] w-[4px] shrink-0 rounded-full bg-[var(--accent-primary)]" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {eqEval.growthAreas.length > 0 && (
                  <ul className="space-y-1">
                    {eqEval.growthAreas.map((item, idx) => (
                      <li
                        key={`m-eq-g-${idx}`}
                        className="flex items-start gap-2 text-xs text-[var(--text-secondary)]"
                      >
                        <span className="mt-1.5 h-[4px] w-[4px] shrink-0 rounded-full bg-[var(--accent-secondary)]" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </MobileAccordionCard>
          </section>
        )}

        {/* Demonstrated Skills & Skills to Work On Cards */}
        {!showEvaluationSkeleton && evaluation && (
          <section aria-label="Skills feedback" className="space-y-3">
            <MobileAccordionCard
              icon={
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
              }
              title="Demonstrated Skills"
              defaultOpen={defaultExpandedSections?.demonstrated ?? false}
              headerBadge={
                <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                  {evaluation.skillsDemonstrated.length} observed
                </span>
              }
            >
              <div className="divide-y divide-[var(--border-hairline)] px-4 py-1">
                {evaluation.skillsDemonstrated.length === 0 ? (
                  <p className="py-3 text-xs text-[var(--text-muted)]">
                    No concrete clinical skills demonstrated yet.
                  </p>
                ) : (
                  evaluation.skillsDemonstrated.map((item, idx) => (
                    <div key={`${item.skill}-${idx}`} className="space-y-1 py-3">
                      <div className="text-xs font-medium text-[var(--text-primary)]">
                        {item.skill}
                      </div>
                      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                        {item.evidence}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </MobileAccordionCard>

            <MobileAccordionCard
              icon={
                <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[var(--accent-secondary)]" />
              }
              title="Skills to Work On"
              defaultOpen={defaultExpandedSections?.toWorkOn ?? false}
              headerBadge={
                <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                  {evaluation.skillsToWorkOn.length} focus
                </span>
              }
            >
              <div className="divide-y divide-[var(--border-hairline)] px-4 py-1">
                {evaluation.skillsToWorkOn.map((item, idx) => (
                  <div key={`${item.skill}-${idx}`} className="space-y-1 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[var(--text-primary)]">
                        {item.skill}
                      </span>
                      {item.priority && (
                        <span
                          className={cn(
                            "rounded-none border px-1.5 py-0.5 font-mono text-[9px] uppercase",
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
                    <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                      {item.recommendation}
                    </p>
                  </div>
                ))}
              </div>
            </MobileAccordionCard>
          </section>
        )}

        {/* Sharp Session Review Readout (Collapsed by default) */}
        <section
          aria-label="Fact sheet and transcript review"
          className="rounded-none border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)]"
        >
          <button
            type="button"
            aria-expanded={isReviewOpen}
            onClick={() => setIsReviewOpen((prev) => !prev)}
            className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-[var(--bg-surface-hover)]"
          >
            <span className="truncate font-mono text-xs text-[var(--text-primary)]">
              {anamnesisFacts.length > 0
                ? showEvaluationSkeleton
                  ? `Fact sheet · Transcript (${session.messages.length})`
                  : `Fact sheet (${discoveredFactsCount}/${anamnesisFacts.length}) · Transcript (${session.messages.length})`
                : `Transcript (${session.messages.length})`}
            </span>
            <ChevronDown
              className={cn(
                "h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-200",
                isReviewOpen && "rotate-180"
              )}
            />
          </button>

          {isReviewOpen && (
            <div className="border-t border-[var(--border-hairline)] p-4">
              <div className="mb-4 flex items-center gap-5 border-b border-[var(--border-hairline)] pb-3">
                {anamnesisFacts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setReviewTab("facts")}
                    className={cn(
                      "-mb-[13px] border-b-2 pb-3 text-[13px] font-normal transition-colors",
                      activeTab === "facts"
                        ? "border-[var(--accent-secondary)] text-[var(--text-primary)]"
                        : "border-transparent text-[var(--text-muted)]"
                    )}
                  >
                    Fact sheet
                    {!showEvaluationSkeleton &&
                      ` (${discoveredFactsCount}/${anamnesisFacts.length})`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setReviewTab("transcript")}
                  className={cn(
                    "-mb-[13px] border-b-2 pb-3 text-[13px] font-normal transition-colors",
                    activeTab === "transcript"
                      ? "border-[var(--accent-secondary)] text-[var(--text-primary)]"
                      : "border-transparent text-[var(--text-muted)]"
                  )}
                >
                  Transcript ({session.messages.length})
                </button>
              </div>

              {activeTab === "facts" && anamnesisFacts.length > 0 ? (
                showEvaluationSkeleton ? (
                  <div className="space-y-2.5 py-2">
                    {[1, 2, 3].map((n) => (
                      <div
                        key={n}
                        aria-hidden="true"
                        className="h-10 w-full animate-pulse bg-[var(--bg-canvas)]"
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
                  className="max-h-72"
                />
              )}
            </div>
          )}
        </section>
      </div>

      <MobileFrameFooter>
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2.5">
            <Button
              type="button"
              variant="outline"
              size="md"
              className="w-full"
              disabled={isSharing}
              onClick={handleShareSessionPatient}
            >
              <Share2 className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
              {isSharing ? "Sharing…" : "Share patient"}
            </Button>
            <Link
              href={redoHref}
              className={buttonVariants({
                variant: "outline",
                size: "md",
                className: "w-full",
              })}
            >
              <RotateCcw className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              Redo
            </Link>
          </div>
          <Link
            href="/configure"
            className={buttonVariants({
              variant: "primary",
              size: "md",
              className: "w-full",
            })}
          >
            <span>New consultation</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </MobileFrameFooter>

      <SharePatientModal
        open={isShareModalOpen}
        onClose={closeShareModal}
        shareResult={shareResult}
        isLoading={isSharing}
        error={shareError}
      />
    </MobileFrame>
  );
}
