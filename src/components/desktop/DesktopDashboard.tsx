"use client";

import {
  Fragment,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  LogIn,
  RotateCcw,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  deleteChatSession,
  getChatSessionsServerSnapshot,
  getChatSessionsSnapshot,
  isUnfinishedSessionStatus,
  resetChatSession,
  subscribeChatSessions,
} from "@/lib/chat-sessions";
import { PRACTITIONER_ROLES } from "@/lib/clinical-presets";
import {
  buildPatientConsultationUrl,
  buildSurpriseMeOptions,
  isAvatarSupportedCase,
  loadAvatarCapableFallbackCase,
} from "@/lib/patient-engine-client";
import {
  generateProductionCaseStream,
  type GenerationStreamProgress,
} from "@/lib/patient-engine-stream";
import { ClinicalPointCloud } from "@/components/desktop/ClinicalPointCloud";
import { useProfileStats } from "@/hooks/useProfileStats";
import {
  Button,
  ChatTranscript,
  DesktopFrame,
  DesktopHeader,
  TimerBadge,
  ViewfinderFrame,
  buttonVariants,
} from "@/components/ui";
import { GenerationProgressStrip } from "@/components/ui/GenerationProgressStrip";
import { cn } from "@/lib/utils";

export function DesktopDashboard() {
  const router = useRouter();
  const { user, isLoading: isAuthLoading, openAuthModal } = useAuth();
  const stats = useProfileStats();
  const sessions = useSyncExternalStore(
    subscribeChatSessions,
    getChatSessionsSnapshot,
    getChatSessionsServerSnapshot
  );

  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(
    null
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isLaunching, setIsLaunching] = useState(false);
  const [generationProgress, setGenerationProgress] =
    useState<GenerationStreamProgress | null>(null);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const isLaunchingRef = useRef(false);

  async function handleSurpriseMe() {
    if (isLaunchingRef.current) return;
    isLaunchingRef.current = true;
    setLaunchError(null);
    const defaultRole = PRACTITIONER_ROLES[0];
    setIsLaunching(true);
    setGenerationProgress({
      step: 1,
      totalSteps: 4,
      label: "Validating clinical parameters",
      elapsedMs: 0,
    });
    let navigated = false;
    try {
      const surprise = buildSurpriseMeOptions(defaultRole.id);
      const generated = await generateProductionCaseStream(defaultRole.id, {
        ...surprise,
        onProgress: setGenerationProgress,
      });
      const loaded = isAvatarSupportedCase(generated)
        ? generated
        : await loadAvatarCapableFallbackCase(defaultRole.id);
      navigated = true;
      router.push(
        buildPatientConsultationUrl({
          roleId: defaultRole.id,
          difficulty: surprise.difficulty,
          loaded,
        })
      );
    } catch {
      setLaunchError("Unable to launch Surprise Me consultation. Please try again.");
    } finally {
      if (!navigated) {
        isLaunchingRef.current = false;
        setIsLaunching(false);
      }
    }
  }

  const unfinishedSessions = useMemo(
    () => sessions.filter((s) => isUnfinishedSessionStatus(s.status)),
    [sessions]
  );

  const recentSessions = useMemo(
    () => unfinishedSessions.slice(0, 3),
    [unfinishedSessions]
  );

  const bestSkill = useMemo(() => {
    if (stats.completedCount === 0 || stats.skillAverages.length === 0) {
      return null;
    }
    return [...stats.skillAverages].sort(
      (a, b) => b.percentage - a.percentage
    )[0];
  }, [stats.completedCount, stats.skillAverages]);

  return (
    <DesktopFrame label="Practitioner desktop dashboard">
      <DesktopHeader
        brand="Clinico"
        subtitle="Clinical Simulation"
        right={
          <Link
            href="/configure"
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--border-input)] bg-transparent px-3.5 text-[13px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
          >
            Consult
          </Link>
        }
      />

      <main className="flex w-full flex-1 flex-col px-6 pb-16 pt-8 sm:px-8 lg:px-12 lg:pt-12">
        {/* Editorial Hero + Live 3D Clinical Point-Cloud */}
        <section
          aria-label="Clinical simulation overview"
          className="grid w-full grid-cols-1 items-center gap-8 border-b border-[var(--border-hairline)] pb-14 lg:grid-cols-12 lg:gap-10"
        >
          <div className="flex flex-col items-start gap-7 lg:col-span-5">
            <div>
              <div className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--text-muted)]">
                Clinical Simulation // Instrument
              </div>
              <h1 className="mt-3 text-4xl font-semibold leading-[1.05] tracking-[-0.03em] text-[var(--text-primary)] xl:text-5xl">
                Every patient,
                <br />
                assessed in real time.
              </h1>
              <p className="mt-4 max-w-md text-sm leading-relaxed text-[var(--text-secondary)]">
                Turn every clinical specialty into a live voice or text patient
                consultation with measurable diagnostic telemetry.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/configure"
                className={buttonVariants({ variant: "primary", size: "lg" })}
              >
                <span>Configure Consultation</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Button
                variant="outline"
                size="lg"
                disabled={isLaunching}
                onClick={() => void handleSurpriseMe()}
              >
                {isLaunching ? "Generating case…" : "Surprise Me"}
              </Button>
            </div>
            {(isLaunching || launchError) && (
              <GenerationProgressStrip
                className="w-full max-w-md"
                step={generationProgress?.step ?? 1}
                totalSteps={generationProgress?.totalSteps ?? 4}
                label={
                  generationProgress?.label ?? "Validating clinical parameters"
                }
                elapsedMs={generationProgress?.elapsedMs ?? 0}
                isGenerating={isLaunching}
                error={launchError}
              />
            )}

            {!isAuthLoading && !user && (
              <div className="flex w-full max-w-md flex-wrap items-center justify-between gap-2.5 border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-3.5 py-2.5 dark:bg-[var(--bg-canvas)]">
                <span className="text-xs text-[var(--text-secondary)]">
                  Guest mode ·{" "}
                  <span className="text-[var(--text-muted)]">
                    Sign in to save sessions &amp; gradings
                  </span>
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => openAuthModal("login")}
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    Log In
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => openAuthModal("signup")}
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Sign Up
                  </Button>
                </div>
              </div>
            )}

            {/* Corner-bracketed 4-stat telemetry strip */}
            <ViewfinderFrame className="w-full max-w-md bg-[var(--bg-surface-elevated)] px-4 py-3.5 dark:bg-[var(--bg-canvas)]">
              <dl className="grid grid-cols-4 divide-x divide-[var(--border-hairline)]">
                <div className="pr-3">
                  <dt className="font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]">
                    Cases
                  </dt>
                  <dd className="mt-1 font-mono text-lg font-semibold tracking-[-0.03em] tabular-nums text-[var(--text-primary)]">
                    {stats.completedCount}
                  </dd>
                </div>
                <div className="px-3">
                  <dt className="font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]">
                    Score
                  </dt>
                  <dd className="mt-1 font-mono text-lg font-semibold tracking-[-0.03em] tabular-nums text-[var(--text-primary)]">
                    {stats.overallScorePct}
                    <span className="ml-0.5 text-xs text-[var(--text-muted)]">
                      %
                    </span>
                  </dd>
                </div>
                <div className="px-3">
                  <dt className="font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]">
                    Streak
                  </dt>
                  <dd className="mt-1 font-mono text-lg font-semibold tracking-[-0.03em] tabular-nums text-[var(--text-primary)]">
                    {stats.currentStreakDays}
                    <span className="ml-0.5 text-xs text-[var(--text-muted)]">
                      d
                    </span>
                  </dd>
                </div>
                <div className="pl-3">
                  <dt className="font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]">
                    Practice
                  </dt>
                  <dd className="mt-1 font-mono text-lg font-semibold tracking-[-0.03em] tabular-nums text-[var(--text-primary)]">
                    {stats.totalMinutes}
                    <span className="ml-0.5 text-xs text-[var(--text-muted)]">
                      m
                    </span>
                  </dd>
                </div>
              </dl>
            </ViewfinderFrame>
          </div>

          <div className="lg:col-span-7">
            <ClinicalPointCloud
              topLabel="Specialties"
              topValue={`${PRACTITIONER_ROLES.length} Departments`}
              topDetail="Cardio · Neuro · Emergency · +3"
              midLabel="Consultations"
              midValue={`${stats.completedCount} completed`}
              midDetail={`${unfinishedSessions.length} active · ${stats.completionRatePct}% rate`}
              bottomLabel="Overall Clinical Score"
              bottomValue={`${stats.overallScorePct}%`}
              bottomUnit="avg"
              bottomDetail={
                bestSkill
                  ? `Top: ${bestSkill.label} (${bestSkill.percentage}%)`
                  : `${stats.currentStreakDays}d streak · ${stats.totalMinutes}m`
              }
            />
          </div>
        </section>

        {/* Compact 3-Row Recent Session Log Preview */}
        <section aria-label="Recent session log" className="mt-12">
          <div className="flex items-baseline justify-between border-b border-[var(--border-hairline)] pb-3">
            <span className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
              Session Log // Recent
            </span>
            <div className="flex items-center gap-4">
              <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                {unfinishedSessions.length} open
              </span>
              <Link
                href="/profile"
                className="font-mono text-xs text-[var(--text-secondary)] transition-colors hover:text-[var(--accent-primary)]"
              >
                Archive →
              </Link>
            </div>
          </div>

          {recentSessions.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-hairline)] py-7">
              <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
                No in-progress consultations recorded. Configure a specialty to
                begin.
              </p>
              <Link
                href="/configure"
                className="font-mono text-xs text-[var(--accent-primary)] hover:underline"
              >
                Open configurator →
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--border-hairline)] font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]">
                    <th className="py-3 pr-3 font-medium">Patient</th>
                    <th className="py-3 pr-3 font-medium">Department</th>
                    <th className="py-3 pr-3 font-medium">Level</th>
                    <th className="py-3 pr-3 font-medium">Turns</th>
                    <th className="py-3 text-right font-medium">Resume</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)] border-b border-[var(--border-hairline)]">
                  {recentSessions.map((session) => {
                    const isExpanded = expandedSessionId === session.id;
                    return (
                      <Fragment key={session.id}>
                        <tr
                          onClick={() =>
                            setExpandedSessionId(isExpanded ? null : session.id)
                          }
                          className={cn(
                            "cursor-pointer transition-colors",
                            isExpanded
                              ? "bg-[var(--bg-surface-elevated)]"
                              : "hover:bg-[var(--bg-surface-hover)]"
                          )}
                        >
                          <td className="py-3.5 pr-3">
                            <div className="flex items-center gap-2.5">
                              <span
                                className={cn(
                                  "h-[5px] w-[5px] shrink-0 rounded-full",
                                  isExpanded
                                    ? "bg-[var(--accent-primary)]"
                                    : "bg-[var(--dot-subtle)]"
                                )}
                              />
                              <span className="text-[13px] font-medium text-[var(--text-primary)]">
                                {session.patientName}
                              </span>
                              {isExpanded ? (
                                <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                              )}
                            </div>
                          </td>
                          <td className="py-3.5 pr-3 text-[13px] text-[var(--text-secondary)]">
                            {session.roleName}
                          </td>
                          <td className="py-3.5 pr-3 font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                            Lv.{session.difficulty}
                          </td>
                          <td className="py-3.5 pr-3 font-mono text-xs tabular-nums text-[var(--text-muted)]">
                            {session.messages.length}
                          </td>
                          <td
                            className="py-3.5 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <Link
                                href={`/patient?sessionId=${encodeURIComponent(session.id)}`}
                                className="inline-flex items-center rounded-full border border-[var(--border-input)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
                              >
                                Resume
                              </Link>
                              <button
                                type="button"
                                onClick={() => {
                                  resetChatSession(session.id);
                                  router.push(
                                    `/patient?sessionId=${encodeURIComponent(session.id)}`
                                  );
                                }}
                                title="Restart with same patient"
                                aria-label={`Restart ${session.patientName}`}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-input)] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
                              >
                                <RotateCcw className="h-3 w-3" />
                              </button>
                              {confirmDeleteId === session.id ? (
                                <div className="inline-flex h-7 items-center gap-1 rounded-full border border-rose-500/60 bg-[var(--bg-surface-elevated)] px-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      deleteChatSession(session.id);
                                      setConfirmDeleteId(null);
                                      if (expandedSessionId === session.id) {
                                        setExpandedSessionId(null);
                                      }
                                    }}
                                    className="font-mono text-[11px] font-medium text-rose-400 hover:text-rose-300"
                                  >
                                    Delete?
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    aria-label="Cancel delete"
                                    className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(session.id)}
                                  title="Delete session"
                                  aria-label={`Delete ${session.patientName}`}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-input)] text-[var(--text-secondary)] transition-colors hover:border-rose-500/60 hover:text-rose-400"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-[var(--bg-surface-elevated)]">
                            <td colSpan={5} className="p-0">
                              <div className="space-y-5 border-t border-[var(--border-hairline)] p-6">
                                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-3.5">
                                  <div>
                                    <div className="text-sm font-normal text-[var(--text-primary)]">
                                      {session.patientName}
                                    </div>
                                    <div className="mt-0.5 text-xs text-[var(--text-muted)]">
                                      {session.roleName} · {session.patientMeta}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-4">
                                    <TimerBadge
                                      seconds={session.elapsedSeconds}
                                      showLiveDot
                                    />
                                    <Link
                                      href={`/patient?sessionId=${encodeURIComponent(session.id)}`}
                                      className={buttonVariants({
                                        variant: "primary",
                                        size: "sm",
                                      })}
                                    >
                                      Continue consultation
                                    </Link>
                                  </div>
                                </div>

                                <ChatTranscript
                                  messages={session.messages}
                                  size="md"
                                  className="max-h-64"
                                />
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </DesktopFrame>
  );
}
