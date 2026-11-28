"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Target,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { getPerformanceTier } from "@/lib/profile-stats";
import { useProfileStats } from "@/hooks/useProfileStats";
import {
  ActivityCalendar,
  CollapsiblePanel,
  LidarDotMatrix,
  MobileFrame,
  MobileFrameHeader,
  ProgressBar,
  StatCard,
  TimerBadge,
  ViewfinderFrame,
} from "@/components/ui";

export function MobileProfileView() {
  const stats = useProfileStats();
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(
    () => stats.completedSessions[0]?.id ?? null
  );
  const [isCompetenciesOpen, setIsCompetenciesOpen] = useState(false);
  const [isConsultationLogOpen, setIsConsultationLogOpen] = useState(false);

  return (
    <MobileFrame label="Practitioner profile and statistics">
      <MobileFrameHeader
        backLabel="Overview"
        backHref="/"
        center={
          <span className="text-xs font-normal text-[var(--text-primary)]">
            Clinical Archive
          </span>
        }
        right={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-input)] px-2.5 py-0.5 font-mono text-xs tabular-nums text-[var(--text-primary)]">
            <span className="h-[5px] w-[5px] rounded-full bg-[var(--accent-primary)]" />
            {stats.currentStreakDays}d
          </span>
        }
        showProfileButton={false}
      />

      <div className="flex-1 space-y-6 overflow-y-auto px-4 py-5">
        {/* Compact Cadence Frame */}
        <ViewfinderFrame className="relative overflow-hidden bg-[var(--bg-canvas)] px-4 py-4">
          <LidarDotMatrix variant="grid" />

          <div className="relative z-10 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  Learning Cadence
                </span>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="text-3xl font-medium leading-[1.05] tracking-[-0.035em] tabular-nums text-[var(--text-primary)]">
                    {stats.currentStreakDays}
                  </span>
                  <span className="text-xs text-[var(--text-muted)]">
                    {stats.currentStreakDays === 1 ? "day" : "days"}
                  </span>
                </div>
              </div>

              <div className="rounded-none border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-right">
                <div className="font-mono text-xs uppercase text-[var(--text-muted)]">
                  Best
                </div>
                <div className="font-mono text-xs tabular-nums text-[var(--text-primary)]">
                  {stats.longestStreakDays}d
                </div>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1">
              {stats.weeklyActivity.map((day) => (
                <div
                  key={day.isoDate}
                  className={cn(
                    "flex flex-col items-center gap-1.5 rounded-none border py-1.5 text-center",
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

            <ProgressBar
              label={`Cadence (${stats.currentStreakDays}/${stats.nextMilestoneDays}d)`}
              percentage={stats.streakGoalPct}
              size="sm"
            />
          </div>
        </ViewfinderFrame>

        {/* 2x2 Expandable StatCards */}
        <div className="grid grid-cols-2 gap-3">
          <StatCard
            label="Overall Score"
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
            className={cn("p-4", isCompetenciesOpen && "col-span-2")}
          >
            {isCompetenciesOpen && (
              <div className="divide-y divide-[var(--border-hairline)]">
                {stats.skillAverages.map((skill) => (
                  <div key={skill.key} className="py-2.5 first:pt-0 last:pb-0">
                    <ProgressBar
                      label={skill.label}
                      percentage={skill.percentage}
                      tone={skill.percentage >= 85 ? "primary" : "secondary"}
                      size="sm"
                    />
                  </div>
                ))}
              </div>
            )}
          </StatCard>

          <StatCard
            label="Completion"
            value={stats.completionRatePct}
            unit="%"
            icon={<Target className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />}
            className="p-4"
          />

          <StatCard
            label="Completed"
            value={stats.completedCount}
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
            className={cn("p-4", isConsultationLogOpen && "col-span-2")}
          >
            {isConsultationLogOpen &&
              (stats.completedSessions.length === 0 ? (
                <p className="py-2 text-xs leading-relaxed text-[var(--text-muted)]">
                  Finish a consultation to inspect individual percentages here.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
                  {stats.completedSessions.map((session) => {
                    const isExpanded = expandedSessionId === session.id;
                    return (
                      <li key={session.id}>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSessionId(isExpanded ? null : session.id)
                          }
                          className={cn(
                            "flex w-full items-center justify-between gap-2 px-1.5 py-2.5 text-left transition-colors",
                            isExpanded
                              ? "bg-[var(--bg-surface-elevated)]"
                              : "hover:bg-[var(--bg-surface-hover)]"
                          )}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className={cn(
                                "h-[5px] w-[5px] shrink-0 rounded-full",
                                isExpanded
                                  ? "bg-[var(--accent-primary)]"
                                  : "bg-[var(--dot-subtle)]"
                              )}
                            />
                            <div className="min-w-0">
                              <div className="truncate text-[13px] font-normal text-[var(--text-primary)]">
                                {session.patientName}
                              </div>
                              <div className="truncate font-mono text-xs tabular-nums text-[var(--text-muted)]">
                                {session.roleName} · Lv.{session.difficulty}
                              </div>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <span className="font-mono text-xs tabular-nums text-[var(--accent-primary)]">
                              {session.resolvedMetrics.overallPct}%
                            </span>
                            {isExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                            )}
                          </div>
                        </button>

                        {isExpanded && (
                          <div className="space-y-2.5 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-3 py-3">
                            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                              <span className="font-mono text-xs uppercase tracking-[0.1em] text-[var(--accent-primary)]">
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
                              tone="secondary"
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
                              tone="secondary"
                              size="sm"
                            />

                            <div className="border-t border-[var(--border-hairline)] pt-2 text-right">
                              <Link
                                href={`/results?sessionId=${encodeURIComponent(session.id)}`}
                                className="font-mono text-xs text-[var(--text-primary)] hover:text-[var(--accent-primary)]"
                              >
                                Open full report →
                              </Link>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ))}
          </StatCard>

          <StatCard
            label="Practice"
            value={stats.totalMinutes}
            unit="m"
            icon={<Clock className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />}
            className="p-4"
          />
        </div>

        {/* Collapsible Specialty Coverage */}
        <CollapsiblePanel
          eyebrow="01 / Disciplines"
          title="Specialty Coverage"
          badge={
            <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
              {stats.specialtyStats.length}
            </span>
          }
        >
          <div className="divide-y divide-[var(--border-hairline)]">
            {stats.specialtyStats.map(({ role, completedCount, averagePct }) => (
              <div key={role.id} className="py-2.5 first:pt-0 last:pb-0">
                <ProgressBar
                  label={role.name}
                  sublabel={completedCount > 0 ? `(${completedCount})` : undefined}
                  percentage={averagePct}
                  tone={completedCount > 0 ? "primary" : "secondary"}
                  size="sm"
                />
              </div>
            ))}
          </div>
        </CollapsiblePanel>

        <ActivityCalendar
          compact
          sessions={stats.sessions}
          referenceIsoDate={stats.referenceIsoDate}
        />
      </div>
    </MobileFrame>
  );
}
