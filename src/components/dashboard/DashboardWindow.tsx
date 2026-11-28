"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, LogIn, RotateCcw, Trash2, UserPlus, X } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  deleteChatSession,
  getChatSessionsServerSnapshot,
  getChatSessionsSnapshot,
  isUnfinishedSessionStatus,
  resetChatSession,
  subscribeChatSessions,
  type StoredChatSession,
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
import { useProfileStats } from "@/hooks/useProfileStats";
import {
  Button,
  ChatTranscript,
  LidarDotMatrix,
  MobileFrame,
  MobileFrameFooter,
  MobileFrameHeader,
  TimerBadge,
  ViewfinderFrame,
  buttonVariants,
} from "@/components/ui";
import { GenerationProgressStrip } from "@/components/ui/GenerationProgressStrip";

type DashboardView = "home" | "session-detail";

export function DashboardWindow() {
  const router = useRouter();
  const { user, isLoading: isAuthLoading, openAuthModal } = useAuth();
  const stats = useProfileStats();
  const sessions = useSyncExternalStore(
    subscribeChatSessions,
    getChatSessionsSnapshot,
    getChatSessionsServerSnapshot
  );

  const [view, setView] = useState<DashboardView>("home");
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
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

  const selectedSession = useMemo<StoredChatSession | undefined>(
    () => unfinishedSessions.find((s) => s.id === selectedSessionId),
    [unfinishedSessions, selectedSessionId]
  );

  function handleInspectSession(session: StoredChatSession) {
    setSelectedSessionId(session.id);
    setView("session-detail");
  }

  return (
    <MobileFrame label="Practitioner landing dashboard">
      {view === "home" && (
        <MobileFrameHeader
          brand="Clinico"
          right={
            <Link
              href="/configure"
              className="inline-flex h-8 items-center rounded-full border border-[var(--border-input)] px-3 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
            >
              Consult
            </Link>
          }
        />
      )}

      {view === "session-detail" && (
        <MobileFrameHeader
          backLabel="Overview"
          onBack={() => setView("home")}
          center={
            <span className="truncate text-xs font-normal text-[var(--text-primary)]">
              {selectedSession?.patientName ?? "Session log"}
            </span>
          }
          right={
            selectedSession ? (
              <TimerBadge
                seconds={selectedSession.elapsedSeconds}
                showLiveDot
              />
            ) : null
          }
        />
      )}

      {/* VIEW 1: Pure Breathing Landing Page */}
      {view === "home" && (
        <div className="flex-1 overflow-y-auto px-5 py-6">
          <section
            aria-label="Clinical simulation overview"
            className="relative overflow-hidden border-b border-[var(--border-hairline)] pb-7"
          >
            <LidarDotMatrix variant="radial" className="-inset-x-4 -top-4" />
            <div className="relative z-10">
              <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                Clinical Simulation
              </div>
              <h1 className="mt-2.5 text-2xl font-medium leading-[1.05] tracking-[-0.035em] text-[var(--text-primary)]">
                Every patient, assessed in real time.
              </h1>
              <p className="mt-2.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                Live voice or text patient consultations with measurable
                diagnostic telemetry.
              </p>

              <div className="mt-5 flex flex-col gap-2.5">
                <Link
                  href="/configure"
                  className={buttonVariants({
                    variant: "primary",
                    size: "lg",
                    className: "w-full",
                  })}
                >
                  <span>Configure Consultation</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Button
                  variant="outline"
                  size="lg"
                  disabled={isLaunching}
                  onClick={() => void handleSurpriseMe()}
                  className="w-full"
                >
                  {isLaunching ? "Generating case…" : "Surprise Me"}
                </Button>
                {(isLaunching || launchError) && (
                  <GenerationProgressStrip
                    step={generationProgress?.step ?? 1}
                    totalSteps={generationProgress?.totalSteps ?? 4}
                    label={
                      generationProgress?.label ??
                      "Validating clinical parameters"
                    }
                    elapsedMs={generationProgress?.elapsedMs ?? 0}
                    isGenerating={isLaunching}
                    error={launchError}
                  />
                )}

                {!isAuthLoading && !user && (
                  <div className="flex flex-col gap-2 border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-3 py-2.5 dark:bg-[var(--bg-canvas)]">
                    <span className="text-[11px] text-[var(--text-secondary)]">
                      Guest mode · Sign in to save sessions &amp; gradings
                    </span>
                    <div className="grid grid-cols-2 gap-2">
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
              </div>

              <ViewfinderFrame className="mt-5 bg-[var(--bg-surface-elevated)] px-3 py-3 dark:bg-[var(--bg-canvas)]">
                <dl className="grid grid-cols-3 divide-x divide-[var(--border-hairline)] text-center">
                  <div className="pr-2">
                    <dt className="font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]">
                      Cases
                    </dt>
                    <dd className="mt-0.5 font-mono text-sm font-normal tabular-nums text-[var(--text-primary)]">
                      {stats.completedCount}
                    </dd>
                  </div>
                  <div className="px-2">
                    <dt className="font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]">
                      Score
                    </dt>
                    <dd className="mt-0.5 font-mono text-sm font-normal tabular-nums text-[var(--text-primary)]">
                      {stats.overallScorePct}%
                    </dd>
                  </div>
                  <div className="pl-2">
                    <dt className="font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]">
                      Practice
                    </dt>
                    <dd className="mt-0.5 font-mono text-sm font-normal tabular-nums text-[var(--text-primary)]">
                      {stats.totalMinutes}m
                    </dd>
                  </div>
                </dl>
              </ViewfinderFrame>
            </div>
          </section>

          <section aria-label="Recent session log" className="mt-7 pb-2">
            <div className="flex items-baseline justify-between border-b border-[var(--border-hairline)] pb-2.5">
              <span className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                Session Log // Recent
              </span>
              <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                {unfinishedSessions.length} open
              </span>
            </div>

            {recentSessions.length === 0 ? (
              <div className="border-b border-[var(--border-hairline)] py-6 text-[13px] leading-relaxed text-[var(--text-muted)]">
                No in-progress consultations recorded.
              </div>
            ) : (
              <ul className="divide-y divide-[var(--border-hairline)] border-b border-[var(--border-hairline)]">
                {recentSessions.map((session) => (
                  <li
                    key={session.id}
                    className="flex items-center justify-between gap-3 py-3.5"
                  >
                    <button
                      type="button"
                      onClick={() => handleInspectSession(session)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-2">
                        <span className="h-[5px] w-[5px] shrink-0 rounded-full bg-[var(--accent-primary)]" />
                        <span className="truncate text-[13px] font-normal text-[var(--text-primary)]">
                          {session.patientName}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate pl-3.5 font-mono text-xs tabular-nums text-[var(--text-muted)]">
                        {session.roleName} · Lv.{session.difficulty} ·{" "}
                        {session.messages.length}{" "}
                        {session.messages.length === 1 ? "turn" : "turns"}
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <Link
                        href={`/patient?sessionId=${encodeURIComponent(session.id)}`}
                        className="shrink-0 rounded-full border border-[var(--border-input)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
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
                              if (selectedSessionId === session.id) {
                                setSelectedSessionId(null);
                                setView("home");
                              }
                            }}
                            className="font-mono text-[11px] font-medium text-rose-400"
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
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* VIEW 2: Inspected Session Log Detail */}
      {view === "session-detail" && selectedSession && (
        <>
          <div className="flex flex-1 flex-col gap-3 overflow-hidden px-5 pt-4">
            <div className="flex items-baseline justify-between gap-3 border-b border-[var(--border-hairline)] pb-3.5">
              <div className="min-w-0">
                <div className="text-sm font-normal text-[var(--text-primary)]">
                  {selectedSession.patientName}
                </div>
                <div className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                  {selectedSession.roleName} · {selectedSession.patientMeta}
                </div>
              </div>
              <span className="shrink-0 font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                Lv.{selectedSession.difficulty}
              </span>
            </div>

            <ChatTranscript messages={selectedSession.messages} />
          </div>

          <MobileFrameFooter>
            <Link
              href={`/patient?sessionId=${encodeURIComponent(selectedSession.id)}`}
              className={buttonVariants({
                variant: "primary",
                size: "lg",
                className: "w-full",
              })}
            >
              Continue consultation
            </Link>
          </MobileFrameFooter>
        </>
      )}
    </MobileFrame>
  );
}
