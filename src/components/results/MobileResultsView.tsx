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
          backLabel="Dashboard"
          backHref="/"
          center={
            <span className="text-xs font-normal text-[#F3F5F7]">
              Assessment Record
            </span>
          }
        />
        <div className="flex flex-1 flex-col justify-center px-5 py-10">
          <div className="space-y-3 border-l-2 border-[#C2F038] pl-4">
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
              Archive Empty
            </div>
            <h1 className="text-xl font-light tracking-[-0.02em] text-[#F3F5F7]">
              No consultation records found.
            </h1>
            <p className="text-xs leading-relaxed text-[#9BA3AE]">
              Start a consultation from the dashboard to review telemetry and
              anamnesis coverage.
            </p>
          </div>
        </div>
        <MobileFrameFooter>
          <Link
            href="/"
            className={buttonVariants({
              variant: "primary",
              size: "md",
              className: "w-full",
            })}
          >
            <span>Go to dashboard</span>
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
        backLabel="Dashboard"
        backHref="/"
        center={
          <span className="text-xs font-normal text-[#F3F5F7]">
            Assessment Record
          </span>
        }
        right={<TimerBadge seconds={session.elapsedSeconds} />}
      />

      <div className="flex-1 space-y-7 overflow-y-auto px-5 py-6">
        {/* Editorial Header */}
        <header className="space-y-2 border-b border-white/[0.08] pb-5">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em]">
            <span className="inline-flex items-center gap-1.5 text-[#C2F038]">
              <span className="h-[5px] w-[5px] rounded-full bg-[#C2F038]" />
              {tier.label}
            </span>
            <span className="tabular-nums text-[#646D78]">
              {session.roleName} · Lv.{session.difficulty}
            </span>
          </div>

          <h1 className="text-2xl font-light leading-[1.1] tracking-[-0.03em] text-[#F3F5F7]">
            {session.patientName}
          </h1>
          <p className="text-xs leading-relaxed text-[#9BA3AE]">
            {tier.subtitle}
          </p>
        </header>

        {/* Hero Telemetry Strip */}
        <ViewfinderFrame className="relative overflow-hidden bg-[#0B0E11] px-4 py-5">
          <LidarDotMatrix variant="grid" />

          <div className="relative z-10 grid grid-cols-2 [&>*:nth-child(-n+2)]:border-b [&>*:nth-child(odd)]:border-r [&>*]:border-white/[0.08]">
            <div className="pb-4 pr-3">
              <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#646D78]">
                Overall score
              </div>
              <div className="mt-1.5 flex items-baseline gap-1">
                <span className="text-4xl font-light leading-none tracking-[-0.03em] tabular-nums text-[#F3F5F7]">
                  {metrics.overallPct}
                </span>
                <span className="text-xs text-[#646D78]">%</span>
              </div>
            </div>

            <div className="pb-4 pl-3">
              <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#646D78]">
                Duration
              </div>
              <div className="mt-1.5 flex items-baseline gap-1">
                <span className="text-4xl font-light leading-none tracking-[-0.03em] tabular-nums text-[#F3F5F7]">
                  {formattedDuration}
                </span>
                <span className="text-xs text-[#646D78]">min</span>
              </div>
            </div>

            <div className="pr-3 pt-4">
              <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#646D78]">
                Difficulty
              </div>
              <div className="mt-1.5 flex items-baseline gap-1">
                <span className="text-4xl font-light leading-none tracking-[-0.03em] tabular-nums text-[#F3F5F7]">
                  Lv.{session.difficulty}
                </span>
                <span className="text-xs text-[#646D78]">/10</span>
              </div>
            </div>

            <div className="pl-3 pt-4">
              {anamnesisFacts.length > 0 ? (
                <>
                  <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#646D78]">
                    Findings
                  </div>
                  <div className="mt-1.5 flex items-baseline gap-1">
                    <span className="text-4xl font-light leading-none tracking-[-0.03em] tabular-nums text-[#F3F5F7]">
                      {discoveredFactsCount}/{anamnesisFacts.length}
                    </span>
                    <span className="text-xs text-[#646D78]">facts</span>
                  </div>
                </>
              ) : (
                <>
                  <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#646D78]">
                    Exchange
                  </div>
                  <div className="mt-1.5 flex items-baseline gap-1">
                    <span className="text-4xl font-light leading-none tracking-[-0.03em] tabular-nums text-[#F3F5F7]">
                      {session.messages.length}
                    </span>
                    <span className="text-xs text-[#646D78]">turns</span>
                  </div>
                </>
              )}
            </div>
          </div>
        </ViewfinderFrame>

        {/* Frameless Competency Spec-Rows */}
        <section aria-label="Clinical competencies">
          <div className="flex items-baseline justify-between border-b border-white/[0.08] pb-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
              01 / Competencies
            </span>
            <Link
              href="/profile"
              className="font-mono text-[10px] text-[#9BA3AE] hover:text-[#C2F038]"
            >
              Archive →
            </Link>
          </div>

          <div className="divide-y divide-white/[0.08] border-b border-white/[0.08]">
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
            className="space-y-4 border-b border-white/[0.08] pb-5"
          >
            {session.evaluationSummary && (
              <div className="space-y-1.5">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
                  02 / Assessment Note
                </div>
                <p className="text-xs leading-relaxed text-[#9BA3AE]">
                  {session.evaluationSummary}
                </p>
              </div>
            )}

            {session.strengths && session.strengths.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
                  Observed Strengths
                </div>
                <ul className="space-y-1">
                  {session.strengths.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2 text-xs leading-relaxed text-[#9BA3AE]"
                    >
                      <span className="mt-1.5 h-[4px] w-[4px] shrink-0 rounded-full bg-[#C2F038]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {session.improvements && session.improvements.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
                  Focus Areas
                </div>
                <ul className="space-y-1">
                  {session.improvements.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2 text-xs leading-relaxed text-[#9BA3AE]"
                    >
                      <span className="mt-1.5 h-[4px] w-[4px] shrink-0 rounded-full bg-white/30" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        {/* Sharp Session Review Readout */}
        <div className="rounded-none border border-white/[0.08] bg-[#11151A] p-4">
          <div className="mb-4 flex items-center gap-5 border-b border-white/[0.08] pb-3">
            {anamnesisFacts.length > 0 && (
              <button
                type="button"
                onClick={() => setReviewTab("facts")}
                className={cn(
                  "-mb-[13px] border-b-2 pb-3 text-xs font-normal transition-colors",
                  activeTab === "facts"
                    ? "border-[#C2F038] text-[#F3F5F7]"
                    : "border-transparent text-[#646D78]"
                )}
              >
                Fact sheet ({discoveredFactsCount}/{anamnesisFacts.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => setReviewTab("transcript")}
              className={cn(
                "-mb-[13px] border-b-2 pb-3 text-xs font-normal transition-colors",
                activeTab === "transcript"
                  ? "border-[#C2F038] text-[#F3F5F7]"
                  : "border-transparent text-[#646D78]"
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
            <RotateCcw className="h-3.5 w-3.5 text-[#9BA3AE]" />
            Redo
          </Link>
          <Link
            href="/"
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
