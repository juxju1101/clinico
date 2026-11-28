"use client";

import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { getPerformanceTier } from "@/lib/profile-stats";
import { useProfileStats } from "@/hooks/useProfileStats";
import {
  ActivityCalendar,
  DesktopFrame,
  DesktopHeader,
  Panel,
  ProgressBar,
  StatCard,
  TimerBadge,
  ViewfinderFrame,
} from "@/components/ui";

export function DesktopProfileView() {
  const stats = useProfileStats();
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
    null
  );

  const activeSession = useMemo(() => {
    if (stats.completedSessions.length === 0) return undefined;
    return (
      stats.completedSessions.find((s) => s.id === selectedSessionId) ??
      stats.completedSessions[0]
    );
  }, [stats.completedSessions, selectedSessionId]);

  const streakMotivation =
    stats.currentStreakDays >= 7
      ? "Outstanding consistency — your clinical anamnesis habit is locked in."
      : stats.currentStreakDays > 0
        ? `${stats.nextMilestoneDays - stats.currentStreakDays} more day${stats.nextMilestoneDays - stats.currentStreakDays === 1 ? "" : "s"} to hit your ${stats.nextMilestoneDays}-day learning milestone!`
        : "Complete a consultation today to ignite your learning streak.";

  return (
    <DesktopFrame label="Practitioner profile and performance statistics">
      <DesktopHeader
        brand="AVELIOS"
        subtitle="Learning Profile"
        backLabel="Dashboard"
        backHref="/"
        showProfileButton={false}
        right={
          <span className="inline-flex items-center gap-2 rounded-full border border-white/[0.14] px-3 py-1 font-mono text-xs tabular-nums text-[#F3F5F7]">
            <span className="h-[5px] w-[5px] rounded-full bg-[#C2F038]" />
            {stats.currentStreakDays}d Streak
          </span>
        }
      />

      <main className="flex w-full flex-1 flex-col gap-8 px-6 py-8 sm:px-8 lg:px-12">
        {/* Top Row: Viewfinder Streak Telemetry + 4 Viewfinder KPI Blocks */}
        <section
          aria-label="Overall progress and learning streak"
          className="grid grid-cols-1 gap-6 lg:grid-cols-12"
        >
          {/* Learning Streak Viewfinder Block */}
          <ViewfinderFrame className="flex flex-col justify-between gap-5 bg-[#11151A] p-6 lg:col-span-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="h-[5px] w-[5px] rounded-full bg-[#C2F038]" />
                  <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#646D78]">
                    Learning Streak
                  </span>
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-[48px] font-light leading-none tracking-[-0.03em] tabular-nums text-[#F3F5F7]">
                    {stats.currentStreakDays}
                  </span>
                  <span className="text-sm text-[#646D78]">
                    {stats.currentStreakDays === 1 ? "Day" : "Days"}
                  </span>
                </div>
              </div>

              <div className="border border-white/[0.08] bg-[#0B0E11] px-3 py-1.5 text-right">
                <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#646D78]">
                  Best
                </div>
                <div className="font-mono text-sm font-medium tabular-nums text-[#F3F5F7]">
                  {stats.longestStreakDays}d
                </div>
              </div>
            </div>

            {/* 7-day visual streak tracker */}
            <div className="grid grid-cols-7 gap-1.5">
              {stats.weeklyActivity.map((day) => (
                <div
                  key={day.isoDate}
                  className={cn(
                    "flex flex-col items-center gap-2 rounded-[2px] border py-2.5 text-center",
                    day.active
                      ? "border-[#C2F038]/40 bg-[#0B0E11] text-[#F3F5F7]"
                      : "border-white/[0.08] bg-[#0B0E11] text-[#646D78]"
                  )}
                >
                  <span className="font-mono text-[10px] uppercase">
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

            <div className="space-y-2 border-t border-white/[0.08] pt-4">
              <ProgressBar
                label={`Milestone Goal (${stats.currentStreakDays}/${stats.nextMilestoneDays} days)`}
                percentage={stats.streakGoalPct}
                size="sm"
              />
              <p className="text-xs text-[#646D78]">{streakMotivation}</p>
            </div>
          </ViewfinderFrame>

          {/* 4 Viewfinder StatCards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7">
            <StatCard
              label="Overall Clinical Score"
              value={stats.overallScorePct}
              unit="%"
              hint="Average across all completed consultations"
              className="justify-between"
            />
            <StatCard
              label="Case Completion Rate"
              value={stats.completionRatePct}
              unit="%"
              hint={`${stats.completedCount} of ${stats.totalSessions} total consultations finished`}
              className="justify-between"
            />
            <StatCard
              label="Consultations Completed"
              value={stats.completedCount}
              unit="cases"
              hint={`${stats.inProgressCount} currently in progress`}
              className="justify-between"
            />
            <StatCard
              label="Total Practice Time"
              value={stats.totalMinutes}
              unit="min"
              hint="Cumulative simulated patient time"
              className="justify-between"
            />
          </div>
        </section>

        {/* Bottom Split: General Percentages (Left) + Frameless Scan-Log Table & Detail (Right) */}
        <section
          aria-label="Detailed percentages and past consultation stats"
          className="grid grid-cols-1 gap-6 lg:grid-cols-12"
        >
          {/* Left: Overall Skill Breakdown & Specialty Percentages */}
          <div className="flex flex-col gap-6 lg:col-span-5">
            <Panel variant="elevated" className="space-y-5 p-6">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <h2 className="text-sm font-medium text-[#F3F5F7]">
                  Overall Clinical Percentages
                </h2>
                <span className="font-mono text-xs tabular-nums text-[#C2F038]">
                  Avg {stats.overallScorePct}%
                </span>
              </div>

              <div className="space-y-4">
                {stats.skillAverages.map((skill) => (
                  <ProgressBar
                    key={skill.key}
                    label={skill.label}
                    percentage={skill.percentage}
                    tone={skill.percentage >= 85 ? "primary" : "secondary"}
                  />
                ))}
              </div>
            </Panel>

            <Panel variant="elevated" className="space-y-5 p-6">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <h2 className="text-sm font-medium text-[#F3F5F7]">
                  Specialty Breakdown
                </h2>
                <span className="font-mono text-xs tabular-nums text-[#646D78]">
                  6 Departments
                </span>
              </div>

              <div className="space-y-4">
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
            </Panel>
          </div>

          {/* Right: Frameless Scan-Log Table + Selected Telemetry Detail */}
          <div className="flex flex-col gap-6 lg:col-span-7">
            <div className="flex flex-col gap-5 border border-white/[0.08] bg-[#0B0E11] p-6">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <div>
                  <h2 className="text-sm font-medium text-[#F3F5F7]">
                    Past Consultations Scan Log
                  </h2>
                  <p className="text-xs text-[#646D78]">
                    Select a record to inspect individual clinical percentages.
                  </p>
                </div>
                <span className="font-mono text-xs tabular-nums text-[#646D78]">
                  {stats.completedSessions.length} recorded
                </span>
              </div>

              {stats.completedSessions.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#646D78]">
                  Complete your first consultation to see individual breakdown
                  stats.
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Frameless Scan-Log Table */}
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left">
                      <thead>
                        <tr className="border-b border-white/[0.08] font-mono text-[10px] uppercase tracking-[0.12em] text-[#646D78]">
                          <th className="py-2 pr-3 font-normal">Patient</th>
                          <th className="py-2 pr-3 font-normal">Department</th>
                          <th className="py-2 pr-3 font-normal">Difficulty</th>
                          <th className="py-2 pr-3 font-normal">Date</th>
                          <th className="py-2 text-right font-normal">Score</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.08]">
                        {stats.completedSessions.map((session) => {
                          const isSelected = activeSession?.id === session.id;
                          return (
                            <tr
                              key={session.id}
                              onClick={() => setSelectedSessionId(session.id)}
                              className={cn(
                                "cursor-pointer transition-colors",
                                isSelected
                                  ? "bg-[#11151A]"
                                  : "hover:bg-[#11151A]/60"
                              )}
                            >
                              <td className="py-3 pr-3">
                                <div className="flex items-center gap-2.5">
                                  <span
                                    className={cn(
                                      "h-[5px] w-[5px] shrink-0 rounded-full",
                                      isSelected
                                        ? "bg-[#C2F038]"
                                        : "bg-white/[0.14]"
                                    )}
                                  />
                                  <span className="text-xs font-medium text-[#F3F5F7]">
                                    {session.patientName}
                                  </span>
                                </div>
                              </td>
                              <td className="py-3 pr-3 text-xs text-[#9BA3AE]">
                                {session.roleName}
                              </td>
                              <td className="py-3 pr-3 font-mono text-xs tabular-nums text-[#9BA3AE]">
                                Lv.{session.difficulty}
                              </td>
                              <td className="py-3 pr-3 font-mono text-xs tabular-nums text-[#646D78]">
                                {session.updatedAt}
                              </td>
                              <td className="py-3 text-right font-mono text-xs tabular-nums text-[#F3F5F7]">
                                {session.resolvedMetrics.overallPct}%
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Selected individual consultation detailed percentages */}
                  {activeSession && (
                    <ViewfinderFrame className="bg-[#11151A] p-5">
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-3.5">
                          <div>
                            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
                              {activeSession.roleName}
                            </span>
                            <h3 className="mt-0.5 text-base font-medium text-[#F3F5F7]">
                              {activeSession.patientName}
                            </h3>
                            <p className="text-xs text-[#646D78]">
                              {activeSession.patientMeta} · Difficulty Lv.
                              {activeSession.difficulty}
                            </p>
                          </div>

                          <div className="flex items-center gap-2.5">
                            <TimerBadge seconds={activeSession.elapsedSeconds} />
                            <span className="font-mono text-xs text-[#9BA3AE]">
                              {
                                getPerformanceTier(
                                  activeSession.resolvedMetrics.overallPct
                                ).label
                              }
                            </span>
                            <span className="font-mono text-sm font-medium tabular-nums text-[#C2F038]">
                              {activeSession.resolvedMetrics.overallPct}%
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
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
                              activeSession.resolvedMetrics.questionStructurePct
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

                        <div className="flex items-center justify-between border-t border-white/[0.08] pt-3 text-xs text-[#646D78]">
                          <span className="tabular-nums">
                            {activeSession.messages.length} conversation turns
                          </span>
                          <span className="font-mono text-[11px] tabular-nums">
                            {activeSession.completedAt ??
                              activeSession.updatedAt}
                          </span>
                        </div>
                      </div>
                    </ViewfinderFrame>
                  )}
                </div>
              )}
            </div>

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
