"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";
import { useResultSession } from "@/hooks/useResultSession";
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

export function MobileResultsView() {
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
  const overallScore = evaluation?.overallScore ?? metrics.overallPct;
  const factCoverage = evaluation?.factCoverage;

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
        {/* Editorial Header */}
        <header className="space-y-2 border-b border-[var(--border-hairline)] pb-5">
          <div className="flex items-center justify-between gap-2 font-mono text-xs uppercase tracking-[0.12em]">
            <span className="inline-flex items-center gap-1.5 text-[var(--accent-primary)]">
              <span className="h-[5px] w-[5px] rounded-full bg-[var(--accent-primary)]" />
              {tier.label}
            </span>
            <span className="tabular-nums text-[var(--text-muted)]">
              {session.roleName} · Lv.{session.difficulty}
            </span>
          </div>

          <h1 className="text-2xl font-medium leading-[1.05] tracking-[-0.035em] text-[var(--text-primary)]">
            {session.patientName}
          </h1>
          <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
            {evaluation?.summary ?? session.evaluationSummary ?? tier.subtitle}
          </p>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {evaluation ? (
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
        {isEvaluating && (
          <ViewfinderFrame className="relative overflow-hidden border border-[var(--accent-primary)]/40 bg-[var(--bg-surface-elevated)] px-4 py-3.5">
            <LidarDotMatrix variant="grid" />
            <div className="relative z-10 flex items-start gap-2.5">
              <RefreshCw className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-[var(--accent-primary)]" />
              <div>
                <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--accent-primary)]">
                  Semantic Evaluation Active
                </div>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Scoring transcript against clinical findings and red flags…
                </p>
              </div>
            </div>
          </ViewfinderFrame>
        )}

        {evaluationError && !isEvaluating && (
          <div className="flex items-center justify-between gap-2 rounded-none border border-rose-500/40 bg-[var(--bg-surface-elevated)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
              {evaluationError}
            </span>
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
              <div className="mt-1.5 flex items-baseline gap-1">
                <span className="text-4xl font-medium leading-[1.05] tracking-[-0.035em] tabular-nums text-[var(--text-primary)]">
                  {overallScore}
                </span>
                <span className="text-xs text-[var(--text-muted)]">%</span>
              </div>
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
              <div className="mt-1.5 flex items-baseline gap-1">
                <span className="text-4xl font-medium leading-[1.05] tracking-[-0.035em] tabular-nums text-[var(--text-primary)]">
                  {factCoverage && factCoverage.redFlagsTotal > 0
                    ? `${factCoverage.redFlagsElicited}/${factCoverage.redFlagsTotal}`
                    : `${evaluation?.domainScores.redFlagScreening ?? metrics.redFlagRecognitionPct}%`}
                </span>
              </div>
            </div>

            <div className="pl-3 pt-4">
              {factCoverage &&
              factCoverage.elicited.length + factCoverage.missed.length > 0 ? (
                <>
                  <div className="font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]">
                    Evaluated Findings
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
            <Link
              href="/profile"
              className="font-mono text-xs text-[var(--text-secondary)] hover:text-[var(--accent-primary)]"
            >
              Archive →
            </Link>
          </div>

          <div className="divide-y divide-[var(--border-hairline)] border-b border-[var(--border-hairline)]">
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
          </div>
        </section>

        {/* Demonstrated Skills & Skills to Work On Cards */}
        {evaluation && (
          <section aria-label="Skills feedback" className="space-y-4">
            <ViewfinderFrame className="border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
              <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    Demonstrated Skills
                  </h2>
                </div>
                <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                  {evaluation.skillsDemonstrated.length}
                </span>
              </div>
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
            </ViewfinderFrame>

            <ViewfinderFrame className="border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
              <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    Skills to Work On
                  </h2>
                </div>
                <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                  {evaluation.skillsToWorkOn.length}
                </span>
              </div>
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
                ))}
              </div>
            </ViewfinderFrame>
          </section>
        )}

        {/* Fact & Red-Flag Coverage Summary */}
        {factCoverage &&
          (factCoverage.elicited.length > 0 ||
            factCoverage.missed.length > 0) && (
            <section
              aria-label="Fact coverage"
              className="space-y-3 border-b border-[var(--border-hairline)] pb-5"
            >
              <div className="flex items-baseline justify-between">
                <span className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  02 / Evaluated Findings
                </span>
                <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                  {factCoverage.redFlagsElicited}/{factCoverage.redFlagsTotal}{" "}
                  red flags
                </span>
              </div>
              {factCoverage.missed.length > 0 && (
                <ul className="space-y-1">
                  {factCoverage.missed.map((item, idx) => (
                    <li
                      key={`${item.id ?? item.label}-${idx}`}
                      className="flex items-start gap-2 text-xs text-[var(--text-secondary)]"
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
                        Missed: {item.label}
                        {item.isRedFlag ? " [Red Flag]" : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

        {/* Sharp Session Review Readout */}
        <div className="rounded-none border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] p-4">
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
                Full fact sheet ({discoveredFactsCount}/{anamnesisFacts.length})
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
            <FactSheetPanel
              facts={anamnesisFacts}
              revealedFactIds={session.revealedFactIds ?? []}
              revealAll
            />
          ) : (
            <ChatTranscript
              messages={session.messages}
              size="md"
              className="max-h-72"
            />
          )}
        </div>
      </div>

      <MobileFrameFooter>
        <div className="grid grid-cols-2 gap-2.5">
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
    </MobileFrame>
  );
}
