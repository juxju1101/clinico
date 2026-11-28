"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Award, CheckCircle2, Clock, Target } from "lucide-react";
import { cn } from "@/lib/utils";
import { getPerformanceTier } from "@/lib/profile-stats";
import { useProfileStats } from "@/hooks/useProfileStats";
import {
  ActivityCalendar,
  CollapsiblePanel,
  DesktopFrame,
  DesktopHeader,
  LidarDotMatrix,
  ProgressBar,
  StatCard,
  TimerBadge,
  ViewfinderFrame,
} from "@/components/ui";

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.max(0, Math.floor(seconds % 60));
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function DesktopProfileView() {
  const stats = useProfileStats();
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
    null
  );
  const [isCompetenciesOpen, setIsCompetenciesOpen] = useState(false);
  const [isConsultationLogOpen, setIsConsultationLogOpen] = useState(false);

  const activeSession = useMemo(() => {
    if (stats.completedSessions.length === 0) return undefined;
    return (
      stats.completedSessions.find((s) => s.id === selectedSessionId) ??
      stats.completedSessions[0]
    );
  }, [stats.completedSessions, selectedSessionId]);

  return (
    <DesktopFrame label="Practitioner profile and performance statistics">
      <DesktopHeader
        brand="Clinico"
        subtitle="Clinical Archive"
        backLabel="Overview"
        backHref="/"
        showProfileButton={false}
        right={
          <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border-input)] px-3 py-1 font-mono text-xs tabular-nums text-[var(--text-primary)]">
            <span className="h-[5px] w-[5px] rounded-full bg-[var(--accent-primary)]" />
            {stats.currentStreakDays}d cadence
          </span>
        }
      />

      <main className="flex w-full flex-1 flex-col gap-12 px-6 py-12 sm:px-8 lg:px-12 lg:py-14">
        {/* Editorial Header */}
        <header className="flex flex-col justify-between gap-4 border-b border-[var(--border-hairline)] pb-7 lg:flex-row lg:items-end">
          <div>
            <div className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--text-muted)]">
              Clinical Telemetry // Archive
            </div>
            <h1 className="mt-2.5 text-3xl font-semibold leading-[1.05] tracking-[-0.03em] text-[var(--text-primary)] lg:text-4xl">
              Every session kept, every finding named.
            </h1>
          </div>

          <div className="flex items-center gap-5 font-mono text-xs tabular-nums text-[var(--text-secondary)] lg:shrink-0">
            <span className="inline-flex items-center gap-2">
              <span className="h-[5px] w-[5px] rounded-full bg-[var(--accent-primary)]" />
              {stats.currentStreakDays}d streak
            </span>
            <span className="text-[var(--text-muted)]">
              Best {stats.longestStreakDays}d
            </span>
          </div>
        </header>

        {/* Top Row: Cadence Instrument (Left) + 4 Expandable Telemetry StatCards (Right) */}
        <section
          aria-label="Overall progress and learning cadence"
          className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12"
        >
          {/* Learning Cadence & 7-Day Streak Frame */}
          <ViewfinderFrame className="relative overflow-hidden bg-[var(--bg-canvas)] p-6 lg:col-span-5">
            <LidarDotMatrix variant="grid" />

            <div className="relative z-10 flex flex-col gap-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    Learning Cadence
                  </span>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <span className="text-[48px] font-semibold leading-[1.05] tracking-[-0.03em] tabular-nums text-[var(--text-primary)]">
                      {stats.currentStreakDays}
                    </span>
                    <span className="text-sm font-normal text-[var(--text-muted)]">
                      {stats.currentStreakDays === 1 ? "day" : "days"}
                    </span>
                  </div>
                </div>

                <div className="rounded-none border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-right">
                  <div className="font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]">
                    Best Streak
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-normal tabular-nums text-[var(--text-primary)]">
                    {stats.longestStreakDays}d
                  </div>
                </div>
              </div>

              {/* 7-day cadence grid */}
              <div className="grid grid-cols-7 gap-1.5">
                {stats.weeklyActivity.map((day) => (
                  <div
                    key={day.isoDate}
                    className={cn(
                      "flex flex-col items-center gap-2 rounded-none border py-2.5 text-center",
                      day.active
                        ? "border-[var(--accent-primary)]/45 bg-[var(--bg-surface-elevated)] text-[var(--text-primary)]"
                        : "border-[var(--border-hairline)] bg-transparent text-[var(--text-muted)]"
                    )}
                  >
                    <span className="font-mono text-xs uppercase">
                      {day.shortLabel}
                    </span>
                    <span
                      className={cn(
                        "h-[5px] w-[5px] rounded-full",
                        day.active
                          ? "bg-[var(--accent-primary)]"
                          : "bg-[var(--dot-subtle)]"
                      )}
                    />
                  </div>
                ))}
              </div>

              <div className="border-t border-[var(--border-hairline)] pt-4">
                <ProgressBar
                  label={`Cadence milestone (${stats.currentStreakDays}/${stats.nextMilestoneDays} days)`}
                  percentage={stats.streakGoalPct}
                  size="sm"
                />
              </div>
            </div>
          </ViewfinderFrame>

          {/* 2x2 Expandable Telemetry StatCards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7">
            <StatCard
              label="Overall Clinical Score"
              value={stats.overallScorePct}
              unit="%"
              icon={<Award className="h-3.5 w-3.5 text-[var(--accent-primary)]" />}
              expanded={isCompetenciesOpen}
              onAction={() => setIsCompetenciesOpen((prev) => !prev)}
              actionLabel={
                isCompetenciesOpen
                  ? "Hide clinical competency breakdown"
                  : "Show clinical competency breakdown"
              }
              className={cn(isCompetenciesOpen && "sm:col-span-2")}
            >
              {isCompetenciesOpen && (
                <div className="space-y-3.5">
                  <div className="flex items-baseline justify-between font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    <span>Clinical Competencies</span>
                    <span className="tabular-nums text-[var(--accent-secondary)]">
                      Avg {stats.overallScorePct}%
                    </span>
                  </div>
                  <div className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
                    {stats.skillAverages.map((skill) => (
                      <div key={skill.key} className="py-3">
                        <ProgressBar
                          label={skill.label}
                          percentage={skill.percentage}
                          tone={skill.percentage >= 85 ? "primary" : "secondary"}
                          size="sm"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </StatCard>

            <StatCard
              label="Case Completion Rate"
              value={stats.completionRatePct}
              unit="%"
              icon={<Target className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />}
            />

            <StatCard
              label="Consultations Completed"
              value={stats.completedCount}
              unit={stats.completedCount === 1 ? "case" : "cases"}
              icon={
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
              }
              expanded={isConsultationLogOpen}
              onAction={() => setIsConsultationLogOpen((prev) => !prev)}
              actionLabel={
                isConsultationLogOpen
                  ? "Hide consultation log"
                  : "Show consultation log"
              }
              className={cn(isConsultationLogOpen && "sm:col-span-2")}
            >
              {isConsultationLogOpen &&
                (stats.completedSessions.length === 0 ? (
                  <p className="py-3 text-[13px] leading-relaxed text-[var(--text-muted)]">
                    Complete your first consultation to inspect individual
                    session telemetry.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
                    {/* Consultation Log List */}
                    <ul className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)] xl:col-span-5">
                      {stats.completedSessions.map((session) => {
                        const isSelected = activeSession?.id === session.id;
                        return (
                          <li key={session.id}>
                            <button
                              type="button"
                              onClick={() => setSelectedSessionId(session.id)}
                              className={cn(
                                "flex w-full items-center justify-between gap-3 px-2.5 py-3 text-left transition-colors",
                                isSelected
                                  ? "bg-[var(--bg-surface-elevated)]"
                                  : "hover:bg-[var(--bg-surface-hover)]"
                              )}
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <span
                                  className={cn(
                                    "h-[5px] w-[5px] shrink-0 rounded-full",
                                    isSelected
                                      ? "bg-[var(--accent-primary)]"
                                      : "bg-[var(--dot-subtle)]"
                                  )}
                                />
                                <div className="min-w-0">
                                  <div className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                                    {session.patientName}
                                  </div>
                                  <div className="truncate font-mono text-xs tabular-nums text-[var(--text-muted)]">
                                    {session.roleName} · Lv.{session.difficulty}{" "}
                                    · {formatDuration(session.elapsedSeconds)}
                                  </div>
                                </div>
                              </div>

                              <span className="shrink-0 font-mono text-xs tabular-nums text-[var(--accent-primary)]">
                                {session.resolvedMetrics.overallPct}%
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>

                    {/* Selected Consultation Sharp Detail Readout */}
                    {activeSession && (
                      <div className="flex flex-col justify-between gap-4 rounded-none border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] p-5 xl:col-span-7">
                        <div className="space-y-4">
                          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-3.5">
                            <div>
                              <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                                {activeSession.roleName} · Lv.
                                {activeSession.difficulty}
                              </div>
                              <h3 className="mt-1 text-base font-medium text-[var(--text-primary)]">
                                {activeSession.patientName}
                              </h3>
                              <p className="mt-0.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                                {activeSession.patientMeta}
                              </p>
                            </div>

                            <div className="flex flex-col items-end gap-1.5">
                              <span className="font-mono text-2xl font-semibold tracking-[-0.03em] tabular-nums text-[var(--text-primary)]">
                                {activeSession.resolvedMetrics.overallPct}%
                              </span>
                              <div className="flex items-center gap-2.5">
                                <span className="font-mono text-xs uppercase tracking-[0.1em] text-[var(--accent-primary)]">
                                  {
                                    getPerformanceTier(
                                      activeSession.resolvedMetrics.overallPct
                                    ).label
                                  }
                                </span>
                                <TimerBadge
                                  seconds={activeSession.elapsedSeconds}
                                />
                              </div>
                            </div>
                          </div>

                          <div className="space-y-3">
                            <ProgressBar
                              label="History Completeness"
                              percentage={
                                activeSession.resolvedMetrics
                                  .historyCompletenessPct
                              }
                              size="sm"
                            />
                            <ProgressBar
                              label="Rapport & Empathy"
                              percentage={
                                activeSession.resolvedMetrics.rapportEmpathyPct
                              }
                              size="sm"
                            />
                            <ProgressBar
                              label="Question Structure"
                              percentage={
                                activeSession.resolvedMetrics
                                  .questionStructurePct
                              }
                              tone="secondary"
                              size="sm"
                            />
                            <ProgressBar
                              label="Red Flag Recognition"
                              percentage={
                                activeSession.resolvedMetrics
                                  .redFlagRecognitionPct
                              }
                              size="sm"
                            />
                            <ProgressBar
                              label="Next-Step Management"
                              percentage={
                                activeSession.resolvedMetrics
                                  .nextStepManagementPct
                              }
                              tone="secondary"
                              size="sm"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-3 text-xs text-[var(--text-muted)]">
                          <span className="font-mono tabular-nums">
                            {activeSession.messages.length} turns ·{" "}
                            {activeSession.completedAt ??
                              activeSession.updatedAt}
                          </span>
                          <Link
                            href={`/results?sessionId=${encodeURIComponent(activeSession.id)}`}
                            className="font-mono text-xs text-[var(--text-primary)] transition-colors hover:text-[var(--accent-primary)]"
                          >
                            Open full report →
                          </Link>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
            </StatCard>

            <StatCard
              label="Total Practice Time"
              value={stats.totalMinutes}
              unit="min"
              icon={<Clock className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />}
            />
          </div>
        </section>

        {/* Bottom Split: Collapsible Specialty Coverage (Left) + Activity Calendar (Right) */}
        <section
          aria-label="Specialty coverage and activity calendar"
          className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12"
        >
          <div className="lg:col-span-5">
            <CollapsiblePanel
              eyebrow="01 / Disciplines"
              title="Specialty Coverage"
              badge={
                <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                  {stats.specialtyStats.length} departments
                </span>
              }
            >
              <div className="divide-y divide-[var(--border-hairline)]">
                {stats.specialtyStats.map(
                  ({ role, completedCount, averagePct }) => (
                    <div key={role.id} className="py-3 first:pt-0 last:pb-0">
                      <ProgressBar
                        label={role.name}
                        sublabel={
                          completedCount > 0
                            ? `${completedCount} ${completedCount === 1 ? "case" : "cases"}`
                            : "Not yet practiced"
                        }
                        percentage={averagePct}
                        tone={completedCount > 0 ? "primary" : "secondary"}
                        size="sm"
                      />
                    </div>
                  )
                )}
              </div>
            </CollapsiblePanel>
          </div>

          <div className="lg:col-span-7">
            <ActivityCalendar
              sessions={stats.sessions}
              referenceIsoDate={stats.referenceIsoDate}
              className="border-t-0 pt-0"
            />
          </div>
        </section>
      </main>
    </DesktopFrame>
  );
}
