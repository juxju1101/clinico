"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, RotateCcw } from "lucide-react";
import { useResultSession } from "@/hooks/useResultSession";
import { cn } from "@/lib/utils";
import {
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

      <div className="flex-1 space-y-7 overflow-y-auto px-5 py-6">
        {/* Editorial Header */}
        <header className="space-y-2 border-b border-[var(--border-hairline)] pb-5">
          <div className="flex items-center justify-between font-mono text-xs uppercase tracking-[0.12em]">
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
            {tier.subtitle}
          </p>
        </header>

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
                  {metrics.overallPct}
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
                Difficulty
              </div>
              <div className="mt-1.5 flex items-baseline gap-1">
                <span className="text-4xl font-medium leading-[1.05] tracking-[-0.035em] tabular-nums text-[var(--text-primary)]">
                  Lv.{session.difficulty}
                </span>
                <span className="text-xs text-[var(--text-muted)]">/10</span>
              </div>
            </div>

            <div className="pl-3 pt-4">
              {anamnesisFacts.length > 0 ? (
                <>
                  <div className="font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]">
                    Findings
                  </div>
                  <div className="mt-1.5 flex items-baseline gap-1">
                    <span className="text-4xl font-medium leading-[1.05] tracking-[-0.035em] tabular-nums text-[var(--text-primary)]">
                      {discoveredFactsCount}/{anamnesisFacts.length}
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

        {/* Frameless Competency Spec-Rows */}
        <section aria-label="Clinical competencies">
          <div className="flex items-baseline justify-between border-b border-[var(--border-hairline)] pb-2">
            <span className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
              01 / Competencies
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
                label="History Completeness"
                percentage={metrics.historyCompletenessPct}
                size="sm"
              />
            </div>
            <div className="py-3">
              <ProgressBar
                label="Rapport & Empathy"
                percentage={metrics.rapportEmpathyPct}
                size="sm"
              />
            </div>
            <div className="py-3">
              <ProgressBar
                label="Question Structure"
                percentage={metrics.questionStructurePct}
                tone="secondary"
                size="sm"
              />
            </div>
            <div className="py-3">
              <ProgressBar
                label="Red Flag Recognition"
                percentage={metrics.redFlagRecognitionPct}
                size="sm"
              />
            </div>
            <div className="py-3">
              <ProgressBar
                label="Next-Step Management"
                percentage={metrics.nextStepManagementPct}
                tone="secondary"
                size="sm"
              />
            </div>
          </div>
        </section>

        {/* Evaluation Summary, Strengths & Focus Areas (when available) */}
        {(session.evaluationSummary ||
          (session.strengths && session.strengths.length > 0) ||
          (session.improvements && session.improvements.length > 0)) && (
          <section
            aria-label="Qualitative assessment"
            className="space-y-4 border-b border-[var(--border-hairline)] pb-5"
          >
            {session.evaluationSummary && (
              <div className="space-y-1.5">
                <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  02 / Assessment Note
                </div>
                <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
                  {session.evaluationSummary}
                </p>
              </div>
            )}

            {session.strengths && session.strengths.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  Observed Strengths
                </div>
                <ul className="space-y-1">
                  {session.strengths.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2 text-[13px] leading-relaxed text-[var(--text-secondary)]"
                    >
                      <span className="mt-2 h-[4px] w-[4px] shrink-0 rounded-full bg-[var(--accent-primary)]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {session.improvements && session.improvements.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  Focus Areas
                </div>
                <ul className="space-y-1">
                  {session.improvements.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2 text-[13px] leading-relaxed text-[var(--text-secondary)]"
                    >
                      <span className="mt-2 h-[4px] w-[4px] shrink-0 rounded-full bg-[var(--dot-subtle)]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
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
                Fact sheet ({discoveredFactsCount}/{anamnesisFacts.length})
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
