"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { getPerformanceTier } from "@/lib/profile-stats";
import { useProfileStats } from "@/hooks/useProfileStats";
import {
  ActivityCalendar,
  MobileFrame,
  MobileFrameHeader,
  Panel,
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

  return (
    <MobileFrame label="Practitioner profile and statistics">
      <MobileFrameHeader
        backLabel="Dashboard"
        backHref="/"
        center={
          <span className="text-xs font-medium text-[#F3F5F7]">
            Learning Profile
          </span>
        }
        showProfileButton={false}
      />

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {/* Streak Viewfinder Block */}
        <ViewfinderFrame className="space-y-3.5 bg-[#11151A] p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <span className="h-[5px] w-[5px] rounded-full bg-[#C2F038]" />
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#646D78]">
                  Learning Streak
                </span>
              </div>
              <div className="mt-1.5 flex items-baseline gap-1.5">
                <span className="text-3xl font-light tabular-nums text-[#F3F5F7]">
                  {stats.currentStreakDays}
                </span>
                <span className="text-xs text-[#646D78]">
                  {stats.currentStreakDays === 1 ? "Day" : "Days"}
                </span>
              </div>
            </div>

            <div className="border border-white/[0.08] bg-[#0B0E11] px-2.5 py-1 text-right">
              <div className="font-mono text-[9px] uppercase text-[#646D78]">
                Best
              </div>
              <div className="font-mono text-xs font-medium tabular-nums text-[#F3F5F7]">
                {stats.longestStreakDays}d
              </div>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1">
            {stats.weeklyActivity.map((day) => (
              <div
                key={day.isoDate}
                className={cn(
                  "flex flex-col items-center gap-1.5 rounded-[2px] border py-1.5 text-center",
                  day.active
                    ? "border-[#C2F038]/40 bg-[#0B0E11] text-[#F3F5F7]"
                    : "border-white/[0.08] bg-[#0B0E11] text-[#646D78]"
                )}
              >
                <span className="font-mono text-[9px] uppercase">
                  {day.shortLabel}
                </span>
                <span
                  className={cn(
                    "h-[5px] w-[5px] rounded-full",
                    day.active ? "bg-[#C2F038]" : "bg-white/[0.14]"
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
        </ViewfinderFrame>

        {/* General Overview Stats */}
        <div className="grid grid-cols-2 gap-3">
          <StatCard
            label="Overall Score"
            value={stats.overallScorePct}
            unit="%"
            className="p-4"
          />
          <StatCard
            label="Completion"
            value={stats.completionRatePct}
            unit="%"
            className="p-4"
          />
          <StatCard
            label="Completed"
            value={stats.completedCount}
            unit="cases"
            hint={`${stats.inProgressCount} in progress`}
            className="p-4"
          />
          <StatCard
            label="Practice Time"
            value={stats.totalMinutes}
            unit="min"
            className="p-4"
          />
        </div>

        {/* Overall Skill Percentages */}
        <Panel variant="elevated" className="space-y-3.5 p-4">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
            <span className="text-xs font-medium text-[#F3F5F7]">
              Overall Percentages
            </span>
            <span className="font-mono text-[11px] tabular-nums text-[#C2F038]">
              {stats.overallScorePct}% avg
            </span>
          </div>

          <div className="space-y-3">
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
        </Panel>

        {/* Specialty Mastery */}
        <Panel variant="elevated" className="space-y-3.5 p-4">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
            <span className="text-xs font-medium text-[#F3F5F7]">
              By Specialty
            </span>
            <span className="font-mono text-[10px] text-[#646D78]">
              Average %
            </span>
          </div>

          <div className="space-y-3">
            {stats.specialtyStats.map(({ role, completedCount, averagePct }) => (
              <ProgressBar
                key={role.id}
                label={role.name}
                sublabel={completedCount > 0 ? `(${completedCount})` : undefined}
                percentage={averagePct}
                tone={completedCount > 0 ? "primary" : "secondary"}
                size="sm"
              />
            ))}
          </div>
        </Panel>

        {/* Individual Past Consultation Scan Log */}
        <section
          aria-label="Individual past consultation stats"
          className="space-y-2.5 pb-2"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
              Past Consultation Scan Log
            </h2>
            <span className="font-mono text-[10px] tabular-nums text-[#646D78]">
              {stats.completedSessions.length} cases
            </span>
          </div>

          {stats.completedSessions.length === 0 ? (
            <div className="border-y border-white/[0.08] py-6 text-center text-xs text-[#646D78]">
              Finish a consultation to see individual percentages here.
            </div>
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
                        "flex w-full items-center justify-between gap-2 px-2 py-3 text-left transition-colors",
                        isExpanded ? "bg-[#11151A]" : "hover:bg-[#11151A]/60"
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={cn(
                            "h-[5px] w-[5px] shrink-0 rounded-full",
                            isExpanded ? "bg-[#C2F038]" : "bg-white/[0.14]"
                          )}
                        />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-[#F3F5F7]">
                            {session.patientName}
                          </div>
                          <div className="truncate font-mono text-[10px] tabular-nums text-[#646D78]">
                            {session.roleName} · Lv.{session.difficulty} ·{" "}
                            {session.updatedAt}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-mono text-xs tabular-nums text-[#F3F5F7]">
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
                      <div className="space-y-3 border-t border-white/[0.08] bg-[#11151A] px-3 py-3.5">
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
                          percentage={session.resolvedMetrics.rapportEmpathyPct}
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
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <ActivityCalendar
          compact
          sessions={stats.sessions}
          referenceIsoDate={stats.referenceIsoDate}
        />
      </div>
    </MobileFrame>
  );
}
