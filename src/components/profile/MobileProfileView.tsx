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
        backLabel="Dashboard"
        backHref="/"
        center={
          <span className="text-xs font-normal text-[#F3F5F7]">
            Clinical Archive
          </span>
        }
        right={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] px-2.5 py-0.5 font-mono text-[10px] tabular-nums text-[#F3F5F7]">
            <span className="h-[5px] w-[5px] rounded-full bg-[#C2F038]" />
            {stats.currentStreakDays}d
          </span>
        }
        showProfileButton={false}
      />

      <div className="flex-1 space-y-6 overflow-y-auto px-4 py-5">
        {/* Compact Cadence Frame */}
        <ViewfinderFrame className="relative overflow-hidden bg-[#0B0E11] px-4 py-4">
          <LidarDotMatrix variant="grid" />

          <div className="relative z-10 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-[#646D78]">
                  Learning Cadence
                </span>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="text-3xl font-light leading-none tracking-[-0.03em] tabular-nums text-[#F3F5F7]">
                    {stats.currentStreakDays}
                  </span>
                  <span className="text-xs text-[#646D78]">
                    {stats.currentStreakDays === 1 ? "day" : "days"}
                  </span>
                </div>
              </div>

              <div className="rounded-none border border-white/[0.08] bg-[#11151A] px-2.5 py-1.5 text-right">
                <div className="font-mono text-[9px] uppercase text-[#646D78]">
                  Best
                </div>
                <div className="font-mono text-xs tabular-nums text-[#F3F5F7]">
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
                      ? "border-[#C2F038]/40 bg-[#11151A] text-[#F3F5F7]"
                      : "border-white/[0.08] bg-transparent text-[#646D78]"
                  )}
                >
                  <span className="font-mono text-[9px] uppercase">
                    {day.shortLabel}
                  </span>
                  <span
                    className={cn(
                      "h-[5px] w-[5px] rounded-full",
                      day.active ? "bg-[#C2F038]" : "bg-white/[0.15]"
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
            icon={<Award className="h-3.5 w-3.5 text-[#C2F038]" />}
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
              <div className="divide-y divide-white/[0.08]">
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
            icon={<Target className="h-3.5 w-3.5 text-[#9BA3AE]" />}
            className="p-4"
          />

          <StatCard
            label="Completed"
            value={stats.completedCount}
            icon={<CheckCircle2 className="h-3.5 w-3.5 text-[#C2F038]" />}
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
                <p className="py-2 text-xs text-[#646D78]">
                  Finish a consultation to inspect individual percentages here.
                </p>
              ) : (
                <ul className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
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
                              ? "bg-[#11151A]"
                              : "hover:bg-[#11151A]/50"
                          )}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className={cn(
                                "h-[5px] w-[5px] shrink-0 rounded-full",
                                isExpanded ? "bg-[#C2F038]" : "bg-white/[0.14]"
                              )}
                            />
                            <div className="min-w-0">
                              <div className="truncate text-xs font-normal text-[#F3F5F7]">
                                {session.patientName}
                              </div>
                              <div className="truncate font-mono text-[10px] tabular-nums text-[#646D78]">
                                {session.roleName} · Lv.{session.difficulty}
                              </div>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <span className="font-mono text-xs tabular-nums text-[#C2F038]">
                              {session.resolvedMetrics.overallPct}%
                            </span>
                            {isExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5 text-[#646D78]" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5 text-[#646D78]" />
                            )}
                          </div>
                        </button>

                        {isExpanded && (
                          <div className="space-y-2.5 border-t border-white/[0.08] bg-[#11151A] px-3 py-3">
                            <div className="flex items-center justify-between text-[11px] text-[#9BA3AE]">
                              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#C2F038]">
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

                            <div className="border-t border-white/[0.08] pt-2 text-right">
                              <Link
                                href={`/results?sessionId=${encodeURIComponent(session.id)}`}
                                className="font-mono text-[10px] text-[#F3F5F7] hover:text-[#C2F038]"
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
            icon={<Clock className="h-3.5 w-3.5 text-[#9BA3AE]" />}
            className="p-4"
          />
        </div>

        {/* Collapsible Specialty Coverage */}
        <CollapsiblePanel
          eyebrow="01 / Disciplines"
          title="Specialty Coverage"
          badge={
            <span className="font-mono text-[10px] tabular-nums text-[#646D78]">
              {stats.specialtyStats.length}
            </span>
          }
        >
          <div className="divide-y divide-white/[0.08]">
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
