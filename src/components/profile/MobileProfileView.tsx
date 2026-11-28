"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { getPerformanceTier } from "@/lib/profile-stats";
import { useProfileStats } from "@/hooks/useProfileStats";
import {
  ActivityCalendar,
  LidarDotMatrix,
  MobileFrame,
  MobileFrameHeader,
  ProgressBar,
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
          <span className="text-xs font-normal text-[#F3F5F7]">
            Clinical Archive
          </span>
        }
        showProfileButton={false}
      />

      <div className="flex-1 space-y-8 overflow-y-auto px-5 py-6">
        {/* Editorial Header */}
        <header className="border-b border-white/[0.08] pb-5">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
            <span>Clinical Telemetry</span>
            <span className="text-[#C2F038]">{stats.currentStreakDays}d cadence</span>
          </div>
          <h1 className="mt-2 text-2xl font-light leading-[1.1] tracking-[-0.03em] text-[#F3F5F7]">
            Every session kept, every finding named.
          </h1>
        </header>

        {/* Hero Telemetry Strip */}
        <ViewfinderFrame className="relative overflow-hidden bg-[#0B0E11] px-4 py-5">
          <LidarDotMatrix variant="grid" />

          <div className="relative z-10 space-y-5">
            <div className="grid grid-cols-2 [&>*:nth-child(-n+2)]:border-b [&>*:nth-child(odd)]:border-r [&>*]:border-white/[0.08]">
              <div className="pb-4 pr-3">
                <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#646D78]">
                  Overall score
                </div>
                <div className="mt-1.5 flex items-baseline gap-1">
                  <span className="text-4xl font-light leading-none tracking-[-0.03em] tabular-nums text-[#F3F5F7]">
                    {stats.overallScorePct}
                  </span>
                  <span className="text-xs text-[#646D78]">%</span>
                </div>
              </div>

              <div className="pb-4 pl-3">
                <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#646D78]">
                  Completion
                </div>
                <div className="mt-1.5 flex items-baseline gap-1">
                  <span className="text-4xl font-light leading-none tracking-[-0.03em] tabular-nums text-[#F3F5F7]">
                    {stats.completionRatePct}
                  </span>
                  <span className="text-xs text-[#646D78]">%</span>
                </div>
              </div>

              <div className="pr-3 pt-4">
                <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#646D78]">
                  Completed
                </div>
                <div className="mt-1.5 flex items-baseline gap-1">
                  <span className="text-4xl font-light leading-none tracking-[-0.03em] tabular-nums text-[#F3F5F7]">
                    {stats.completedCount}
                  </span>
                  <span className="text-xs text-[#646D78]">
                    {stats.completedCount === 1 ? "case" : "cases"}
                  </span>
                </div>
              </div>

              <div className="pl-3 pt-4">
                <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#646D78]">
                  Practice time
                </div>
                <div className="mt-1.5 flex items-baseline gap-1">
                  <span className="text-4xl font-light leading-none tracking-[-0.03em] tabular-nums text-[#F3F5F7]">
                    {stats.totalMinutes}
                  </span>
                  <span className="text-xs text-[#646D78]">min</span>
                </div>
              </div>
            </div>

            {/* Minimal 7-Day Cadence Dots */}
            <div className="space-y-3 border-t border-white/[0.08] pt-4">
              <div className="flex items-center justify-between">
                {stats.weeklyActivity.map((day) => (
                  <div
                    key={day.isoDate}
                    className="flex flex-col items-center gap-1.5"
                  >
                    <span className="font-mono text-[9px] uppercase text-[#646D78]">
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
          </div>
        </ViewfinderFrame>

        {/* Frameless Competency Spec-Rows */}
        <section aria-label="Clinical competencies">
          <div className="flex items-baseline justify-between border-b border-white/[0.08] pb-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
              01 / Competencies
            </span>
            <span className="font-mono text-[11px] tabular-nums text-[#C2F038]">
              {stats.overallScorePct}% avg
            </span>
          </div>

          <div className="divide-y divide-white/[0.08] border-b border-white/[0.08]">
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
        </section>

        {/* Frameless Specialty Spec-Rows */}
        <section aria-label="Specialty coverage">
          <div className="flex items-baseline justify-between border-b border-white/[0.08] pb-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
              02 / Specialties
            </span>
            <span className="font-mono text-[10px] text-[#646D78]">
              Average %
            </span>
          </div>

          <div className="divide-y divide-white/[0.08] border-b border-white/[0.08]">
            {stats.specialtyStats.map(({ role, completedCount, averagePct }) => (
              <div key={role.id} className="py-3">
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
        </section>

        {/* Frameless Consultation Log */}
        <section aria-label="Consultation log">
          <div className="flex items-baseline justify-between border-b border-white/[0.08] pb-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
              03 / Consultation Log
            </span>
            <span className="font-mono text-[10px] tabular-nums text-[#646D78]">
              {stats.completedSessions.length}{" "}
              {stats.completedSessions.length === 1 ? "case" : "cases"}
            </span>
          </div>

          {stats.completedSessions.length === 0 ? (
            <div className="border-b border-white/[0.08] py-6 text-xs text-[#646D78]">
              Complete a consultation to see individual metrics.
            </div>
          ) : (
            <ul className="divide-y divide-white/[0.08] border-b border-white/[0.08]">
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
                        isExpanded ? "bg-[#11151A]" : "hover:bg-[#11151A]/50"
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
                          <div className="truncate text-xs font-normal text-[#F3F5F7]">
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
                      <div className="space-y-3 border-t border-white/[0.08] bg-[#11151A] px-3 py-4">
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

                        <div className="border-t border-white/[0.08] pt-2.5 text-right">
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
