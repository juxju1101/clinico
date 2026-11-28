"use client";

import Link from "next/link";
import { ArrowRight, RotateCcw } from "lucide-react";
import { useResultSession } from "@/hooks/useResultSession";
import {
  DesktopFrame,
  DesktopHeader,
  Panel,
  ProgressBar,
  StatCard,
  TimerBadge,
  ViewfinderFrame,
  buttonVariants,
} from "@/components/ui";

export function DesktopResultsView() {
  const { session, metrics, tier, redoHref } = useResultSession();

  const durationMinutes = Math.floor(session.elapsedSeconds / 60);
  const durationSeconds = session.elapsedSeconds % 60;
  const formattedDuration = `${String(durationMinutes).padStart(2, "0")}:${String(durationSeconds).padStart(2, "0")}`;

  return (
    <DesktopFrame label="Consultation results summary">
      <DesktopHeader
        brand="AVELIOS"
        subtitle="Consultation Results"
        backLabel="Dashboard"
        backHref="/"
        right={<TimerBadge seconds={session.elapsedSeconds} />}
      />

      <main className="flex w-full flex-1 flex-col gap-8 px-6 py-8 sm:px-8 lg:px-12">
        {/* Top Hero: Viewfinder Telemetry Header + Redo / New Patient Actions */}
        <ViewfinderFrame className="bg-[#11151A] p-6 lg:p-8">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-[#C2F038]">
                  <span className="h-[5px] w-[5px] rounded-full bg-[#C2F038]" />
                  {tier.label}
                </span>
                <span className="font-mono text-xs tabular-nums text-[#646D78]">
                  {session.roleName} · Lv.{session.difficulty}
                </span>
              </div>

              <div className="flex flex-wrap items-baseline gap-4">
                <h1 className="text-2xl font-light tracking-[-0.02em] text-[#F3F5F7] lg:text-3xl">
                  {session.patientName}
                </h1>
                <div className="flex items-baseline gap-1">
                  <span className="text-[48px] font-light leading-none tracking-[-0.03em] tabular-nums text-[#F3F5F7]">
                    {metrics.overallPct}
                  </span>
                  <span className="text-base text-[#646D78]">%</span>
                </div>
              </div>

              <p className="max-w-2xl text-sm text-[#9BA3AE]">{tier.subtitle}</p>
            </div>

            <div className="flex flex-wrap items-center gap-3 lg:shrink-0">
              <Link
                href={redoHref}
                className={buttonVariants({
                  variant: "outline",
                  size: "lg",
                })}
              >
                <RotateCcw className="h-4 w-4 text-[#9BA3AE]" />
                Redo
              </Link>
              <Link
                href="/"
                className={buttonVariants({
                  variant: "primary",
                  size: "lg",
                })}
              >
                <span>New Patient</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </ViewfinderFrame>

        {/* Viewfinder Telemetry KPI Blocks */}
        <section
          aria-label="Consultation summary metrics"
          className="grid grid-cols-1 gap-4 sm:grid-cols-3"
        >
          <StatCard
            label="Overall Score"
            value={metrics.overallPct}
            unit="%"
            hint={`Rating: ${tier.label}`}
          />
          <StatCard
            label="Consultation Duration"
            value={formattedDuration}
            unit="min"
            hint={session.patientMeta}
          />
          <StatCard
            label="Conversation Turns"
            value={session.messages.length}
            unit="turns"
            hint={`Difficulty Lv.${session.difficulty}`}
          />
        </section>

        {/* Detailed 5-Dimension Percentage Breakdown (2px razor-sharp lines) */}
        <Panel variant="elevated" className="space-y-6 p-6 lg:p-8">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
            <div>
              <h2 className="text-base font-medium text-[#F3F5F7]">
                Consultation Breakdown
              </h2>
              <p className="text-xs text-[#646D78]">
                Individual clinical percentages saved to your profile.
              </p>
            </div>
            <Link
              href="/profile"
              className="font-mono text-xs text-[#9BA3AE] transition-colors hover:text-[#C2F038]"
            >
              View in Profile →
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <ProgressBar
              label="History Completeness"
              percentage={metrics.historyCompletenessPct}
            />
            <ProgressBar
              label="Rapport & Empathy"
              percentage={metrics.rapportEmpathyPct}
            />
            <ProgressBar
              label="Question Structure"
              percentage={metrics.questionStructurePct}
              tone="secondary"
            />
            <ProgressBar
              label="Red Flag Recognition"
              percentage={metrics.redFlagRecognitionPct}
            />
            <ProgressBar
              label="Next-Step Management"
              percentage={metrics.nextStepManagementPct}
              tone="secondary"
            />
          </div>
        </Panel>
      </main>
    </DesktopFrame>
  );
}
