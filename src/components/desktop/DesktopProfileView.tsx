"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Award,
  CheckCircle2,
  Clock,
  Flame,
  RotateCcw,
  ShieldAlert,
  Target,
  Trash2,
  TrendingUp,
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
  DesktopFrame,
  DesktopHeader,
  LidarDotMatrix,
  ProgressBar,
  SlideOverDrawer,
  StatCard,
  TimerBadge,
  ViewfinderFrame,
} from "@/components/ui";

type ProfileDrawer = "score" | "consultations" | null;

export interface DesktopProfileExpandedSections {
  strengths?: boolean;
  focusAreas?: boolean;
  patientArchive?: boolean;
}

export interface DesktopProfileContentProps {
  stats: UseProfileStatsResult;
  onRestartSession: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => void;
  defaultExpandedSections?: DesktopProfileExpandedSections;
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.max(0, Math.floor(seconds % 60));
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function DesktopProfileView() {
  const router = useRouter();
  const stats = useProfileStats();

  return (
    <DesktopProfileContent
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

export function DesktopProfileContent({
  stats,
  onRestartSession,
  onDeleteSession,
  defaultExpandedSections,
}: DesktopProfileContentProps) {
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
    null
  );
  const [activeDrawer, setActiveDrawer] = useState<ProfileDrawer>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [archiveConfirmDeleteId, setArchiveConfirmDeleteId] = useState<
    string | null
  >(null);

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
    <DesktopFrame label="Practitioner profile and performance statistics">
      <DesktopHeader
        brand="Clinico"
        subtitle="Learning Profile"
        backLabel="Overview"
        backHref="/"
        showProfileButton={false}
        right={
          <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border-input)] px-3 py-1 font-mono text-xs tabular-nums text-[var(--text-primary)]">
            <span className="h-[5px] w-[5px] rounded-full bg-[var(--accent-primary)]" />
            {stats.currentStreakDays}d cadence
          </span>
        }
      />

