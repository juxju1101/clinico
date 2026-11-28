"use client";

import { useState } from "react";
import {
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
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
  CollapsiblePanel,
  MobileFrame,
  MobileFrameHeader,
  Panel,
  ProgressBar,
  SlideOverDrawer,
  StatCard,
  TimerBadge,
} from "@/components/ui";

type MobileProfileDrawer = "score" | "consultations" | null;

export function MobileProfileView() {
  const stats = useProfileStats();
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(
    () => stats.completedSessions[0]?.id ?? null
  );
  const [activeDrawer, setActiveDrawer] = useState<MobileProfileDrawer>(null);

  return (
    <MobileFrame label="Practitioner profile and statistics">
      <MobileFrameHeader
        backLabel="Dashboard"
        backHref="/"
        center={
          <span className="text-xs font-semibold text-foreground">
            My Profile
          </span>
        }
        right={
          <span className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 font-mono text-[11px] font-medium text-foreground dark:text-primary">
            <Flame className="h-3 w-3 text-primary" />
            {stats.currentStreakDays}d
          </span>
        }
        showProfileButton={false}
      />

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        <ProfileCard compact />

        {/* Streak Card */}
        <Panel className="space-y-3.5 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary/40 bg-primary/10 text-primary">
                <Flame className="h-5 w-5" />
              </div>
              <div>
                <span className="font-mono text-[10px] uppercase tracking-wider text-secondary">
                  Learning Streak
                </span>
                <div className="text-lg font-semibold text-foreground">
                  {stats.currentStreakDays}{" "}
                  {stats.currentStreakDays === 1 ? "Day" : "Days"}
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-border bg-surface-muted/60 px-2.5 py-1 text-right">
              <div className="font-mono text-[9px] uppercase text-muted">
                Best
              </div>
              <div className="font-mono text-xs font-semibold text-foreground">
                {stats.longestStreakDays}d
              </div>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {stats.weeklyActivity.map((day) => (
              <div
                key={day.isoDate}
                className={cn(
                  "flex flex-col items-center gap-1 rounded-lg border py-1.5 text-center",
                  day.active
                    ? "border-primary/50 bg-primary/10 text-foreground"
                    : "border-border bg-surface-muted/40 text-muted"
                )}
              >
                <span className="font-mono text-[9px] uppercase">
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

          <ProgressBar
            label={`Next Goal (${stats.currentStreakDays}/${stats.nextMilestoneDays}d)`}
            percentage={stats.streakGoalPct}
            size="sm"
          />
        </Panel>

        {/* General Overview Stats (Fixed 2x2 Grid, details open in right drawer) */}
        <div className="grid grid-cols-2 gap-2.5">
          <StatCard
            label="Overall Score"
            value={`${stats.overallScorePct}%`}
            icon={<Award className="h-3.5 w-3.5 text-primary" />}
            expanded={activeDrawer === "score"}
            onAction={() =>
              setActiveDrawer((prev) => (prev === "score" ? null : "score"))
            }
            actionLabel="Open overall clinical score breakdown"
            className="p-3.5"
          />

          <StatCard
            label="Completion"
            value={`${stats.completionRatePct}%`}
            icon={<Target className="h-3.5 w-3.5 text-secondary" />}
            className="p-3.5"
          />

          <StatCard
            label="Completed"
            value={stats.completedCount}
            icon={<CheckCircle2 className="h-3.5 w-3.5 text-primary" />}
            expanded={activeDrawer === "consultations"}
            onAction={() =>
              setActiveDrawer((prev) =>
                prev === "consultations" ? null : "consultations"
              )
            }
            actionLabel="Open completed consultations breakdown"
            className="p-3.5"
          />

          <StatCard
            label="Practice Time"
            value={`${stats.totalMinutes}m`}
            icon={<Clock className="h-3.5 w-3.5 text-secondary" />}
            className="p-3.5"
          />
        </div>

        {/* Specialty Breakdown */}
        <CollapsiblePanel
          compact
          defaultOpen
          title="Specialty Breakdown"
          icon={<TrendingUp className="h-3.5 w-3.5 text-secondary" />}
          badge={
            <span className="rounded-full border border-border bg-surface-muted/60 px-2 py-0.5 font-mono text-[10px] text-muted">
              6 Departments
            </span>
          }
        >
          <div className="space-y-3">
            {stats.specialtyStats.map(({ role, completedCount, averagePct }) => {
              const Icon = role.icon;
              return (
                <div key={role.id} className="flex items-center gap-2.5">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary dark:border-border dark:bg-background/70">
                    <Icon className="h-3.5 w-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <ProgressBar
                      label={role.name}
                      sublabel={completedCount > 0 ? `(${completedCount})` : undefined}
                      percentage={averagePct}
                      tone={completedCount > 0 ? "primary" : "secondary"}
                      size="sm"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </CollapsiblePanel>

        {/* Calendar underneath Specialty Breakdown */}
        <ActivityCalendar
          compact
          sessions={stats.sessions}
          referenceIsoDate={stats.referenceIsoDate}
        />
      </div>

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
      >
        <div className="space-y-5">
          <Panel className="space-y-3.5 p-4">
            {stats.skillAverages.map((skill) => (
              <ProgressBar
                key={skill.key}
                label={skill.label}
                percentage={skill.percentage}
                tone={skill.percentage >= 85 ? "primary" : "secondary"}
                size="sm"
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
      >
        {stats.completedSessions.length === 0 ? (
          <Panel className="p-6 text-center text-xs text-muted">
            Finish a consultation to see individual percentages here.
          </Panel>
        ) : (
          <div className="space-y-4">
            <ul className="space-y-2.5">
              {stats.completedSessions.map((session) => {
                const isExpanded = expandedSessionId === session.id;
                return (
                  <li key={session.id}>
                    <Panel className="overflow-hidden">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedSessionId(isExpanded ? null : session.id)
                        }
                        className="flex w-full items-center justify-between gap-2 p-3.5 text-left"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-foreground">
                            {session.patientName}
                          </div>
                          <div className="truncate text-[11px] text-muted">
                            {session.roleName} · Lv.{session.difficulty} ·{" "}
                            {session.updatedAt}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <span className="rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-foreground dark:text-primary">
                            {session.resolvedMetrics.overallPct}%
                          </span>
                          {isExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5 text-muted" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 text-muted" />
                          )}
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="space-y-2.5 border-t border-border bg-surface-muted/40 px-3.5 py-3">
                          <div className="flex items-center justify-between text-[11px] text-muted">
                            <span className="rounded-full border border-secondary/40 bg-secondary/10 px-2 py-0.5 font-mono text-[10px] font-medium text-secondary">
                              {
                                getPerformanceTier(
                                  session.resolvedMetrics.overallPct
                                ).label
                              }
                            </span>
                            <TimerBadge seconds={session.elapsedSeconds} />
                          </div>

                          <ProgressBar
                            label="History Completeness"
                            percentage={
                              session.resolvedMetrics.historyCompletenessPct
                            }
                            size="sm"
                          />
                          <ProgressBar
                            label="Rapport & Empathy"
                            percentage={
                              session.resolvedMetrics.rapportEmpathyPct
                            }
                            size="sm"
                          />
                          <ProgressBar
                            label="Question Structure"
                            percentage={
                              session.resolvedMetrics.questionStructurePct
                            }
                            size="sm"
                          />
                          <ProgressBar
                            label="Red Flag Recognition"
                            percentage={
                              session.resolvedMetrics.redFlagRecognitionPct
                            }
                            size="sm"
                          />
                          <ProgressBar
                            label="Next-Step Management"
                            percentage={
                              session.resolvedMetrics.nextStepManagementPct
                            }
                            size="sm"
                          />
                        </div>
                      )}
                    </Panel>
                  </li>
                );
              })}
            </ul>

            <div className="flex justify-end">
              <Button
                variant="outline"
                size="sm"
                className="rounded-full px-4"
                onClick={() => setActiveDrawer("score")}
              >
                <Award className="h-3.5 w-3.5 text-primary" />
                View Overall Score ({stats.overallScorePct}%)
              </Button>
            </div>
          </div>
        )}
      </SlideOverDrawer>
    </MobileFrame>
  );
}
