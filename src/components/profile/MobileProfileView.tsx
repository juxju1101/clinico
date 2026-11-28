"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Flame,
  RotateCcw,
  ShieldAlert,
  Target,
  Trash2,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { deleteChatSession, resetChatSession } from "@/lib/chat-sessions";
import { getPerformanceTier, resolveSessionMetrics } from "@/lib/profile-stats";
import {
  useProfileStats,
  type UseProfileStatsResult,
} from "@/hooks/useProfileStats";
import { ProfileCard } from "@/components/profile/ProfileCard";
import {
  Button,
  CollapsiblePanel,
  LidarDotMatrix,
  MobileFrame,
  MobileFrameHeader,
  ProgressBar,
  SlideOverDrawer,
  StatCard,
  TimerBadge,
  ViewfinderFrame,
} from "@/components/ui";

type MobileProfileDrawer = "score" | "consultations" | null;

export interface MobileProfileExpandedSections {
  strengths?: boolean;
  focusAreas?: boolean;
  specialtyBreakdown?: boolean;
  patientArchive?: boolean;
}

export interface MobileProfileContentProps {
  stats: UseProfileStatsResult;
  onRestartSession: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => void;
  defaultExpandedSections?: MobileProfileExpandedSections;
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.max(0, Math.floor(seconds % 60));
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function MobileProfileView() {
  const router = useRouter();
  const stats = useProfileStats();

  return (
    <MobileProfileContent
      stats={stats}
      onRestartSession={(sessionId) => {
        resetChatSession(sessionId);
        router.push(`/patient?sessionId=${encodeURIComponent(sessionId)}`);
      }}
      onDeleteSession={(sessionId) => {
        deleteChatSession(sessionId);
      }}
    />
  );
}

export function MobileProfileContent({
  stats,
  onRestartSession,
  onDeleteSession,
  defaultExpandedSections,
}: MobileProfileContentProps) {
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(
    () => stats.completedSessions[0]?.id ?? null
  );
  const [activeDrawer, setActiveDrawer] = useState<MobileProfileDrawer>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [archiveConfirmDeleteId, setArchiveConfirmDeleteId] = useState<
    string | null
  >(null);

  return (
    <MobileFrame label="Practitioner profile and statistics">
      <MobileFrameHeader
        backLabel="Overview"
        backHref="/"
        center={
          <span className="text-xs font-medium text-[var(--text-primary)]">
            Learning Profile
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

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        <ProfileCard compact />

        {/* Streak Card */}
        <ViewfinderFrame className="relative overflow-hidden border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-4">
          <LidarDotMatrix variant="grid" />

          <div className="relative z-10 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] text-[var(--accent-primary)]">
                  <Flame className="h-4 w-4" />
                </div>
                <div>
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    Learning Streak
                  </span>
                  <div className="text-lg font-semibold tracking-[-0.03em] tabular-nums text-[var(--text-primary)]">
                    {stats.currentStreakDays}{" "}
                    <span className="text-xs font-normal text-[var(--text-muted)]">
                      {stats.currentStreakDays === 1 ? "day" : "days"}
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-none border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 text-right">
                <div className="font-mono text-[10px] uppercase text-[var(--text-muted)]">
                  Best
                </div>
                <div className="font-mono text-xs font-medium tabular-nums text-[var(--text-primary)]">
                  {stats.longestStreakDays}d
                </div>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1">
              {stats.weeklyActivity.map((day) => (
                <div
                  key={day.isoDate}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-none border py-1.5 text-center",
                    day.active
                      ? "border-[var(--accent-primary)]/45 bg-[var(--bg-surface-elevated)] text-[var(--text-primary)]"
                      : "border-[var(--border-hairline)] bg-transparent text-[var(--text-muted)]"
                  )}
                >
                  <span className="font-mono text-[10px] uppercase">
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
              label={`Next Goal (${stats.currentStreakDays}/${stats.nextMilestoneDays}d)`}
              percentage={stats.streakGoalPct}
              size="sm"
            />
          </div>
        </ViewfinderFrame>

        {/* General Overview Stats (Fixed 2x2 Grid, details open in slide-over drawer) */}
        <div className="grid grid-cols-2 gap-2.5">
          <StatCard
            label="Overall Score"
            value={stats.overallScorePct}
            unit="%"
            icon={<Award className="h-3.5 w-3.5 text-[var(--accent-primary)]" />}
            expanded={activeDrawer === "score"}
            onAction={() =>
              setActiveDrawer((prev) => (prev === "score" ? null : "score"))
            }
            actionLabel="Open overall clinical score breakdown"
          />

          <StatCard
            label="Completion"
            value={stats.completionRatePct}
            unit="%"
            icon={
              <Target className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
            }
          />

          <StatCard
            label="Completed"
            value={stats.completedCount}
            icon={
              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            }
            expanded={activeDrawer === "consultations"}
            onAction={() =>
              setActiveDrawer((prev) =>
                prev === "consultations" ? null : "consultations"
              )
            }
            actionLabel="Open completed consultations breakdown"
          />

          <StatCard
            label="Practice"
            value={stats.totalMinutes}
            unit="m"
            icon={
              <Clock className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
            }
          />
        </div>

        <StatCard
          label="Red-Flag Detection Rate"
          value={stats.redFlagDetectionRatePct}
          unit="%"
          icon={
            <ShieldAlert className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
          }
        />

        {/* Strengths & Focus Areas (Collapsed by Default) */}
        <CollapsiblePanel
          defaultOpen={defaultExpandedSections?.strengths ?? false}
          eyebrow="Skills Telemetry"
          title="Strengths"
          badge={
            <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
              {stats.topStrengths.length} recurring
            </span>
          }
        >
          {stats.topStrengths.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              Complete consultations to track recurring clinical strengths.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {stats.topStrengths.map((item) => (
                <div
                  key={item.skill}
                  className="space-y-1 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[var(--text-primary)]">
                      {item.skill}
                    </span>
                    <span className="font-mono text-[10px] tabular-nums text-[var(--accent-primary)]">
                      ×{item.count}
                    </span>
                  </div>
                  {item.latestEvidence && (
                    <p className="line-clamp-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                      {item.latestEvidence}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </CollapsiblePanel>

        <CollapsiblePanel
          defaultOpen={defaultExpandedSections?.focusAreas ?? false}
          eyebrow="Skills Telemetry"
          title="Focus Areas"
          badge={
            <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
              {stats.topFocusAreas.length} active
            </span>
          }
        >
          {stats.topFocusAreas.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              Complete consultations to surface targeted focus areas.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {stats.topFocusAreas.map((item) => (
                <div
                  key={item.skill}
                  className="space-y-1 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[var(--text-primary)]">
                      {item.skill}
                    </span>
                    <span className="font-mono text-[10px] tabular-nums text-[var(--text-muted)]">
                      ×{item.count}
                    </span>
                  </div>
                  {item.recommendation && (
                    <p className="line-clamp-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                      {item.recommendation}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </CollapsiblePanel>

        {/* Specialty Breakdown (Collapsed by Default on Mobile) */}
        <CollapsiblePanel
          defaultOpen={defaultExpandedSections?.specialtyBreakdown ?? false}
          eyebrow="01 / Disciplines"
          title="Specialty Breakdown"
          badge={
            <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
              {stats.specialtyStats.length}
            </span>
          }
        >
          <div className="divide-y divide-[var(--border-hairline)]">
            {stats.specialtyStats.map(({ role, completedCount, averagePct }) => {
              const Icon = role.icon;
              return (
                <div
                  key={role.id}
                  className="flex items-center gap-2.5 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--accent-primary)]">
                    <Icon className="h-3.5 w-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <ProgressBar
                      label={role.name}
                      sublabel={
                        completedCount > 0 ? `(${completedCount})` : undefined
                      }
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

        {/* Patient Archive (All Consultations, Collapsed by Default) */}
        <CollapsiblePanel
          defaultOpen={defaultExpandedSections?.patientArchive ?? false}
          eyebrow="Consultation Records"
          title="Patient Archive"
          badge={
            <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
              {stats.sessions.length}
            </span>
          }
        >
          {stats.sessions.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              No consultation sessions recorded yet.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--border-hairline)]">
              {stats.sessions.map((session) => {
                const isCompleted = session.status === "completed";
                const scorePct = isCompleted
                  ? resolveSessionMetrics(session).overallPct
                  : null;
                const primaryHref = isCompleted
                  ? `/results?sessionId=${encodeURIComponent(session.id)}`
                  : `/patient?sessionId=${encodeURIComponent(session.id)}`;

                return (
                  <li
                    key={session.id}
                    className="space-y-2 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                          {session.patientName}
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                          {session.roleName} · Lv.{session.difficulty} ·{" "}
                          {session.completedAt ?? session.updatedAt} ·{" "}
                          {formatDuration(session.elapsedSeconds)}
                        </div>
                      </div>

                      {isCompleted && scorePct !== null ? (
                        <span className="shrink-0 rounded-full border border-[var(--accent-primary)]/45 bg-[var(--accent-primary-soft)] px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-[var(--accent-primary)]">
                          Completed · {scorePct}%
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-full border border-[var(--accent-secondary)]/45 bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[10px] font-medium text-[var(--accent-secondary)]">
                          In Progress
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-end gap-1.5">
                      <Link
                        href={primaryHref}
                        className="inline-flex items-center rounded-full border border-[var(--border-input)] px-2.5 py-1 font-mono text-[10px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
                      >
                        {isCompleted ? "View Grading" : "Open"}
                      </Link>
                      <button
                        type="button"
                        onClick={() => onRestartSession(session.id)}
                        title="Restart session"
                        aria-label={`Restart ${session.patientName}`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border-input)] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
                      >
                        <RotateCcw className="h-3 w-3" />
                      </button>
                      {archiveConfirmDeleteId === session.id ? (
                        <div className="inline-flex h-6 items-center gap-1 rounded-full border border-rose-500/60 bg-[var(--bg-canvas)] px-2">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteSession(session.id);
                              setArchiveConfirmDeleteId(null);
                              if (expandedSessionId === session.id) {
                                setExpandedSessionId(null);
                              }
                            }}
                            className="font-mono text-[10px] font-medium text-rose-400"
                          >
                            Delete?
                          </button>
                          <button
                            type="button"
                            onClick={() => setArchiveConfirmDeleteId(null)}
                            aria-label="Cancel delete"
                            className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          >
                            <X className="h-2.5 w-2.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setArchiveConfirmDeleteId(session.id)}
                          title="Delete session"
                          aria-label={`Delete ${session.patientName}`}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border-input)] text-[var(--text-secondary)] transition-colors hover:border-rose-500/60 hover:text-rose-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CollapsiblePanel>
      </div>

      {/* Slide-Over Drawer: Overall Clinical Score */}
      <SlideOverDrawer
        open={activeDrawer === "score"}
        onClose={() => setActiveDrawer(null)}
        eyebrow="Clinical Performance"
        title="Overall Clinical Score"
        icon={<Award className="h-5 w-5" />}
        badge={
          <span className="rounded-full border border-[var(--accent-primary)]/45 bg-[var(--accent-primary-soft)] px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-[var(--accent-primary)]">
            {stats.overallScorePct}% avg
          </span>
        }
      >
        <div className="space-y-5">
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

          <div className="flex justify-end">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setActiveDrawer("consultations")}
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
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
          <span className="rounded-full border border-[var(--accent-primary)]/45 bg-[var(--accent-primary-soft)] px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-[var(--accent-primary)]">
            {stats.completedCount}
          </span>
        }
      >
        {stats.completedSessions.length === 0 ? (
          <div className="rounded-none border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] p-6 text-center text-xs text-[var(--text-muted)]">
            Finish a consultation to see individual percentages here.
          </div>
        ) : (
          <div className="space-y-4">
            <ul className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
              {stats.completedSessions.map((session) => {
                const isExpanded = expandedSessionId === session.id;
                return (
                  <li key={session.id}>
                    <div
                      className={cn(
                        "flex w-full items-center justify-between gap-2 px-2 py-3 transition-colors",
                        isExpanded
                          ? "bg-[var(--bg-surface-elevated)]"
                          : "hover:bg-[var(--bg-surface-hover)]"
                      )}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedSessionId(isExpanded ? null : session.id)
                        }
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                          {session.patientName}
                        </div>
                        <div className="truncate font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                          {session.roleName} · Lv.{session.difficulty} ·{" "}
                          {session.updatedAt}
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="font-mono text-xs font-semibold tabular-nums text-[var(--accent-primary)]">
                          {session.resolvedMetrics.overallPct}%
                        </span>
                        <button
                          type="button"
                          onClick={() => onRestartSession(session.id)}
                          title="Restart with same patient"
                          aria-label={`Restart ${session.patientName}`}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border-input)] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
                        >
                          <RotateCcw className="h-3 w-3" />
                        </button>
                        {confirmDeleteId === session.id ? (
                          <div className="inline-flex h-6 items-center gap-1 rounded-full border border-rose-500/60 bg-[var(--bg-canvas)] px-2">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteSession(session.id);
                                setConfirmDeleteId(null);
                                if (expandedSessionId === session.id) {
                                  setExpandedSessionId(null);
                                }
                              }}
                              className="font-mono text-[10px] font-medium text-rose-400"
                            >
                              Delete?
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              aria-label="Cancel delete"
                              className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            >
                              <X className="h-2.5 w-2.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(session.id)}
                            title="Delete session"
                            aria-label={`Delete ${session.patientName}`}
                            className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border-input)] text-[var(--text-secondary)] transition-colors hover:border-rose-500/60 hover:text-rose-400"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSessionId(isExpanded ? null : session.id)
                          }
                          aria-label={
                            isExpanded ? "Collapse details" : "Expand details"
                          }
                          className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        >
                          {isExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="space-y-2.5 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-3 py-3">
                        <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                          <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--accent-primary)]">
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

            <div className="flex justify-end">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setActiveDrawer("score")}
              >
                <Award className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                View Overall Score ({stats.overallScorePct}%)
              </Button>
            </div>
          </div>
        )}
      </SlideOverDrawer>
    </MobileFrame>
  );
}
