"use client";

import { useMemo, useState } from "react";
import {
  Award,
  CheckCircle2,
  Clock,
  Flame,
  Target,
  TrendingUp,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { getPerformanceTier } from "@/lib/profile-stats";
import { useProfileStats } from "@/hooks/useProfileStats";
import { ProfileCard } from "@/components/profile/ProfileCard";
import {
  ActivityCalendar,
  CollapsiblePanel,
  DesktopFrame,
  DesktopHeader,
  Panel,
  ProgressBar,
  StatCard,
  TimerBadge,
} from "@/components/ui";

export function DesktopProfileView() {
  const stats = useProfileStats();
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
    null
  );
  const [isPercentagesOpen, setIsPercentagesOpen] = useState(false);
  const [isIndividualStatsOpen, setIsIndividualStatsOpen] = useState(false);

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
        brand="Avelios"
        subtitle="Learning Profile"
        backLabel="Dashboard"
        backHref="/"
        showProfileButton={false}
        right={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-3 py-1 font-mono text-xs font-medium text-foreground dark:text-primary">
            <Flame className="h-3.5 w-3.5 text-primary" />
            {stats.currentStreakDays}d Streak
          </span>
        }
      />

      <main className="flex w-full flex-1 flex-col gap-8 px-6 py-8 sm:px-8 lg:px-12">
        <section aria-label="Student profile">
          <ProfileCard />
        </section>

        {/* Top Row: Streak Hero + General Percentage Stat Cards */}
        <section
          aria-label="Overall progress and learning streak"
          className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12"
        >
          {/* Learning Streak Card */}
          <Panel className="flex flex-col justify-between gap-5 p-6 lg:col-span-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-primary/40 bg-primary/10 text-primary">
                  <Flame className="h-6 w-6" />
                </div>
                <div>
                  <span className="font-mono text-[11px] uppercase tracking-wider text-secondary">
                    Learning Streak
                  </span>
                  <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                    {stats.currentStreakDays}{" "}
                    {stats.currentStreakDays === 1 ? "Day" : "Days"}
                  </h1>
                </div>
              </div>

              <div className="rounded-xl border border-border bg-surface-muted/60 px-3 py-1.5 text-right">
                <div className="font-mono text-[10px] uppercase tracking-wider text-muted">
                  Best Streak
                </div>
                <div className="font-mono text-sm font-semibold text-foreground">
                  {stats.longestStreakDays}d
                </div>
              </div>
            </div>

            {/* 7-day visual streak tracker */}
            <div className="grid grid-cols-7 gap-2">
              {stats.weeklyActivity.map((day) => (
                <div
                  key={day.isoDate}
                  className={cn(
                    "flex flex-col items-center gap-1.5 rounded-xl border py-2.5 text-center transition-colors",
                    day.active
                      ? "border-primary/50 bg-primary/10 text-foreground"
                      : "border-border bg-surface-muted/40 text-muted"
                  )}
                >
                  <span className="font-mono text-[10px] uppercase">
                    {day.shortLabel}
                  </span>
                  <span
                    className={cn(
                      "h-2.5 w-2.5 rounded-full",
                      day.active ? "bg-primary" : "bg-border-strong"
                    )}
                  />
                </div>
              ))}
            </div>

            <div className="border-t border-border pt-4">
              <ProgressBar
                label={`Milestone Goal (${stats.currentStreakDays}/${stats.nextMilestoneDays} days)`}
                percentage={stats.streakGoalPct}
                size="sm"
              />
            </div>
          </Panel>

          {/* 4 Overall StatCards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7">
            <StatCard
              label="Overall Clinical Score"
              value={`${stats.overallScorePct}%`}
              icon={<Award className="h-4 w-4 text-primary" />}
              expanded={isPercentagesOpen}
              onAction={() => setIsPercentagesOpen((prev) => !prev)}
              actionLabel={
                isPercentagesOpen
                  ? "Hide overall clinical percentages"
                  : "Show overall clinical percentages"
              }
              className={cn(
                "justify-between p-5",
                isPercentagesOpen && "sm:col-span-2"
              )}
            >
              {isPercentagesOpen && (
                <div className="space-y-3.5">
                  {stats.skillAverages.map((skill) => (
                    <ProgressBar
                      key={skill.key}
                      label={skill.label}
                      percentage={skill.percentage}
                      tone={skill.percentage >= 85 ? "primary" : "secondary"}
                      size="sm"
                    />
                  ))}
                </div>
              )}
            </StatCard>

            <StatCard
              label="Case Completion Rate"
              value={`${stats.completionRatePct}%`}
              icon={<Target className="h-4 w-4 text-secondary" />}
              className="justify-between p-5"
            />

            <StatCard
              label="Consultations Completed"
              value={stats.completedCount}
              icon={<CheckCircle2 className="h-4 w-4 text-primary" />}
              expanded={isIndividualStatsOpen}
              onAction={() => setIsIndividualStatsOpen((prev) => !prev)}
              actionLabel={
                isIndividualStatsOpen
                  ? "Hide individual consultation stats"
                  : "Show individual consultation stats"
              }
              className={cn(
                "justify-between p-5",
                isIndividualStatsOpen && "sm:col-span-2"
              )}
            >
              {isIndividualStatsOpen &&
                (stats.completedSessions.length === 0 ? (
                  <p className="py-4 text-center text-xs text-muted">
                    Complete your first consultation to see individual breakdown
                    stats.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
                    {/* List of completed consultations */}
                    <ul className="space-y-2 xl:col-span-5">
                      {stats.completedSessions.map((session) => {
                        const isSelected = activeSession?.id === session.id;
                        return (
                          <li key={session.id}>
                            <button
                              type="button"
                              onClick={() => setSelectedSessionId(session.id)}
                              className={cn(
                                "flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition-colors",
                                isSelected
                                  ? "border-primary bg-surface-elevated shadow-subtle"
                                  : "border-border bg-surface hover:border-border-strong hover:bg-surface-elevated"
                              )}
                            >
                              <div className="min-w-0">
                                <div className="truncate text-xs font-semibold text-foreground">
                                  {session.patientName}
                                </div>
                                <div className="truncate text-[11px] text-muted">
                                  {session.roleName} · Lv.{session.difficulty}
                                </div>
                                <div className="mt-0.5 font-mono text-[10px] text-muted">
                                  {session.updatedAt}
                                </div>
                              </div>

                              <span className="shrink-0 rounded-lg border border-primary/40 bg-primary/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-foreground dark:text-primary">
                                {session.resolvedMetrics.overallPct}%
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>

                    {/* Selected individual consultation detailed percentages */}
                    {activeSession && (
                      <div className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-surface-muted/40 p-4 xl:col-span-7">
                        <div className="space-y-3.5">
                          <div className="flex flex-wrap items-start justify-between gap-2.5 border-b border-border pb-3">
                            <div>
                              <span className="font-mono text-[10px] uppercase tracking-wider text-secondary">
                                {activeSession.roleName}
                              </span>
                              <h3 className="text-base font-semibold text-foreground">
                                {activeSession.patientName}
                              </h3>
                              <p className="text-xs text-muted">
                                {activeSession.patientMeta} · Difficulty Lv.
                                {activeSession.difficulty}
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <TimerBadge
                                seconds={activeSession.elapsedSeconds}
                              />
                              <span className="rounded-full border border-secondary/40 bg-secondary/10 px-2 py-0.5 font-mono text-[11px] font-medium text-secondary">
                                {
                                  getPerformanceTier(
                                    activeSession.resolvedMetrics.overallPct
                                  ).label
                                }
                              </span>
                              <span className="rounded-full border border-primary/40 bg-primary/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-foreground dark:text-primary">
                                {activeSession.resolvedMetrics.overallPct}%
                                Overall
                              </span>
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
                              size="sm"
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-between border-t border-border pt-2.5 text-[11px] text-muted">
                          <span>
                            {activeSession.messages.length} conversation turns
                          </span>
                          <span className="font-mono">
                            {activeSession.completedAt ??
                              activeSession.updatedAt}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
            </StatCard>

            <StatCard
              label="Total Practice Time"
              value={`${stats.totalMinutes} min`}
              icon={<Clock className="h-4 w-4 text-secondary" />}
              className="justify-between p-5"
            />
          </div>
        </section>

        {/* Bottom Split: Specialty Breakdown (Left) + Activity Calendar (Right) */}
        <section
          aria-label="Specialty breakdown and activity calendar"
          className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12"
        >
          <div className="lg:col-span-5">
            <CollapsiblePanel
              title="Specialty Breakdown"
              icon={<TrendingUp className="h-4 w-4 text-secondary" />}
              badge={
                <span className="font-mono text-xs text-muted">
                  6 Departments
                </span>
              }
            >
              <div className="space-y-3.5">
                {stats.specialtyStats.map(
                  ({ role, completedCount, averagePct }) => (
                    <ProgressBar
                      key={role.id}
                      label={role.name}
                      sublabel={
                        completedCount > 0
                          ? `${completedCount} case${completedCount === 1 ? "" : "s"}`
                          : "Not yet practiced"
                      }
                      percentage={averagePct}
                      tone={completedCount > 0 ? "primary" : "secondary"}
                      size="sm"
                    />
                  )
                )}
              </div>
            </CollapsiblePanel>
          </div>

          <div className="lg:col-span-7">
            <ActivityCalendar
              sessions={stats.sessions}
              referenceIsoDate={stats.referenceIsoDate}
            />
          </div>
        </section>
      </main>
    </DesktopFrame>
  );
}
