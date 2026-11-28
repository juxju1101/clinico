"use client";

import Link from "next/link";
import { ArrowRight, RotateCcw } from "lucide-react";
import { useResultSession } from "@/hooks/useResultSession";
import {
  MobileFrame,
  MobileFrameFooter,
  MobileFrameHeader,
  Panel,
  ProgressBar,
  StatCard,
  TimerBadge,
  ViewfinderFrame,
  buttonVariants,
} from "@/components/ui";

export function MobileResultsView() {
  const { session, metrics, tier, redoHref } = useResultSession();

  return (
    <MobileFrame label="Consultation results">
      <MobileFrameHeader
        backLabel="Dashboard"
        backHref="/"
        center={
          <span className="text-xs font-medium text-[#F3F5F7]">Results</span>
        }
        right={<TimerBadge seconds={session.elapsedSeconds} />}
      />

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {/* Performance Label Hero */}
        <ViewfinderFrame className="space-y-3 bg-[#11151A] p-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[#C2F038]">
              <span className="h-[5px] w-[5px] rounded-full bg-[#C2F038]" />
              {tier.label}
            </span>
            <span className="font-mono text-[11px] tabular-nums text-[#646D78]">
              {session.roleName} · Lv.{session.difficulty}
            </span>
          </div>

          <h1 className="text-lg font-light tracking-[-0.02em] text-[#F3F5F7]">
            {session.patientName}
          </h1>
          <p className="text-xs leading-relaxed text-[#9BA3AE]">
            {tier.subtitle}
          </p>
        </ViewfinderFrame>

        {/* Overall & Turns */}
        <div className="grid grid-cols-2 gap-3">
          <StatCard
            label="Overall Score"
            value={metrics.overallPct}
            unit="%"
            className="p-4"
          />
          <StatCard
            label="Turns"
            value={session.messages.length}
            unit="turns"
            hint={`Lv.${session.difficulty}`}
            className="p-4"
          />
        </div>

        {/* Breakdown Percentages */}
        <Panel variant="elevated" className="space-y-3.5 p-4">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
            <span className="text-xs font-medium text-[#F3F5F7]">
              Skill Breakdown
            </span>
            <Link
              href="/profile"
              className="font-mono text-[10px] text-[#9BA3AE] hover:text-[#C2F038]"
            >
              Profile →
            </Link>
          </div>

          <ProgressBar
            label="History Completeness"
            percentage={metrics.historyCompletenessPct}
            size="sm"
          />
          <ProgressBar
            label="Rapport & Empathy"
            percentage={metrics.rapportEmpathyPct}
            size="sm"
          />
          <ProgressBar
            label="Question Structure"
            percentage={metrics.questionStructurePct}
            tone="secondary"
            size="sm"
          />
          <ProgressBar
            label="Red Flag Recognition"
            percentage={metrics.redFlagRecognitionPct}
            size="sm"
          />
          <ProgressBar
            label="Next-Step Management"
            percentage={metrics.nextStepManagementPct}
            tone="secondary"
            size="sm"
          />
        </Panel>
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
            <span>New Patient</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </MobileFrameFooter>
    </MobileFrame>
  );
}
