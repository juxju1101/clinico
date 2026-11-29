"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  FileText,
  Lightbulb,
  RotateCcw,
  Share2,
  Trash2,
  X,
} from "lucide-react";
import {
  stripProxyViaSuffix,
  usePatientConsultation,
} from "@/hooks/usePatientConsultation";
import { useSharePatient } from "@/hooks/useSharePatient";
import {
  getChatSessionById,
  upsertChatSession,
  type StoredChatSession,
} from "@/lib/chat-sessions";
import { resolveSessionMetrics } from "@/lib/profile-stats";
import type { DoctorWrapUp } from "@/lib/session-evaluation";
import { buildLoadedCaseBlueprintFromProfile } from "@/lib/shared-patients";
import { AvatarViewport } from "@/modules/avatar";
import { ConcludeConsultationModal } from "@/components/patient/ConcludeConsultationModal";
import { SharePatientModal } from "@/components/share/SharePatientModal";
import {
  Button,
  ChatTranscript,
  DesktopFrame,
  DesktopHeader,
  InteractionDock,
  PatientChartModal,
  TimerBadge,
} from "@/components/ui";

const COMPLETE_TIMEOUT_MS = 8000;

export function DesktopPatientSessionView() {
  const {
    sessionId,
    profile,
    speakerLabel,
    activeCase,
    facts,
    revealedFactIds,
    avatarMode,
    avatarUrl,
    avatarStageProps,
    cameraView,
    setCameraView,
    coachHint,
    difficulty,
    mode,
    messages,
    emotion,
    draftText,
    chatError,
    setDraftText,
    interimVoiceText,
    isListening,
    isMicMuted,
    isVoiceConnecting,
    isThinking,
    isSpeaking,
    audioEnabled,
    voiceError,
    elapsedSeconds,
    isCompleting,
    isResetting,
    recoveryNotice,
    dismissRecoveryNotice,
    sendMessage,
    toggleVoiceRecording,
    handleModeChange,
    handleToggleAudio,
    handleCompleteSession,
    handleResetSession,
    handleDeleteSession,
  } = usePatientConsultation();

  const router = useRouter();
  const [chartSessionId, setChartSessionId] = useState<string | null>(null);
  const [concludeSessionId, setConcludeSessionId] = useState<string | null>(
    null
  );
  const [isCompletingSession, setIsCompletingSession] = useState(false);
  const [confirmAction, setConfirmAction] = useState<
    "restart" | "delete" | null
  >(null);
  const {
    isSharing,
    isModalOpen: isShareModalOpen,
    shareResult,
    shareError,
    sharePatient,
    closeModal: closeShareModal,
  } = useSharePatient();

  function handleShareCurrentPatient() {
    const blueprint =
      activeCase ??
      buildLoadedCaseBlueprintFromProfile(profile, difficulty, facts);
    void sharePatient({
      loadedCase: blueprint,
      roleId: profile.roleId,
      caseKey: activeCase?.key,
      caseId: activeCase?.caseId,
      personalityId: activeCase?.personalityId,
    });
  }

  function persistFallbackSessionAndNavigate(wrapUp?: DoctorWrapUp) {
    try {
      const existing = getChatSessionById(sessionId);
      const completedAt = new Date().toISOString().slice(0, 10);
      const anamnesisList = facts.filter((f) => !f.onFile);
      const criticalList = anamnesisList.filter((f) => f.isCritical);
      const revealedSet = new Set(revealedFactIds);
      const revealedCriticalCount = criticalList.filter((f) =>
        revealedSet.has(f.id)
      ).length;
      const baseSession: StoredChatSession = {
        id: sessionId,
        sessionId,
        roleId: profile.roleId,
        roleName: profile.roleName,
        patientName: profile.patientName,
        patientMeta: profile.patientMeta,
        difficulty,
        status: "completed",
        elapsedSeconds,
        updatedAt: "Just now",
        startedAt: existing?.startedAt ?? completedAt,
        completedAt,
        emotion,
        messages,
        caseKey: activeCase?.key ?? existing?.caseKey ?? undefined,
        caseId: activeCase?.caseId ?? existing?.caseId,
        personalityId:
          activeCase?.personalityId ?? existing?.personalityId ?? undefined,
        patientCase: activeCase ?? existing?.patientCase ?? undefined,
        revealedFactIds,
        factsTotalCount:
          anamnesisList.length > 0 ? anamnesisList.length : undefined,
        criticalFactsTotalCount:
          criticalList.length > 0 ? criticalList.length : undefined,
        revealedCriticalFactsCount:
          criticalList.length > 0 ? revealedCriticalCount : undefined,
        avgLatencyMs: existing?.avgLatencyMs,
        doctorWrapUp: wrapUp ?? existing?.doctorWrapUp,
      };
      const metrics = resolveSessionMetrics(baseSession);
      upsertChatSession({
        ...baseSession,
        metrics,
        evaluationSummary: existing?.evaluationSummary,
        strengths: existing?.strengths,
        improvements: existing?.improvements,
        missedCriticalFacts: existing?.missedCriticalFacts,
        doctorWrapUp: wrapUp ?? existing?.doctorWrapUp,
        evaluation: existing?.evaluation,
        evaluationStatus: existing?.evaluationStatus ?? "pending",
      });
    } catch {
      // Ignore storage errors so fallback navigation always proceeds
    }
    router.push(`/results?sessionId=${encodeURIComponent(sessionId)}`);
  }

  async function completeSessionWithTimeout(wrapUp?: DoctorWrapUp) {
    if (isCompletingSession) return;
    setIsCompletingSession(true);
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      if (isCompleting) {
        persistFallbackSessionAndNavigate(wrapUp);
        return;
      }
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(new Error("Session completion timed out"));
        }, COMPLETE_TIMEOUT_MS);
      });
      await Promise.race([handleCompleteSession(wrapUp), timeoutPromise]);
    } catch {
      persistFallbackSessionAndNavigate(wrapUp);
    } finally {
      if (timeoutId !== undefined) {
        clearTimeout(timeoutId);
      }
      setIsCompletingSession(false);
      setConcludeSessionId(null);
    }
  }
  const isChartOpen = chartSessionId === sessionId;
  const isConcludeOpen = concludeSessionId === sessionId;
  const isHintOpen = Boolean(coachHint.hint || coachHint.error);

  const anamnesisFacts = useMemo(
    () => facts.filter((f) => !f.onFile),
    [facts]
  );

  const discoveredFactsCount = useMemo(() => {
    const revealedSet = new Set(revealedFactIds);
    return anamnesisFacts.filter((f) => revealedSet.has(f.id)).length;
  }, [anamnesisFacts, revealedFactIds]);

  const [acknowledgedFinding, setAcknowledgedFinding] = useState<{
    sessionId: string;
    count: number;
  }>({ sessionId, count: 0 });

  const currentAcknowledged =
    acknowledgedFinding.sessionId === sessionId ? acknowledgedFinding.count : 0;
  const hasNewFinding =
    discoveredFactsCount > 0 && discoveredFactsCount > currentAcknowledged;

  useEffect(() => {
    if (!hasNewFinding) return;
    const timer = setTimeout(() => {
      setAcknowledgedFinding({ sessionId, count: discoveredFactsCount });
    }, 5000);
    return () => clearTimeout(timer);
  }, [discoveredFactsCount, hasNewFinding, sessionId]);

  return (
    <DesktopFrame label="Patient consultation desktop workspace" lockedViewport>
      <DesktopHeader
        brand="Clinico"
        subtitle="Consultation"
        backLabel="Configure"
        backHref="/configure"
        center={
          <div className="flex max-w-[190px] items-center gap-2 font-mono text-xs tabular-nums text-[var(--text-secondary)] xl:max-w-none">
            <span className="truncate">{profile.roleName}</span>
            <span className="text-[var(--text-muted)]">/</span>
            <span className="shrink-0 text-[var(--text-primary)]">
              Lv.{difficulty}
            </span>
          </div>
        }
        right={
          <div className="flex items-center gap-2 xl:gap-2.5">
            <TimerBadge seconds={elapsedSeconds} showLiveDot className="px-1.5" />
            {confirmAction === "restart" ? (
              <div className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-primary)]/60 bg-[var(--bg-surface-elevated)] px-2 py-0.5">
                <button
                  type="button"
                  disabled={isResetting || isCompletingSession}
                  onClick={() => {
                    setConfirmAction(null);
                    void handleResetSession();
                  }}
                  className="font-mono text-xs font-medium text-[var(--accent-primary)] transition-colors hover:opacity-80 disabled:opacity-45"
                >
                  {isResetting ? "Resetting…" : "Confirm Restart"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  aria-label="Cancel restart"
                  className="text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : confirmAction === "delete" ? (
              <div className="inline-flex items-center gap-1 rounded-full border border-rose-600/60 bg-[var(--bg-surface-elevated)] px-2 py-0.5 dark:border-rose-500/60">
                <button
                  type="button"
                  disabled={isCompletingSession}
                  onClick={() => {
                    setConfirmAction(null);
                    handleDeleteSession();
                  }}
                  className="font-mono text-xs font-medium text-rose-700 transition-colors hover:text-rose-800 disabled:opacity-45 dark:text-rose-400 dark:hover:text-rose-300"
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  aria-label="Cancel delete"
                  className="text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isSharing || isCompletingSession}
                  onClick={handleShareCurrentPatient}
                  title="Share this patient blueprint via link"
                  aria-label="Share patient"
                >
                  <Share2 className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  <span className="hidden xl:inline">
                    {isSharing ? "Sharing…" : "Share"}
                  </span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isResetting || isCompletingSession}
                  onClick={() => setConfirmAction("restart")}
                  title="Restart consultation with same patient"
                  aria-label="Restart consultation"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  <span className="hidden xl:inline">Restart</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isCompletingSession}
                  onClick={() => setConfirmAction("delete")}
                  title="Delete consultation"
                  aria-label="Delete consultation"
                  className="hover:border-rose-600/60 hover:text-rose-700 dark:hover:border-rose-500/60 dark:hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  <span className="hidden xl:inline">Delete</span>
                </Button>
              </>
            )}
            <Button
              variant="primary"
              size="sm"
              disabled={isCompletingSession}
              onClick={() => setConcludeSessionId(sessionId)}
              title="End consultation"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {isCompletingSession ? "Saving…" : "End consultation"}
            </Button>
          </div>
        }
      />

      {/* Persistent Asymmetric 2-Column Workspace (40% / 60% split) */}
      <main className="grid min-h-0 w-full flex-1 grid-cols-1 gap-6 overflow-hidden px-6 py-5 sm:px-8 lg:grid-cols-12 lg:gap-12 lg:px-12 lg:py-6">
        {/* Left: ViewfinderFrame 3D Avatar Viewport */}
        <div className="flex min-h-0 flex-col gap-4 overflow-hidden lg:col-span-5">
          <AvatarViewport
            patientName={profile.patientName}
            patientMeta={stripProxyViaSuffix(profile.patientMeta)}
            emotion={emotion}
            isSpeaking={isSpeaking}
            isListening={isListening}
            isThinking={isThinking}
            audioEnabled={audioEnabled}
            onToggleAudio={handleToggleAudio}
            audioBandsRef={avatarStageProps.audioBandsRef}
            latestPatientText={avatarStageProps.latestPatientText}
            difficultyIntensity={avatarStageProps.difficultyIntensity}
            personaPresentation={avatarStageProps.personaPresentation}
            onControllerReady={avatarStageProps.onControllerReady}
            avatarMode={avatarMode}
            avatarUrl={avatarUrl}
            cameraView={cameraView}
            onCameraViewChange={setCameraView}
            difficultyLevel={difficulty}
            discoveredFactsCount={discoveredFactsCount}
            totalFactsCount={anamnesisFacts.length}
            hasNewFinding={hasNewFinding}
            onOpenChart={() => setChartSessionId(sessionId)}
            turnCount={messages.length}
            size="lg"
            className="min-h-0 flex-1"
          />
        </div>

        {/* Right: Calm Unboxed Consultation Transcript Stream + Interaction Dock */}
        <section
          aria-label="Consultation transcript and controls"
          className="flex min-h-0 flex-col overflow-hidden lg:col-span-7 lg:border-l lg:border-[var(--border-hairline)] lg:pl-10"
        >
          <div className="flex shrink-0 items-baseline justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
            <div className="min-w-0">
              <div className="flex min-w-0 items-center gap-2">
                <h2 className="shrink-0 text-lg font-semibold leading-[1.05] tracking-[-0.03em] text-[var(--text-primary)]">
                  Consultation transcript
                </h2>
                {speakerLabel && (
                  <span className="inline-flex max-w-[200px] shrink-0 items-center truncate rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-2 py-0.5 font-mono text-[10px] leading-none text-[var(--text-secondary)]">
                    Speaking with {speakerLabel}
                  </span>
                )}
              </div>
              <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                {profile.patientName} · {profile.roleName}
              </p>
            </div>
            <span className="shrink-0 font-mono text-xs tabular-nums text-[var(--text-muted)]">
              {anamnesisFacts.length > 0
                ? `${messages.length} ${messages.length === 1 ? "turn" : "turns"} · ${discoveredFactsCount}/${anamnesisFacts.length} findings`
                : `${messages.length} ${messages.length === 1 ? "turn" : "turns"}`}
            </span>
          </div>

          {/* Recovery Banner for missing/invalid caseKey or sessionId */}
          {recoveryNotice && (
            <div
              role="status"
              className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border-hairline)] border-l-2 border-l-amber-500/75 bg-[var(--bg-surface-elevated)] px-4 py-2.5 text-[13px] leading-relaxed text-[var(--text-secondary)]"
            >
              <span>{recoveryNotice}</span>
              <button
                type="button"
                onClick={dismissRecoveryNotice}
                aria-label="Dismiss recovery notice"
                className="shrink-0 text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Top Hairline Coach Hint Annotation Bar */}
          {(coachHint.hint || coachHint.error) && (
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--border-hairline)] border-l-2 border-l-[var(--accent-primary)] bg-[var(--bg-surface-elevated)] px-4 py-3 text-[13px] text-[var(--text-primary)]">
              <div className="flex items-start gap-2.5">
                <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
                <div>
                  {coachHint.targetTopic && (
                    <span className="mr-2 font-mono text-xs uppercase tracking-[0.1em] text-[var(--accent-primary)]">
                      {coachHint.targetTopic}:
                    </span>
                  )}
                  <span className="leading-relaxed text-[var(--text-primary)]">
                    {coachHint.hint ?? coachHint.error}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={coachHint.clearHint}
                aria-label="Dismiss coach hint"
                className="shrink-0 text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          <ChatTranscript
            messages={messages}
            interimText={interimVoiceText}
            isThinking={isThinking}
            size="lg"
            className="min-h-0 flex-1 overflow-y-auto py-2"
          />

          <div className="relative shrink-0">
            {mode === "write" && chatError && (
              <p role="alert" className="px-3 py-2 text-xs text-[var(--text-primary)]">{chatError}</p>
            )}
            <InteractionDock
              mode={mode}
              onModeChange={handleModeChange}
              draftText={draftText}
              onDraftChange={setDraftText}
              onSendText={() => void sendMessage(draftText, "write")}
              isListening={isListening}
              onToggleListening={toggleVoiceRecording}
              isMuted={isMicMuted}
              isConnecting={isVoiceConnecting}
              audioEnabled={audioEnabled}
              onToggleAudio={handleToggleAudio}
              isBusy={isThinking}
              voiceHint={voiceError}
              size="lg"
              className="border-t border-[var(--border-hairline)] pt-5"
              rightActions={
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={coachHint.isLoading}
                    aria-pressed={isHintOpen}
                    onClick={() => {
                      if (isHintOpen) {
                        coachHint.clearHint();
                      } else {
                        void coachHint.requestHint();
                      }
                    }}
                    className={
                      isHintOpen
                        ? "border-[var(--accent-primary)]/60 text-[var(--text-primary)]"
                        : undefined
                    }
                    title={
                      isHintOpen
                        ? "Hide Socratic coach hint"
                        : "Get Socratic coach hint"
                    }
                  >
                    <Lightbulb className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                    {coachHint.isLoading ? "Thinking…" : "Coach Hint"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setChartSessionId(sessionId)}
                    title="View patient chart"
                  >
                    <FileText className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    Patient Chart
                    <span className="ml-1 rounded-full bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                      {discoveredFactsCount}/{anamnesisFacts.length}
                    </span>
                  </Button>
                </>
              }
            />
          </div>
        </section>
      </main>

      <PatientChartModal
        key={`chart-${sessionId}`}
        open={isChartOpen}
        onClose={() => setChartSessionId(null)}
        profile={profile}
        difficulty={difficulty}
        facts={facts}
        revealedFactIds={revealedFactIds}
      />

      <ConcludeConsultationModal
        key={`conclude-${sessionId}`}
        open={isConcludeOpen}
        onClose={() => {
          if (!isCompletingSession) setConcludeSessionId(null);
        }}
        onSubmit={(wrapUp) => completeSessionWithTimeout(wrapUp)}
        patientName={profile.patientName}
        roleName={profile.roleName}
        facts={facts}
        revealedFactIds={revealedFactIds}
        turnCount={messages.length}
        isSubmitting={isCompletingSession}
      />

      <SharePatientModal
        open={isShareModalOpen}
        onClose={closeShareModal}
        shareResult={shareResult}
        isLoading={isSharing}
        error={shareError}
      />
    </DesktopFrame>
  );
}
