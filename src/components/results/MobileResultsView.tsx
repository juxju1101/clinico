"use client";

import Link from "next/link";
import { ArrowRight, Award, RotateCcw, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { useResultSession } from "@/hooks/useResultSession";
import {
  MobileFrame,
  MobileFrameFooter,
  MobileFrameHeader,
  Panel,
  ProgressBar,
  StatCard,
  TimerBadge,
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
          <span className="text-xs font-semibold text-foreground">Results</span>
        }
        right={<TimerBadge seconds={session.elapsedSeconds} />}
      />

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {/* Performance Label Hero */}
        <Panel className="space-y-3 p-4 text-center">
          <div
            className={cn(
              "mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border",
              tier.tone === "primary"
                ? "border-primary/50 bg-primary/10 text-primary"
                : "border-secondary/50 bg-secondary/10 text-secondary"
            )}
          >
            <Award className="h-6 w-6" />
          </div>

          <div className="space-y-1">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider",
                tier.tone === "primary"
                  ? "border-primary/50 bg-primary/10 text-foreground dark:text-primary"
                  : "border-secondary/50 bg-secondary/10 text-secondary"
              )}
            >
              <Sparkles className="h-3 w-3" />
              {tier.label}
            </span>
            <h1 className="text-lg font-semibold text-foreground">
              {session.patientName}
            </h1>
            <p className="text-xs text-muted">
              {session.roleName} · Lv.{session.difficulty}
            </p>
          </div>

          <p className="text-xs leading-relaxed text-muted">{tier.subtitle}</p>
        </Panel>

        {/* Overall & Turns */}
        <div className="grid grid-cols-2 gap-2.5">
          <StatCard
            label="Overall Score"
            value={`${metrics.overallPct}%`}
            className="p-3.5"
          />
          <StatCard
            label="Turns"
            value={session.messages.length}
            hint={`Lv.${session.difficulty}`}
            className="p-3.5"
          />
        </div>

        {/* Breakdown Percentages */}
        <Panel className="space-y-3 p-4">
          <div className="flex items-center justify-between border-b border-border pb-2">
            <span className="text-xs font-semibold text-foreground">
              Skill Breakdown
            </span>
            <Link
              href="/profile"
              className="font-mono text-[10px] font-medium text-secondary hover:underline"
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
            <RotateCcw className="h-3.5 w-3.5 text-secondary" />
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
