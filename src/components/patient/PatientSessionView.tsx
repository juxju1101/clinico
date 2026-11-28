"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  FileText,
  Lightbulb,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { usePatientConsultation } from "@/hooks/usePatientConsultation";
import { AvatarViewport } from "@/modules/avatar";
import { ConcludeConsultationModal } from "@/components/patient/ConcludeConsultationModal";
import {
  Button,
  ChatTranscript,
  InteractionDock,
  MobileFrame,
  MobileFrameFooter,
  MobileFrameHeader,
  PatientChartModal,
  TimerBadge,
} from "@/components/ui";

export function PatientSessionView() {
  const {
    sessionId,
    profile,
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

  const [chartSessionId, setChartSessionId] = useState<string | null>(null);
  const [concludeSessionId, setConcludeSessionId] = useState<string | null>(
    null
  );
  const [confirmAction, setConfirmAction] = useState<
    "restart" | "delete" | null
  >(null);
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
    <MobileFrame
      label="Patient consultation screen"
      className="h-dvh max-h-dvh min-h-0 overflow-hidden sm:h-[780px] sm:max-h-[780px]"
    >
      <MobileFrameHeader
        backLabel="Configure"
        backHref="/configure"
        center={
          <div className="flex min-w-0 flex-1 items-center justify-center gap-1.5 truncate font-mono text-xs tabular-nums text-[var(--text-secondary)]">
            <span className="truncate">{profile.roleName}</span>
            <span className="shrink-0 text-[var(--text-muted)]">/</span>
            <span className="shrink-0 text-[var(--text-primary)]">Lv.{difficulty}</span>
          </div>
        }
        right={
          <div className="flex shrink-0 items-center gap-1.5">
            <TimerBadge seconds={elapsedSeconds} showLiveDot />
            {confirmAction === "restart" ? (
              <div className="inline-flex h-7 items-center gap-1 rounded-full border border-[var(--accent-primary)]/60 bg-[var(--bg-surface-elevated)] px-2">
                <button
                  type="button"
                  disabled={isResetting || isCompleting}
                  onClick={() => {
                    setConfirmAction(null);
                    void handleResetSession();
                  }}
                  className="font-mono text-[11px] font-medium text-[var(--accent-primary)]"
                >
                  Restart?
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  aria-label="Cancel restart"
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ) : confirmAction === "delete" ? (
              <div className="inline-flex h-7 items-center gap-1 rounded-full border border-rose-500/60 bg-[var(--bg-surface-elevated)] px-2">
                <button
                  type="button"
                  disabled={isCompleting}
                  onClick={() => {
                    setConfirmAction(null);
                    handleDeleteSession();
                  }}
                  className="font-mono text-[11px] font-medium text-rose-400"
                >
                  Delete?
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  aria-label="Cancel delete"
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  disabled={isResetting || isCompleting}
                  onClick={() => setConfirmAction("restart")}
                  title="Restart consultation"
                  aria-label="Restart consultation"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-input)] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] disabled:opacity-45"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  disabled={isCompleting}
                  onClick={() => setConfirmAction("delete")}
                  title="Delete consultation"
                  aria-label="Delete consultation"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-input)] text-[var(--text-secondary)] transition-colors hover:border-rose-500/60 hover:text-rose-400 disabled:opacity-45"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </>
            )}
            <Button
              variant="primary"
              size="sm"
              disabled={isCompleting}
              onClick={() => setConcludeSessionId(sessionId)}
              title="End consultation"
              className="h-7 px-2.5 text-xs"
            >
              <CheckCircle2 className="h-3 w-3" />
              {isCompleting ? "Saving…" : "End"}
            </Button>
          </div>
        }
      />

      <div
        className={
          mode === "talk"
            ? "flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-4 py-3"
            : "flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-4 pt-3"
        }
      >
        <AvatarViewport
          patientName={profile.patientName}
          patientMeta={profile.patientMeta}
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
          stageMinHeightClass={
            mode === "write" ? "min-h-[210px]" : undefined
          }
          className={mode === "talk" ? "min-h-0 flex-1" : "shrink-0"}
        />

        {/* Slim Hairline Utility Bar */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2.5">
          <span className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
            {anamnesisFacts.length > 0
              ? `${discoveredFactsCount}/${anamnesisFacts.length} findings`
              : `${messages.length} ${messages.length === 1 ? "turn" : "turns"}`}
          </span>
          <div className="flex items-center gap-1.5">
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
              className={
                isHintOpen
                  ? "inline-flex h-7 items-center gap-1 rounded-full border border-[var(--accent-primary)]/60 bg-transparent px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] disabled:opacity-45"
                  : "inline-flex h-7 items-center gap-1 rounded-full border border-[var(--border-input)] bg-transparent px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] disabled:opacity-45"
              }
            >
              <Lightbulb className="h-3 w-3 text-[var(--accent-primary)]" />
              <span>{coachHint.isLoading ? "…" : "Hint"}</span>
            </button>
            <button
              type="button"
              onClick={() => setChartSessionId(sessionId)}
              aria-label="View patient chart"
              className="inline-flex h-7 items-center gap-1.5 rounded-full border border-[var(--border-input)] bg-transparent px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-bracket)]"
            >
              <FileText className="h-3 w-3 text-[var(--text-secondary)]" />
              <span>Chart</span>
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

        {mode === "write" && (
          <ChatTranscript
            messages={messages}
            interimText={interimVoiceText}
            isThinking={isThinking}
            className="min-h-0 flex-1 overflow-y-auto"
          />
        )}
      </div>

      <MobileFrameFooter className="relative shrink-0">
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
        onClose={() => setChartSessionId(null)}
        profile={profile}
        difficulty={difficulty}
        facts={facts}
        revealedFactIds={revealedFactIds}
      />

      <ConcludeConsultationModal
        key={`conclude-${sessionId}`}
        open={isConcludeOpen}
        onClose={() => setConcludeSessionId(null)}
        onSubmit={async (wrapUp) => {
          setConcludeSessionId(null);
          await handleCompleteSession(wrapUp);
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