      <main className="flex w-full flex-1 flex-col gap-6 px-6 py-8 sm:px-8 lg:px-12 lg:py-9">
        {/* Editorial Section Header */}
        <header className="flex flex-col justify-between gap-3 border-b border-[var(--border-hairline)] pb-5 lg:flex-row lg:items-end">
          <div>
            <span className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--text-muted)]">
              Practitioner Telemetry // Archive
            </span>
            <h1 className="mt-1.5 text-2xl font-semibold leading-[1.08] tracking-[-0.03em] text-[var(--text-primary)] lg:text-3xl">
              Learning Profile
            </h1>
          </div>

          <div className="flex items-center gap-5 font-mono text-xs tabular-nums text-[var(--text-secondary)] lg:shrink-0">
            <span className="inline-flex items-center gap-2">
              <span className="h-[5px] w-[5px] rounded-full bg-[var(--accent-primary)]" />
              {stats.currentStreakDays}d streak
            </span>
            <span className="text-[var(--text-muted)]">
              Best {stats.longestStreakDays}d
            </span>
          </div>
        </header>

        {/* Row 1: Profile Card (5/12) + Compact Clinical Consistency Hero (7/12) */}
        <section
          aria-label="Student profile and learning streak"
          className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12"
        >
          <div className="lg:col-span-5">
            <ProfileCard className="h-full" />
          </div>

          <ViewfinderFrame className="relative flex h-full flex-col justify-between gap-4 overflow-hidden border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5 lg:col-span-7 lg:px-6 lg:py-5">
            <LidarDotMatrix variant="grid" />

            <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] text-[var(--accent-primary)]">
                  <Flame className="h-4 w-4" />
                </div>
                <div>
                  <span className="block font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    Clinical Consistency
                  </span>
                  <h2 className="mt-0.5 text-xl font-semibold leading-tight tracking-[-0.03em] tabular-nums text-[var(--text-primary)]">
                    {stats.currentStreakDays}{" "}
                    <span className="text-sm font-normal text-[var(--text-muted)]">
                      {stats.currentStreakDays === 1 ? "day" : "days"}
                    </span>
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
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-2.5 py-0.5 font-mono text-xs font-medium tabular-nums text-[var(--accent-primary)]">
                  Best {stats.longestStreakDays}d
                </span>
              </div>
            </div>

            {/* 7-day horizontal visual streak tracker */}
            <div className="relative z-10 grid grid-cols-7 gap-1.5">
              {stats.weeklyActivity.map((day) => (
                <div
                  key={day.isoDate}
                  className={cn(
                    "flex items-center justify-center gap-1.5 rounded-none border py-2 text-center transition-colors",
                    day.active
                      ? "border-[var(--accent-primary)]/45 bg-[var(--bg-surface-elevated)] text-[var(--text-primary)]"
                      : "border-[var(--border-hairline)] bg-transparent text-[var(--text-muted)]"
                  )}
                >
                  <span className="font-mono text-[11px] uppercase">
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
          </ViewfinderFrame>
        </section>

        {/* Row 2: 5 Fixed StatCards in a single unified row (details open in right drawer) */}
        <section
          aria-label="Clinical performance metrics"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
        >
          <StatCard
            label="Overall Clinical Score"
            value={stats.overallScorePct}
            unit="%"
            icon={<Award className="h-4 w-4 text-[var(--accent-primary)]" />}
            expanded={activeDrawer === "score"}
            onAction={() =>
              setActiveDrawer((prev) => (prev === "score" ? null : "score"))
            }
            actionLabel="Open overall clinical score breakdown"
          />

          <StatCard
            label="Red-Flag Detection"
            value={stats.redFlagDetectionRatePct}
            unit="%"
            icon={
              <ShieldAlert className="h-4 w-4 text-[var(--accent-primary)]" />
            }
          />

          <StatCard
            label="Case Completion Rate"
            value={stats.completionRatePct}
            unit="%"
            icon={<Target className="h-4 w-4 text-[var(--accent-secondary)]" />}
          />

          <StatCard
            label="Consultations Completed"
            value={stats.completedCount}
            unit={stats.completedCount === 1 ? "case" : "cases"}
            icon={
              <CheckCircle2 className="h-4 w-4 text-[var(--accent-primary)]" />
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
            label="Total Practice Time"
            value={stats.totalMinutes}
            unit="min"
            icon={<Clock className="h-4 w-4 text-[var(--accent-secondary)]" />}
          />
        </section>

        {/* Row 2b: Aggregated Strengths vs Focus Areas (Collapsed by Default) */}
        <section
          aria-label="Recurring clinical strengths and focus areas"
          className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2"
        >
          <CollapsiblePanel
            defaultOpen={defaultExpandedSections?.strengths ?? false}
            eyebrow="Skills Telemetry"
            title="Strengths"
            badge={
              <span className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-0.5 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                {stats.topStrengths.length} recurring
              </span>
            }
            className="bg-[var(--bg-canvas)]"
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
                    className="space-y-1 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-medium text-[var(--text-primary)]">
                        {item.skill}
                      </span>
                      <span className="rounded-none border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-2 py-0.5 font-mono text-[10px] tabular-nums text-[var(--accent-primary)]">
                        ×{item.count}
                      </span>
                    </div>
                    {item.latestEvidence && (
                      <p className="line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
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
              <span className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-0.5 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                {stats.topFocusAreas.length} active
              </span>
            }
            className="bg-[var(--bg-canvas)]"
          >
            {stats.topFocusAreas.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                Complete consultations to surface targeted areas for
                improvement.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {stats.topFocusAreas.map((item) => (
                  <div
                    key={item.skill}
                    className="space-y-1 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-medium text-[var(--text-primary)]">
                        {item.skill}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {item.priority && (
                          <span
                            className={cn(
                              "rounded-none border px-1.5 py-0.5 font-mono text-[10px] uppercase",
                              item.priority === "high"
                                ? "border-rose-500/50 text-rose-400"
                                : item.priority === "medium"
                                  ? "border-[var(--accent-secondary)]/50 text-[var(--accent-secondary)]"
                                  : "border-[var(--border-hairline)] text-[var(--text-muted)]"
                            )}
                          >
                            {item.priority}
                          </span>
                        )}
                        <span className="rounded-none border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-2 py-0.5 font-mono text-[10px] tabular-nums text-[var(--text-muted)]">
                          ×{item.count}
                        </span>
                      </div>
                    </div>
                    {item.recommendation && (
                      <p className="line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {item.recommendation}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CollapsiblePanel>
        </section>

        {/* Row 3: Specialty Breakdown (Expanded) */}
        <section aria-label="Specialty breakdown">
          <ViewfinderFrame className="flex flex-col border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <TrendingUp className="h-4 w-4 text-[var(--accent-secondary)]" />
                <h2 className="text-base font-semibold tracking-[-0.03em] text-[var(--text-primary)]">
                  Specialty Breakdown
                </h2>
              </div>
              <span className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-2.5 py-0.5 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                {stats.specialtyStats.length} Departments
              </span>
            </div>

            <div className="grid grid-cols-1 gap-x-8 gap-y-3.5 px-5 py-4 md:grid-cols-2">
              {stats.specialtyStats.map(
                ({ role, completedCount, averagePct }) => {
                  const Icon = role.icon;
                  return (
                    <div key={role.id} className="flex items-center gap-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] text-[var(--accent-primary)]">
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
          </ViewfinderFrame>
        </section>

        {/* Row 4: Patient Archive (All Consultations, Collapsed by Default) */}
        <CollapsiblePanel
          defaultOpen={defaultExpandedSections?.patientArchive ?? false}
          eyebrow="Consultation Records"
          title="Patient Archive"
          badge={
            <span className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-0.5 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
              {stats.sessions.length}
            </span>
          }
          className="bg-[var(--bg-canvas)]"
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
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                          {session.patientName}
                        </span>
                        <span className="rounded-none border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                          {session.roleName} · Lv.{session.difficulty}
                        </span>
                        {isCompleted && scorePct !== null ? (
                          <span className="rounded-full border border-[var(--accent-primary)]/45 bg-[var(--accent-primary-soft)] px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-[var(--accent-primary)]">
                            Completed · {scorePct}%
                          </span>
                        ) : (
                          <span className="rounded-full border border-[var(--accent-secondary)]/45 bg-[var(--bg-surface-elevated)] px-2 py-0.5 font-mono text-[10px] font-medium text-[var(--accent-secondary)]">
                            In Progress
                          </span>
                        )}
                      </div>
                      <div className="mt-1 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                        {session.completedAt ?? session.updatedAt} ·{" "}
                        {formatDuration(session.elapsedSeconds)}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <Link
                        href={primaryHref}
                        className="inline-flex items-center rounded-full border border-[var(--border-input)] px-3 py-1 font-mono text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
                      >
                        {isCompleted ? "View Grading" : "Open"}
                      </Link>
                      <button
                        type="button"
                        onClick={() => onRestartSession(session.id)}
                        title="Restart session"
                        aria-label={`Restart ${session.patientName}`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-input)] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
                      >
                        <RotateCcw className="h-3 w-3" />
                      </button>
                      {archiveConfirmDeleteId === session.id ? (
                        <div className="inline-flex h-7 items-center gap-1 rounded-full border border-rose-500/60 bg-[var(--bg-surface-elevated)] px-2">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteSession(session.id);
                              setArchiveConfirmDeleteId(null);
                              if (selectedSessionId === session.id) {
                                setSelectedSessionId(null);
                              }
                            }}
                            className="font-mono text-[10px] font-medium text-rose-400 hover:text-rose-300"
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
                          className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-input)] text-[var(--text-secondary)] transition-colors hover:border-rose-500/60 hover:text-rose-400"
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
      </main>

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
        width="md"
      >
        <div className="space-y-6">
          {/* Corner-bracketed KPI strip */}
          <ViewfinderFrame className="border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-4 py-3.5">
            <dl className="grid grid-cols-3 divide-x divide-[var(--border-hairline)]">
              <div className="pr-3">
                <dt className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  Evaluated
                </dt>
                <dd className="mt-1 font-mono text-base font-semibold tabular-nums text-[var(--text-primary)]">
                  {stats.completedCount} cases
                </dd>
              </div>
              <div className="px-3">
                <dt className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  Completion
                </dt>
                <dd className="mt-1 font-mono text-base font-semibold tabular-nums text-[var(--text-primary)]">
                  {stats.completionRatePct}%
                </dd>
              </div>
              <div className="pl-3">
                <dt className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  Top Skill
                </dt>
                <dd className="mt-1 truncate font-mono text-base font-semibold tabular-nums text-[var(--accent-secondary)]">
                  {topSkill ? `${topSkill.percentage}%` : "—"}
                </dd>
              </div>
            </dl>
          </ViewfinderFrame>

          <div className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
            {stats.skillAverages.map((skill) => (
              <div key={skill.key} className="py-3.5">
                <ProgressBar
                  label={skill.label}
                  percentage={skill.percentage}
                  tone={skill.percentage >= 85 ? "primary" : "secondary"}
                  size="md"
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
        width="lg"
      >
        {stats.completedSessions.length === 0 ? (
          <div className="rounded-none border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] p-8 text-center text-sm text-[var(--text-muted)]">
            Complete your first consultation to see individual breakdown stats.
          </div>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* List of completed consultations */}
              <ul className="max-h-[calc(100dvh-13rem)] divide-y divide-[var(--border-hairline)] overflow-y-auto border-y border-[var(--border-hairline)] pr-1 lg:col-span-5">
                {stats.completedSessions.map((session) => {
                  const isSelected = activeSession?.id === session.id;
                  return (
                    <li key={session.id}>
                      <div
                        className={cn(
                          "flex w-full items-center justify-between gap-2 px-3 py-3 transition-colors",
                          isSelected
                            ? "bg-[var(--bg-surface-elevated)]"
                            : "hover:bg-[var(--bg-surface-hover)]"
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedSessionId(session.id)}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                        >
                          <span
                            className={cn(
                              "h-[5px] w-[5px] shrink-0 rounded-full",
                              isSelected
                                ? "bg-[var(--accent-primary)]"
                                : "bg-[var(--dot-subtle)]"
                            )}
                          />
                          <div className="min-w-0">
                            <div className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                              {session.patientName}
                            </div>
                            <div className="truncate font-mono text-xs tabular-nums text-[var(--text-muted)]">
                              {session.roleName} · Lv.{session.difficulty} ·{" "}
                              {formatDuration(session.elapsedSeconds)}
                            </div>
                          </div>
                        </button>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="mr-1 font-mono text-xs font-semibold tabular-nums text-[var(--accent-primary)]">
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
                                  if (selectedSessionId === session.id) {
                                    setSelectedSessionId(null);
                                  }
                                }}
                                className="font-mono text-[10px] font-medium text-rose-400 hover:text-rose-300"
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
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {/* Selected individual consultation detailed percentages */}
              {activeSession && (
                <ViewfinderFrame className="flex flex-col justify-between gap-5 border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] p-5 lg:col-span-7">
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-2.5 border-b border-[var(--border-hairline)] pb-4">
                      <div>
                        <span className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                          {activeSession.roleName} · Lv.
                          {activeSession.difficulty}
                        </span>
                        <h3 className="mt-1 text-lg font-semibold tracking-[-0.03em] text-[var(--text-primary)]">
                          {activeSession.patientName}
                        </h3>
                        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                          {activeSession.patientMeta}
                        </p>
                      </div>

                      <div className="flex flex-col items-end gap-1.5">
                        <span className="font-mono text-2xl font-semibold tracking-[-0.03em] tabular-nums text-[var(--text-primary)]">
                          {activeSession.resolvedMetrics.overallPct}%
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs uppercase tracking-[0.1em] text-[var(--accent-primary)]">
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
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-3 text-xs text-[var(--text-muted)]">
                    <span className="font-mono tabular-nums">
                      {activeSession.messages.length} conversation turns ·{" "}
                      {activeSession.completedAt ?? activeSession.updatedAt}
                    </span>
                    <Link
                      href={`/results?sessionId=${encodeURIComponent(activeSession.id)}`}
                      className="font-mono text-xs text-[var(--text-primary)] transition-colors hover:text-[var(--accent-primary)]"
                    >
                      Open full report →
                    </Link>
                  </div>
                </ViewfinderFrame>
              )}
            </div>

            <div className="flex justify-end">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setActiveDrawer("score")}
              >
                <Award className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                View Overall Clinical Score ({stats.overallScorePct}%)
              </Button>
            </div>
          </div>
        )}
      </SlideOverDrawer>
    </DesktopFrame>
  );
}
