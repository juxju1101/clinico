"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  FileText,
  Lightbulb,
  MoreHorizontal,
  RotateCcw,
  Share2,
  Trash2,
  X,
} from "lucide-react";
import { usePatientConsultation } from "@/hooks/usePatientConsultation";
import { useSharePatient } from "@/hooks/useSharePatient";
import {
  getChatSessionById,
  upsertChatSession,
  type StoredChatSession,
} from "@/lib/chat-sessions";
import { resolveSessionMetrics } from "@/lib/profile-stats";
import { buildLoadedCaseBlueprintFromProfile } from "@/lib/shared-patients";
import type { DoctorWrapUp } from "@/lib/session-evaluation";
import {
  ClinicalAvatarStage,
  type AvatarCameraView,
  type ClinicalAvatarStageProps,
  type UseCoachHintReturn,
} from "@/modules/session";
import { ConcludeConsultationModal } from "@/components/patient/ConcludeConsultationModal";
import { SharePatientModal } from "@/components/share/SharePatientModal";
import {
  ChatTranscript,
  InteractionDock,
  LidarDotMatrix,
  MobileFrame,
  MobileFrameFooter,
  MobileFrameHeader,
  PatientChartModal,
  TimerBadge,
  ViewfinderFrame,
  type InteractionMode,
} from "@/components/ui";
import { cn } from "@/lib/utils";
import type { FactItem } from "@/types/patient";

type ConsultationData = ReturnType<typeof usePatientConsultation>;

const ROOM_SCALE: Record<AvatarCameraView, number> = {
  full: 1,
  mid: 1.12,
  upper: 1.24,
  head: 1.45,
};

export function parsePatientMeta(patientMeta?: string): {
  baseDemographics: string;
  proxySpeaker: string | null;
} {
  if (!patientMeta) {
    return { baseDemographics: "—", proxySpeaker: null };
  }
  const marker = " · via ";
  const idx = patientMeta.indexOf(marker);
  if (idx === -1) {
    return { baseDemographics: patientMeta, proxySpeaker: null };
  }
  return {
    baseDemographics: patientMeta.slice(0, idx).trim() || "—",
    proxySpeaker: `via ${patientMeta.slice(idx + marker.length).trim()}`,
  };
}

export interface MobileSessionActionsMenuProps {
  isCompleting: boolean;
  isResetting: boolean;
  isSharing?: boolean;
  onConclude: () => void;
  onRestart: () => void;
  onShare?: () => void;
  onDelete: () => void;
  defaultOpen?: boolean;
}

export function MobileSessionActionsMenu({
  isCompleting,
  isResetting,
  isSharing = false,
  onConclude,
  onRestart,
  onShare,
  onDelete,
  defaultOpen = false,
}: MobileSessionActionsMenuProps) {
  const [open, setOpen] = useState(defaultOpen);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Session actions"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Session actions"
        className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-input)] bg-transparent text-[var(--text-secondary)] transition-colors hover:border-[var(--border-bracket)] hover:text-[var(--text-primary)]"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Session actions menu"
          className="absolute right-0 top-full z-50 mt-1.5 w-48 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] p-1 shadow-lg"
        >
          <button
            type="button"
            role="menuitem"
            disabled={isCompleting}
            onClick={() => {
              setOpen(false);
              onConclude();
            }}
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-canvas)] disabled:opacity-45"
          >
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
            <span>{isCompleting ? "Saving…" : "Conclude & Grade"}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            disabled={isResetting || isCompleting}
            onClick={() => {
              setOpen(false);
              onRestart();
            }}
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-canvas)] disabled:opacity-45"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
            <span>{isResetting ? "Restarting…" : "Restart Session"}</span>
          </button>

          {onShare && (
            <button
              type="button"
              role="menuitem"
              disabled={isSharing || isCompleting}
              onClick={() => {
                setOpen(false);
                onShare();
              }}
              className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-canvas)] disabled:opacity-45"
            >
              <Share2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
              <span>{isSharing ? "Sharing…" : "Share Patient"}</span>
            </button>
          )}

          <div
            role="separator"
            className="my-1 border-t border-[var(--border-hairline)]"
          />

          <button
            type="button"
            role="menuitem"
            disabled={isCompleting}
            onClick={() => {
              setOpen(false);
              onDelete();
            }}
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs font-medium text-rose-700 transition-colors hover:bg-rose-500/10 disabled:opacity-45 dark:text-rose-400"
          >
            <Trash2 className="h-3.5 w-3.5 shrink-0" />
            <span>Delete Session</span>
          </button>
        </div>
      )}
    </div>
  );
}

