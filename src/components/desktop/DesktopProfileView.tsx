"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { getPerformanceTier } from "@/lib/profile-stats";
import { useProfileStats } from "@/hooks/useProfileStats";
import {
  ActivityCalendar,
  DesktopFrame,
  DesktopHeader,
  LidarDotMatrix,
  ProgressBar,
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
        brand="AVELIOS"
        subtitle="Clinical Archive"
        backLabel="Dashboard"
        backHref="/"
        showProfileButton={false}
      />

      <main className="flex w-full flex-1 flex-col gap-14 px-6 py-12 sm:px-8 lg:px-12 lg:py-16">
        {/* Editorial Header */}
        <header className="flex flex-col justify-between gap-6 border-b border-white/[0.08] pb-8 lg:flex-row lg:items-end">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#646D78]">
              Clinical Telemetry // Archive
            </div>
            <h1 className="mt-3 text-4xl font-light leading-[1.08] tracking-[-0.03em] text-[#F3F5F7] lg:text-5xl">
              Every session kept, every finding named.
            </h1>
          </div>

          <div className="flex items-center gap-6 font-mono text-xs tabular-nums text-[#9BA3AE] lg:shrink-0">
            <span className="inline-flex items-center gap-2">
              <span className="h-[5px] w-[5px] rounded-full bg-[#C2F038]" />
              {stats.currentStreakDays}d cadence
            </span>
            <span className="text-[#646D78]">
              Best {stats.longestStreakDays}d
            </span>
          </div>
        </header>

        {/* Hero Telemetry Strip (ViewfinderFrame + LiDAR Dot-Matrix + 4 Hairline Numerals + 7-Day Cadence Dots) */}
        <section aria-label="Overall telemetry overview">
          <ViewfinderFrame className="relative overflow-hidden bg-[#0B0E11] px-8 py-8 lg:px-10 lg:py-10">
            <LidarDotMatrix variant="grid" />

            <div className="relative z-10">
              <div className="grid grid-cols-2 lg:grid-cols-4 [&>*:nth-child(-n+2)]:border-b lg:[&>*:nth-child(-n+2)]:border-b-0 [&>*:nth-child(odd)]:border-r lg:[&>*:not(:last-child)]:border-r [&>*]:border-white/[0.08]">
                <div className="pb-6 pr-6 lg:pb-0">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
                    Overall score
                  </div>
                  <div className="mt-3 flex items-baseline gap-1.5">
                    <span className="text-[52px] font-light leading-none tracking-[-0.03em] tabular-nums text-[#F3F5F7] xl:text-[64px]">
                      {stats.overallScorePct}
                    </span>
                    <span className="text-base font-normal text-[#646D78]">
                      %
                    </span>
                  </div>
                </div>

                <div className="pb-6 pl-6 pr-6 lg:pb-0">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
                    Completion
                  </div>
                  <div className="mt-3 flex items-baseline gap-1.5">
                    <span className="text-[52px] font-light leading-none tracking-[-0.03em] tabular-nums text-[#F3F5F7] xl:text-[64px]">
                      {stats.completionRatePct}
                    </span>
                    <span className="text-base font-normal text-[#646D78]">
                      %
                    </span>
                  </div>
                </div>

                <div className="pr-6 pt-6 lg:pl-6 lg:pt-0">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
                    Completed
                  </div>
                  <div className="mt-3 flex items-baseline gap-1.5">
                    <span className="text-[52px] font-light leading-none tracking-[-0.03em] tabular-nums text-[#F3F5F7] xl:text-[64px]">
                      {stats.completedCount}
                    </span>
                    <span className="text-base font-normal text-[#646D78]">
                      {stats.completedCount === 1 ? "case" : "cases"}
                    </span>
                  </div>
                </div>

                <div className="pl-6 pt-6 lg:pt-0">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
                    Practice time
                  </div>
                  <div className="mt-3 flex items-baseline gap-1.5">
                    <span className="text-[52px] font-light leading-none tracking-[-0.03em] tabular-nums text-[#F3F5F7] xl:text-[64px]">
                      {stats.totalMinutes}
                    </span>
                    <span className="text-base font-normal text-[#646D78]">
                      min
                    </span>
                  </div>
                </div>
              </div>

              {/* Minimal 7-Day Cadence Dot Row */}
              <div className="mt-8 flex flex-col justify-between gap-6 border-t border-white/[0.08] pt-6 lg:flex-row lg:items-center">
                <div className="flex items-center gap-6 sm:gap-8">
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
                    7-Day Cadence
                  </span>
                  <div className="flex items-center gap-5 sm:gap-6">
                    {stats.weeklyActivity.map((day) => (
                      <div
                        key={day.isoDate}
                        className="flex flex-col items-center gap-2"
                      >
                        <span className="font-mono text-[10px] uppercase text-[#646D78]">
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
                </div>

                <div className="w-full max-w-xs">
                  <ProgressBar
                    label={`Cadence target (${stats.currentStreakDays}/${stats.nextMilestoneDays}d)`}
                    percentage={stats.streakGoalPct}
                    size="sm"
                  />
                </div>
              </div>
            </div>
          </ViewfinderFrame>
        </section>

        {/* Asymmetric 40% / 60% Split: Clinical Competency Spec-Rows (Left) + Consultation Log Table & Detail (Right) */}
        <section
          aria-label="Clinical competencies and consultation log"
          className="grid grid-cols-1 gap-12 lg:grid-cols-12"
        >
          {/* Left (40%): Frameless Clinical Competency Spec-Rows & Specialty Breakdown */}
          <div className="lg:col-span-5">
            <div>
              <div className="flex items-baseline justify-between border-b border-white/[0.08] pb-3">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
                  01 / Clinical Competencies
                </span>
                <span className="font-mono text-xs tabular-nums text-[#C2F038]">
                  Avg {stats.overallScorePct}%
                </span>
              </div>

              <div className="divide-y divide-white/[0.08] border-b border-white/[0.08]">
                {stats.skillAverages.map((skill) => (
                  <div key={skill.key} className="py-4">
                    <ProgressBar
                      label={skill.label}
                      percentage={skill.percentage}
                      tone={skill.percentage >= 85 ? "primary" : "secondary"}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-12">
              <div className="flex items-baseline justify-between border-b border-white/[0.08] pb-3">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
                  02 / Specialty Coverage
                </span>
                <span className="font-mono text-[11px] tabular-nums text-[#646D78]">
                  {stats.specialtyStats.length} disciplines
                </span>
              </div>

              <div className="divide-y divide-white/[0.08] border-b border-white/[0.08]">
                {stats.specialtyStats.map(
                  ({ role, completedCount, averagePct }) => (
                    <div key={role.id} className="py-3.5">
                      <ProgressBar
                        label={role.name}
                        sublabel={
                          completedCount > 0
                            ? `${completedCount} ${completedCount === 1 ? "case" : "cases"}`
                            : "No completed cases"
                        }
                        percentage={averagePct}
                        tone={completedCount > 0 ? "primary" : "secondary"}
                        size="sm"
                      />
                    </div>
                  )
                )}
              </div>
            </div>
          </div>

          {/* Right (60%): Frameless Consultation Log Table + Sharp Detail Readout + Activity Calendar */}
          <div className="lg:col-span-7">
            <div>
              <div className="flex items-baseline justify-between border-b border-white/[0.08] pb-3">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
                  03 / Consultation Log
                </span>
                <span className="font-mono text-[11px] tabular-nums text-[#646D78]">
                  {stats.completedSessions.length} recorded
                </span>
              </div>

              {stats.completedSessions.length === 0 ? (
                <div className="border-b border-white/[0.08] py-10 text-xs text-[#646D78]">
                  Complete a consultation to inspect session telemetry.
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left">
                      <thead>
                        <tr className="border-b border-white/[0.08] font-mono text-[10px] uppercase tracking-[0.12em] text-[#646D78]">
                          <th className="py-3 pr-3 font-normal">Patient</th>
                          <th className="py-3 pr-3 font-normal">Specialty</th>
                          <th className="py-3 pr-3 font-normal">Level</th>
                          <th className="py-3 pr-3 font-normal">Duration</th>
                          <th className="py-3 text-right font-normal">Score</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.08] border-b border-white/[0.08]">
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
                                  : "hover:bg-[#11151A]/50"
                              )}
                            >
                              <td className="py-3.5 pr-3">
                                <div className="flex items-center gap-2.5">
                                  <span
                                    className={cn(
                                      "h-[5px] w-[5px] shrink-0 rounded-full",
                                      isSelected
                                        ? "bg-[#C2F038]"
                                        : "bg-white/[0.14]"
                                    )}
                                  />
                                  <span className="text-xs font-normal text-[#F3F5F7]">
                                    {session.patientName}
                                  </span>
                                </div>
                              </td>
                              <td className="py-3.5 pr-3 text-xs text-[#9BA3AE]">
                                {session.roleName}
                              </td>
                              <td className="py-3.5 pr-3 font-mono text-xs tabular-nums text-[#9BA3AE]">
                                Lv.{session.difficulty}
                              </td>
                              <td className="py-3.5 pr-3 font-mono text-xs tabular-nums text-[#646D78]">
                                {formatDuration(session.elapsedSeconds)}
                              </td>
                              <td className="py-3.5 text-right font-mono text-xs tabular-nums text-[#F3F5F7]">
                                {session.resolvedMetrics.overallPct}%
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Sharp 0px Detail Readout */}
                  {activeSession && (
                    <div className="mt-8 rounded-none border border-white/[0.08] bg-[#11151A] p-7">
                      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.08] pb-5">
                        <div>
                          <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
                            {activeSession.roleName} · Lv.{activeSession.difficulty}
                          </div>
                          <h3 className="mt-1.5 text-xl font-light tracking-[-0.02em] text-[#F3F5F7]">
                            {activeSession.patientName}
                          </h3>
                          <p className="mt-0.5 text-xs text-[#9BA3AE]">
                            {activeSession.patientMeta}
                          </p>
                        </div>

                        <div className="flex flex-col items-end gap-2">
                          <div className="flex items-baseline gap-1">
                            <span className="text-[48px] font-light leading-none tracking-[-0.03em] tabular-nums text-[#F3F5F7]">
                              {activeSession.resolvedMetrics.overallPct}
                            </span>
                            <span className="text-sm text-[#646D78]">%</span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#C2F038]">
                              {
                                getPerformanceTier(
                                  activeSession.resolvedMetrics.overallPct
                                ).label
                              }
                            </span>
                            <TimerBadge seconds={activeSession.elapsedSeconds} />
                          </div>
                        </div>
                      </div>

                      <div className="mt-5 grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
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
                            activeSession.resolvedMetrics.redFlagRecognitionPct
                          }
                          size="sm"
                        />
                        <ProgressBar
                          label="Next-Step Management"
                          percentage={
                            activeSession.resolvedMetrics.nextStepManagementPct
                          }
                          tone="secondary"
                          size="sm"
                        />
                      </div>

                      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-4 text-xs text-[#646D78]">
                        <span className="font-mono text-[11px] tabular-nums">
                          {activeSession.messages.length} turns ·{" "}
                          {activeSession.completedAt ?? activeSession.updatedAt}
                        </span>
                        <Link
                          href={`/results?sessionId=${encodeURIComponent(activeSession.id)}`}
                          className="font-mono text-[11px] text-[#F3F5F7] transition-colors hover:text-[#C2F038]"
                        >
                          Open full report →
                        </Link>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="mt-12">
              <ActivityCalendar
                sessions={stats.sessions}
                referenceIsoDate={stats.referenceIsoDate}
              />
            </div>
          </div>
        </section>
      </main>
    </DesktopFrame>
  );
}
