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
  Button,
  DesktopFrame,
  DesktopHeader,
  Panel,
  ProgressBar,
  SlideOverDrawer,
  StatCard,
  TimerBadge,
} from "@/components/ui";

type ProfileDrawer = "score" | "consultations" | null;

export function DesktopProfileView() {
  const stats = useProfileStats();
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
    null
  );
  const [activeDrawer, setActiveDrawer] = useState<ProfileDrawer>(null);

  const activeSession = useMemo(() => {
    if (stats.completedSessions.length === 0) return undefined;
    return (
      stats.completedSessions.find((s) => s.id === selectedSessionId) ??
      stats.completedSessions[0]
    );
  }, [stats.completedSessions, selectedSessionId]);

  const topSkill = useMemo(() => {
    if (stats.completedCount === 0 || stats.skillAverages.length === 0) {
      return null;
    }
    return [...stats.skillAverages].sort((a, b) => b.percentage - a.percentage)[0];
  }, [stats.completedCount, stats.skillAverages]);

  return (
    <DesktopFrame
      label="Practitioner profile and performance statistics"
      className="h-dvh overflow-hidden"
    >
      <DesktopHeader
        brand="Clinico"
        subtitle="Learning Profile"
        backLabel="Dashboard"
        backHref="/"
        className="shrink-0"
      />

      <main className="flex min-h-0 w-full flex-1 flex-col gap-3 overflow-hidden px-6 py-3 sm:px-8 lg:px-12 lg:py-3.5">
        {/* Editorial Section Header matching Dashboard & Specialties */}
        <div className="flex shrink-0 flex-col gap-0.5">
          <span className="font-mono text-[10px] uppercase tracking-widest text-secondary">
            Practitioner Telemetry
          </span>
          <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
            Learning Profile
          </h1>
        </div>

        {/* Row 1: Slimmer Profile Card (5/12) + Compact Clinical Consistency Hero (7/12) */}
        <section
          aria-label="Student profile and learning streak"
          className="grid shrink-0 grid-cols-1 items-stretch gap-3.5 lg:grid-cols-12"
        >
          <div className="lg:col-span-5">
            <ProfileCard className="h-full" />
          </div>

          <Panel className="flex h-full flex-col justify-between gap-2.5 p-3.5 lg:col-span-7 lg:px-5 lg:py-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-primary/40 bg-primary/10 text-primary">
                  <Flame className="h-4.5 w-4.5" />
                </div>
                <div>
                  <span className="block font-mono text-[10px] uppercase tracking-widest text-secondary">
                    Clinical Consistency
                  </span>
                  <h2 className="text-lg font-semibold leading-tight tracking-tight text-foreground">
                    {stats.currentStreakDays}{" "}
                    {stats.currentStreakDays === 1 ? "Day" : "Days"}
                  </h2>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="hidden w-40 sm:block xl:w-48">
                  <ProgressBar
                    label={`Goal ${stats.currentStreakDays}/${stats.nextMilestoneDays}d`}
                    percentage={stats.streakGoalPct}
                    size="sm"
                  />
                </div>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-foreground dark:text-primary">
                  Best {stats.longestStreakDays}d
                </span>
              </div>
            </div>

            {/* 7-day horizontal visual streak tracker */}
            <div className="grid grid-cols-7 gap-2">
              {stats.weeklyActivity.map((day) => (
                <div
                  key={day.isoDate}
                  className={cn(
                    "flex items-center justify-center gap-1.5 rounded-lg border py-1.5 text-center transition-colors",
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
                      "h-2 w-2 rounded-full",
                      day.active ? "bg-primary" : "bg-border-strong"
                    )}
                  />
                </div>
              ))}
            </div>
          </Panel>
        </section>

        {/* Row 2: 4 Fixed StatCards in a single unified row (details open in right drawer) */}
        <section
          aria-label="Clinical performance metrics"
          className="grid shrink-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
        >
          <StatCard
            label="Overall Clinical Score"
            value={`${stats.overallScorePct}%`}
            icon={<Award className="h-4 w-4 text-primary" />}
            expanded={activeDrawer === "score"}
            onAction={() =>
              setActiveDrawer((prev) => (prev === "score" ? null : "score"))
            }
            actionLabel="Open overall clinical score breakdown"
            className="justify-between p-3.5"
          />

          <StatCard
            label="Case Completion Rate"
            value={`${stats.completionRatePct}%`}
            icon={<Target className="h-4 w-4 text-secondary" />}
            className="justify-between p-3.5"
          />

          <StatCard
            label="Consultations Completed"
            value={stats.completedCount}
            icon={<CheckCircle2 className="h-4 w-4 text-primary" />}
            expanded={activeDrawer === "consultations"}
            onAction={() =>
              setActiveDrawer((prev) =>
                prev === "consultations" ? null : "consultations"
              )
            }
            actionLabel="Open completed consultations breakdown"
            className="justify-between p-3.5"
          />

          <StatCard
            label="Total Practice Time"
            value={`${stats.totalMinutes} min`}
            icon={<Clock className="h-4 w-4 text-secondary" />}
            className="justify-between p-3.5"
          />
        </section>

        {/* Row 3: Specialty Breakdown (Left) + Activity Calendar (Right) */}
        <section
          aria-label="Specialty breakdown and activity calendar"
          className="grid min-h-0 flex-1 grid-cols-1 gap-3.5 overflow-hidden lg:grid-cols-12"
        >
          <div className="flex min-h-0 flex-col lg:col-span-5">
            <Panel className="flex h-full min-h-0 flex-col overflow-hidden">
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-5 py-3">
                <div className="flex items-center gap-2.5">
                  <TrendingUp className="h-4 w-4 text-secondary" />
                  <h2 className="text-base font-semibold text-foreground">
                    Specialty Breakdown
                  </h2>
                </div>
                <span className="rounded-full border border-border bg-surface-muted/60 px-2.5 py-0.5 font-mono text-[11px] text-muted">
                  6 Departments
                </span>
              </div>

              <div className="flex min-h-0 flex-1 flex-col justify-between gap-2.5 overflow-y-auto px-5 py-4">
                {stats.specialtyStats.map(
                  ({ role, completedCount, averagePct }) => {
                    const Icon = role.icon;
                    return (
                      <div key={role.id} className="flex items-center gap-3">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary dark:border-border dark:bg-background/70">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <ProgressBar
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
                        </div>
                      </div>
                    );
                  }
                )}
              </div>
            </Panel>
          </div>

          <div className="flex min-h-0 flex-col lg:col-span-7">
            <ActivityCalendar
              sessions={stats.sessions}
              referenceIsoDate={stats.referenceIsoDate}
              className="h-full min-h-0 overflow-y-auto"
            />
          </div>
        </section>
      </main>

      {/* Slide-Over Drawer: Overall Clinical Score */}
      <SlideOverDrawer
        open={activeDrawer === "score"}
        onClose={() => setActiveDrawer(null)}
        eyebrow="Clinical Performance"
        title="Overall Clinical Score"
        icon={<Award className="h-5 w-5" />}
        badge={
          <span className="rounded-full border border-primary/40 bg-primary/10 px-2.5 py-0.5 font-mono text-xs font-semibold text-foreground dark:text-primary">
            {stats.overallScorePct}% avg
          </span>
        }
        width="md"
      >
        <div className="space-y-6">
          {/* Corner-bracketed KPI strip */}
          <div className="relative px-4 py-3">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-0 h-2.5 w-2.5 border-l border-t border-border-strong"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-0 top-0 h-2.5 w-2.5 border-r border-t border-border-strong"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-0 h-2.5 w-2.5 border-b border-l border-border-strong"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 right-0 h-2.5 w-2.5 border-b border-r border-border-strong"
            />
            <dl className="grid grid-cols-3 divide-x divide-border">
              <div className="pr-3">
                <dt className="text-[11px] text-muted">Evaluated</dt>
                <dd className="mt-1 font-mono text-base font-semibold tabular-nums text-foreground">
                  {stats.completedCount} cases
                </dd>
              </div>
              <div className="px-3">
                <dt className="text-[11px] text-muted">Completion</dt>
                <dd className="mt-1 font-mono text-base font-semibold tabular-nums text-foreground">
                  {stats.completionRatePct}%
                </dd>
              </div>
              <div className="pl-3">
                <dt className="text-[11px] text-muted">Top Skill</dt>
                <dd className="mt-1 truncate font-mono text-base font-semibold text-foreground">
                  {topSkill ? `${topSkill.percentage}%` : "—"}
                </dd>
              </div>
            </dl>
          </div>

          <Panel className="space-y-4 p-5">
            {stats.skillAverages.map((skill) => (
              <ProgressBar
                key={skill.key}
                label={skill.label}
                percentage={skill.percentage}
                tone={skill.percentage >= 85 ? "primary" : "secondary"}
                size="md"
              />
            ))}
          </Panel>

          <div className="flex justify-end">
            <Button
              variant="outline"
              size="sm"
              className="rounded-full px-4"
              onClick={() => setActiveDrawer("consultations")}
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
              View Consultations ({stats.completedCount})
            </Button>
          </div>
        </div>
      </SlideOverDrawer>

      {/* Slide-Over Drawer: Consultations Completed */}
      <SlideOverDrawer
        open={activeDrawer === "consultations"}
        onClose={() => setActiveDrawer(null)}
        eyebrow="Consultation Archive"
        title="Consultations Completed"
        icon={<CheckCircle2 className="h-5 w-5" />}
        badge={
          <span className="rounded-full border border-primary/40 bg-primary/10 px-2.5 py-0.5 font-mono text-xs font-semibold text-foreground dark:text-primary">
            {stats.completedCount}
          </span>
        }
        width="lg"
      >
        {stats.completedSessions.length === 0 ? (
          <Panel className="p-8 text-center text-sm text-muted">
            Complete your first consultation to see individual breakdown stats.
          </Panel>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* List of completed consultations */}
              <ul className="max-h-[calc(100dvh-13rem)] space-y-2.5 overflow-y-auto pr-1 lg:col-span-5">
                {stats.completedSessions.map((session) => {
                  const isSelected = activeSession?.id === session.id;
                  return (
                    <li key={session.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedSessionId(session.id)}
                        className={cn(
                          "flex w-full items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-colors",
                          isSelected
                            ? "border-primary bg-surface-elevated shadow-subtle ring-1 ring-primary/30"
                            : "border-border bg-surface hover:border-primary/45 hover:bg-surface-elevated"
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

                        <span className="shrink-0 rounded-full border border-primary/40 bg-primary/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-foreground dark:text-primary">
                          {session.resolvedMetrics.overallPct}%
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>

              {/* Selected individual consultation detailed percentages */}
              {activeSession && (
                <Panel className="flex flex-col justify-between gap-5 p-5 lg:col-span-7">
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-2.5 border-b border-border pb-4">
                      <div>
                        <span className="font-mono text-[10px] uppercase tracking-wider text-secondary">
                          {activeSession.roleName}
                        </span>
                        <h3 className="text-lg font-semibold tracking-tight text-foreground">
                          {activeSession.patientName}
                        </h3>
                        <p className="text-xs text-muted">
                          {activeSession.patientMeta} · Difficulty Lv.
                          {activeSession.difficulty}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <TimerBadge seconds={activeSession.elapsedSeconds} />
                        <span className="rounded-full border border-secondary/40 bg-secondary/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-secondary">
                          {
                            getPerformanceTier(
                              activeSession.resolvedMetrics.overallPct
                            ).label
                          }
                        </span>
                        <span className="rounded-full border border-primary/40 bg-primary/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-foreground dark:text-primary">
                          {activeSession.resolvedMetrics.overallPct}% Overall
                        </span>
                      </div>
                    </div>

                    <div className="space-y-3.5">
                      <ProgressBar
                        label="History Completeness"
                        percentage={
                          activeSession.resolvedMetrics.historyCompletenessPct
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
                          activeSession.resolvedMetrics.questionStructurePct
                        }
                        size="sm"
                      />
                      <ProgressBar
                        label="Red Flag Recognition"
                        percentage={
                          activeSession.resolvedMetrics.redFlagRecognitionPct
                        }
                        size="sm"
                      />
                      <ProgressBar
                        label="Next-Step Management"
                        percentage={
                          activeSession.resolvedMetrics.nextStepManagementPct
                        }
                        size="sm"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-border pt-3 text-[11px] text-muted">
                    <span>
                      {activeSession.messages.length} conversation turns
                    </span>
                    <span className="font-mono">
                      {activeSession.completedAt ?? activeSession.updatedAt}
                    </span>
                  </div>
                </Panel>
              )}
            </div>

            <div className="flex justify-end">
              <Button
                variant="outline"
                size="sm"
                className="rounded-full px-4"
                onClick={() => setActiveDrawer("score")}
              >
                <Award className="h-3.5 w-3.5 text-primary" />
                View Overall Clinical Score ({stats.overallScorePct}%)
              </Button>
            </div>
          </div>
        )}
      </SlideOverDrawer>
    </DesktopFrame>
  );
}