export interface PatientSessionContentProps {
  sessionId: string;
  profile: ConsultationData["profile"];
  speakerLabel?: string | null;
  facts: FactItem[];
  revealedFactIds: string[];
  avatarMode: "avatar" | "audio_only";
  avatarUrl?: string;
  avatarStageProps: ClinicalAvatarStageProps;
  cameraView: AvatarCameraView;
  setCameraView: (view: AvatarCameraView) => void;
  coachHint: UseCoachHintReturn;
  difficulty: number;
  mode: InteractionMode;
  messages: ConsultationData["messages"];
  draftText: string;
  chatError?: string | null;
  setDraftText: (text: string) => void;
  interimVoiceText: string;
  isListening: boolean;
  isMicMuted: boolean;
  isVoiceConnecting: boolean;
  isThinking: boolean;
  isSpeaking: boolean;
  audioEnabled: boolean;
  voiceError: string | null;
  elapsedSeconds: number;
  isCompleting: boolean;
  isResetting: boolean;
  recoveryNotice: string | null;
  dismissRecoveryNotice: () => void;
  sendMessage: ConsultationData["sendMessage"];
  toggleVoiceRecording: () => void;
  handleModeChange: (nextMode: InteractionMode) => void;
  handleToggleAudio: () => void;
  handleCompleteSession: (wrapUp?: DoctorWrapUp) => Promise<void>;
  handleResetSession: () => Promise<void>;
  handleDeleteSession: () => void;
  isChartOpen: boolean;
  onOpenChart: () => void;
  onCloseChart: () => void;
  isConcludeOpen: boolean;
  onOpenConclude: () => void;
  onCloseConclude: () => void;
  onShare?: () => void;
  isSharing?: boolean;
  menuDefaultOpen?: boolean;
}

