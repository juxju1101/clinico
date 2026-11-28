"use client";

import Link from "next/link";
import {
  ArrowRight,
  Award,
  Clock,
  MessageSquare,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useResultSession } from "@/hooks/useResultSession";
import {
  DesktopFrame,
  DesktopHeader,
  Panel,
  ProgressBar,
  StatCard,
  TimerBadge,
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
        brand="Avelios"
        subtitle="Consultation Results"
        backLabel="Dashboard"
        backHref="/"
        right={<TimerBadge seconds={session.elapsedSeconds} />}
      />

      <main className="flex w-full flex-1 flex-col gap-8 px-6 py-8 sm:px-8 lg:px-12">
        {/* Top Hero: Performance Label + Score + Redo / New Patient Actions */}
        <Panel className="flex flex-col justify-between gap-6 p-6 lg:flex-row lg:items-center lg:p-8">
          <div className="flex items-start gap-5">
            <div
              className={cn(
                "flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border",
                tier.tone === "primary"
                  ? "border-primary/50 bg-primary/10 text-primary"
                  : "border-secondary/50 bg-secondary/10 text-secondary"
              )}
            >
              <Award className="h-8 w-8" />
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 font-mono text-xs font-semibold uppercase tracking-wider",
                    tier.tone === "primary"
                      ? "border-primary/50 bg-primary/10 text-foreground dark:text-primary"
                      : "border-secondary/50 bg-secondary/10 text-secondary"
                  )}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {tier.label}
                </span>
                <span className="font-mono text-xs text-muted">
                  {session.roleName} · Lv.{session.difficulty}
                </span>
              </div>

              <h1 className="text-2xl font-semibold tracking-tight text-foreground lg:text-3xl">
                {session.patientName} — {metrics.overallPct}%
              </h1>
              <p className="max-w-2xl text-sm text-muted">{tier.subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 lg:shrink-0">
            <Link
              href={redoHref}
              className={buttonVariants({
                variant: "outline",
                size: "lg",
              })}
            >
              <RotateCcw className="h-4 w-4 text-secondary" />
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
        </Panel>

        {/* Quick StatCards */}
        <section
          aria-label="Consultation summary metrics"
          className="grid grid-cols-1 gap-4 sm:grid-cols-3"
        >
          <StatCard
            label="Overall Score"
            value={`${metrics.overallPct}%`}
            hint={`Rating: ${tier.label}`}
            icon={<Award className="h-4 w-4 text-primary" />}
            className="p-5"
          />
          <StatCard
            label="Consultation Duration"
            value={formattedDuration}
            hint={session.patientMeta}
            icon={<Clock className="h-4 w-4 text-secondary" />}
            className="p-5"
          />
          <StatCard
            label="Conversation Turns"
            value={session.messages.length}
            hint={`Difficulty Lv.${session.difficulty}`}
            icon={<MessageSquare className="h-4 w-4 text-primary" />}
            className="p-5"
          />
        </section>

        {/* Detailed 5-Dimension Percentage Breakdown */}
        <Panel className="space-y-5 p-6 lg:p-8">
          <div className="flex items-center justify-between border-b border-border pb-3.5">
            <div>
              <h2 className="text-lg font-semibold text-foreground">
                Consultation Breakdown
              </h2>
              <p className="text-xs text-muted">
                Individual clinical percentages saved to your profile.
              </p>
            </div>
            <Link
              href="/profile"
              className="font-mono text-xs font-medium text-secondary hover:underline"
            >
              View in Profile →
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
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