export function PatientSessionContent({
  sessionId,
  profile,
  speakerLabel,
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
  isChartOpen,
  onOpenChart,
  onCloseChart,
  isConcludeOpen,
  onOpenConclude,
  onCloseConclude,
  onShare,
  isSharing = false,
  menuDefaultOpen = false,
}: PatientSessionContentProps) {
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

  const { baseDemographics, proxySpeaker } = useMemo(
    () => parsePatientMeta(profile.patientMeta),
    [profile.patientMeta]
  );
  const resolvedSpeakerLabel = speakerLabel ?? proxySpeaker;

  return (
    <MobileFrame
      label="Patient consultation screen"
      className="h-dvh max-h-dvh min-h-0 overflow-hidden sm:h-[780px] sm:max-h-[780px]"
    >
      <MobileFrameHeader
        className="relative z-40"
        backLabel="Configure"
        backHref="/configure"
        center={
          <div className="min-w-0 flex-1 text-center">
            <TimerBadge
              seconds={elapsedSeconds}
              showLiveDot
              className="justify-center"
            />
          </div>
        }
        right={
          <MobileSessionActionsMenu
            isCompleting={isCompleting}
            isResetting={isResetting}
            isSharing={isSharing}
            onConclude={onOpenConclude}
            onRestart={() => void handleResetSession()}
            onShare={onShare}
            onDelete={handleDeleteSession}
            defaultOpen={menuDefaultOpen}
          />
        }
      />

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-4 pt-3">
        {/* Fixed-height mobile avatar viewport without noisy status badges */}
        <ViewfinderFrame className="h-[245px] shrink-0 overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
          <section
            aria-label="Patient avatar"
            data-renderer="3d"
            data-preset="default"
            className="relative flex h-full w-full flex-col overflow-hidden bg-[var(--bg-canvas)]"
          >
            {avatarMode === "avatar" ? (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 origin-[50%_20%] bg-[url('/assets/consultation-room.jpg')] bg-cover bg-bottom motion-safe:transition-transform motion-safe:duration-300"
                style={{ transform: `scale(${ROOM_SCALE[cameraView]})` }}
              />
            ) : (
              <LidarDotMatrix variant="radial" className="z-0" />
            )}

            <div className="absolute inset-0 z-[1]">
              <ClinicalAvatarStage
                audioBandsRef={avatarStageProps.audioBandsRef}
                latestPatientText={avatarStageProps.latestPatientText}
                isSpeaking={isSpeaking}
                emotion={avatarStageProps.emotion}
                difficultyLevel={difficulty}
                difficultyIntensity={avatarStageProps.difficultyIntensity}
                personaPresentation={avatarStageProps.personaPresentation}
                avatarUrl={avatarUrl}
                avatarMode={avatarMode}
                cameraView={cameraView}
                onCameraViewChange={setCameraView}
                onControllerReady={avatarStageProps.onControllerReady}
                className="h-full w-full"
              />
            </div>
          </section>
        </ViewfinderFrame>

        {/* Compact Patient Summary & Quick-Action Bar */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
            <div className="min-w-0 truncate text-xs text-[var(--text-secondary)]">
              <span className="font-medium text-[var(--text-primary)]">
                {profile.patientName}
              </span>
              <span aria-hidden="true" className="mx-1 text-[var(--text-muted)]">
                ·
              </span>
              <span>{baseDemographics}</span>
              <span aria-hidden="true" className="mx-1 text-[var(--text-muted)]">
                ·
              </span>
              <span className="font-mono tabular-nums text-[var(--text-primary)]">
                Lv.{difficulty}
              </span>
            </div>
            {resolvedSpeakerLabel && (
              <span className="inline-flex max-w-[140px] shrink-0 items-center truncate rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-1.5 py-0.5 font-mono text-[10px] leading-none text-[var(--text-muted)]">
                {resolvedSpeakerLabel}
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (isHintOpen) {
                  coachHint.clearHint();
                } else {
                  void coachHint.requestHint();
                }
              }}
              disabled={coachHint.isLoading}
              aria-pressed={isHintOpen}
              aria-label={
                isHintOpen
                  ? "Hide Socratic coach hint"
                  : "Get Socratic coach hint"
              }
              className={cn(
                "inline-flex h-7 items-center gap-1 rounded-full border bg-transparent px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] disabled:opacity-45",
                isHintOpen
                  ? "border-[var(--accent-primary)]/60"
                  : "border-[var(--border-input)]"
              )}
            >
              <Lightbulb className="h-3 w-3 text-[var(--accent-primary)]" />
              <span>{coachHint.isLoading ? "…" : "Hint"}</span>
            </button>
            <button
              type="button"
              onClick={onOpenChart}
              aria-label="View patient chart"
              className="inline-flex h-7 items-center gap-1.5 rounded-full border border-[var(--border-input)] bg-transparent px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-bracket)]"
            >
              {hasNewFinding && (
                <span className="h-[5px] w-[5px] rounded-full bg-[var(--accent-primary)]" />
              )}
              <FileText className="h-3 w-3 text-[var(--text-secondary)]" />
              <span>Chart</span>
              {anamnesisFacts.length > 0 && (
                <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                  {discoveredFactsCount}/{anamnesisFacts.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {recoveryNotice && (
          <div
            role="status"
            className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-hairline)] border-l-2 border-l-amber-500/75 bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs leading-relaxed text-[var(--text-secondary)]"
          >
            <span>{recoveryNotice}</span>
            <button
              type="button"
              onClick={dismissRecoveryNotice}
              aria-label="Dismiss recovery notice"
              className="shrink-0 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {(coachHint.hint || coachHint.error) && (
          <div className="mt-2 flex shrink-0 items-start justify-between gap-2 border-b border-[var(--border-hairline)] border-l-2 border-l-[var(--accent-primary)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]">
            <div className="flex items-start gap-2">
              <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
              <div>
                {coachHint.targetTopic && (
                  <span className="mr-1.5 font-mono text-xs uppercase tracking-[0.1em] text-[var(--accent-primary)]">
                    {coachHint.targetTopic}:
                  </span>
                )}
                <span className="leading-relaxed">
                  {coachHint.hint ?? coachHint.error}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={coachHint.clearHint}
              aria-label="Dismiss coach hint"
              className="shrink-0 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <ChatTranscript
          messages={messages}
          interimText={interimVoiceText}
          isThinking={isThinking}
          className="min-h-0 flex-1 overflow-y-auto"
        />
      </div>

      <MobileFrameFooter className="relative shrink-0">
        {mode === "write" && chatError && (
          <p role="alert" className="px-1 pb-2 text-xs text-[var(--text-primary)]">
            {chatError}
          </p>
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
        />
      </MobileFrameFooter>

      <PatientChartModal
        key={`chart-${sessionId}`}
        open={isChartOpen}
        onClose={onCloseChart}
        profile={profile}
        difficulty={difficulty}
        facts={facts}
        revealedFactIds={revealedFactIds}
      />

      <ConcludeConsultationModal
        key={`conclude-${sessionId}`}
        open={isConcludeOpen}
        onClose={() => {
          if (!isCompleting) onCloseConclude();
        }}
        onSubmit={async (wrapUp) => {
          try {
            await handleCompleteSession(wrapUp);
          } finally {
            onCloseConclude();
          }
        }}
        patientName={profile.patientName}
        roleName={profile.roleName}
        facts={facts}
        revealedFactIds={revealedFactIds}
        turnCount={messages.length}
        isSubmitting={isCompleting}
      />
    </MobileFrame>
  );
}

const COMPLETE_TIMEOUT_MS = 8000;

export function PatientSessionView() {
  const router = useRouter();
  const consultation = usePatientConsultation();
  const [chartSessionId, setChartSessionId] = useState<string | null>(null);
  const [concludeSessionId, setConcludeSessionId] = useState<string | null>(
    null
  );
  const [isCompletingSession, setIsCompletingSession] = useState(false);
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
      consultation.activeCase ??
      buildLoadedCaseBlueprintFromProfile(
        consultation.profile,
        consultation.difficulty,
        consultation.facts
      );
    void sharePatient({
      loadedCase: blueprint,
      roleId: consultation.profile.roleId,
      caseKey: consultation.activeCase?.key,
      caseId: consultation.activeCase?.caseId,
      personalityId: consultation.activeCase?.personalityId,
    });
  }

  function persistFallbackSessionAndNavigate(wrapUp?: DoctorWrapUp) {
    const {
      sessionId,
      profile,
      activeCase,
      facts,
      revealedFactIds,
      difficulty,
      elapsedSeconds,
      emotion,
      messages,
    } = consultation;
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
      if (consultation.isCompleting) {
        persistFallbackSessionAndNavigate(wrapUp);
        return;
      }
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(new Error("Session completion timed out"));
        }, COMPLETE_TIMEOUT_MS);
      });
      await Promise.race([
        consultation.handleCompleteSession(wrapUp),
        timeoutPromise,
      ]);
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

  return (
    <>
      <PatientSessionContent
        sessionId={consultation.sessionId}
        profile={consultation.profile}
        speakerLabel={consultation.speakerLabel}
        facts={consultation.facts}
        revealedFactIds={consultation.revealedFactIds}
        avatarMode={consultation.avatarMode}
        avatarUrl={consultation.avatarUrl}
        avatarStageProps={consultation.avatarStageProps}
        cameraView={consultation.cameraView}
        setCameraView={consultation.setCameraView}
        coachHint={consultation.coachHint}
        difficulty={consultation.difficulty}
        mode={consultation.mode}
        messages={consultation.messages}
        draftText={consultation.draftText}
        chatError={consultation.chatError}
        setDraftText={consultation.setDraftText}
        interimVoiceText={consultation.interimVoiceText}
        isListening={consultation.isListening}
        isMicMuted={consultation.isMicMuted}
        isVoiceConnecting={consultation.isVoiceConnecting}
        isThinking={consultation.isThinking}
        isSpeaking={consultation.isSpeaking}
        audioEnabled={consultation.audioEnabled}
        voiceError={consultation.voiceError}
        elapsedSeconds={consultation.elapsedSeconds}
        isCompleting={isCompletingSession}
        isResetting={consultation.isResetting}
        recoveryNotice={consultation.recoveryNotice}
        dismissRecoveryNotice={consultation.dismissRecoveryNotice}
        sendMessage={consultation.sendMessage}
        toggleVoiceRecording={consultation.toggleVoiceRecording}
        handleModeChange={consultation.handleModeChange}
        handleToggleAudio={consultation.handleToggleAudio}
        handleCompleteSession={completeSessionWithTimeout}
        handleResetSession={consultation.handleResetSession}
        handleDeleteSession={consultation.handleDeleteSession}
        isChartOpen={chartSessionId === consultation.sessionId}
        onOpenChart={() => setChartSessionId(consultation.sessionId)}
        onCloseChart={() => setChartSessionId(null)}
        isConcludeOpen={concludeSessionId === consultation.sessionId}
        onOpenConclude={() => setConcludeSessionId(consultation.sessionId)}
        onCloseConclude={() => setConcludeSessionId(null)}
        onShare={handleShareCurrentPatient}
        isSharing={isSharing}
      />

      <SharePatientModal
        open={isShareModalOpen}
        onClose={closeShareModal}
        shareResult={shareResult}
        isLoading={isSharing}
        error={shareError}
      />
    </>
  );
}
