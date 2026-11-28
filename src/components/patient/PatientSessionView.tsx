"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, FileText, Lightbulb, X } from "lucide-react";
import { usePatientConsultation } from "@/hooks/usePatientConsultation";
import { AvatarViewport } from "@/modules/avatar";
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
    coachHint,
    difficulty,
    mode,
    messages,
    emotion,
    draftText,
    setDraftText,
    interimVoiceText,
    isListening,
    isThinking,
    isSpeaking,
    audioEnabled,
    voiceError,
    elapsedSeconds,
    isCompleting,
    recoveryNotice,
    dismissRecoveryNotice,
    sendMessage,
    toggleVoiceRecording,
    handleModeChange,
    handleToggleAudio,
    handleCompleteSession,
  } = usePatientConsultation();

  const [chartSessionId, setChartSessionId] = useState<string | null>(null);
  const isChartOpen = chartSessionId === sessionId;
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
    <MobileFrame label="Patient consultation screen">
      <MobileFrameHeader
        backLabel="Specialties"
        backHref="/"
        center={
          <div className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-[#9BA3AE]">
            <span>{profile.roleName}</span>
            <span className="text-[#646D78]">/</span>
            <span className="text-[#F3F5F7]">Lv.{difficulty}</span>
          </div>
        }
        right={
          <div className="flex items-center gap-2">
            <TimerBadge seconds={elapsedSeconds} showLiveDot />
            <Button
              variant="primary"
              size="sm"
              disabled={isCompleting}
              onClick={() => void handleCompleteSession()}
              title="Finish consultation"
              className="h-7 px-2.5 text-[11px]"
            >
              <CheckCircle2 className="h-3 w-3" />
              {isCompleting ? "Saving…" : "Done"}
            </Button>
          </div>
        }
      />

      <div
        className={
          mode === "talk"
            ? "flex flex-1 flex-col gap-3 overflow-hidden px-4 py-3"
            : "flex flex-1 flex-col gap-3 overflow-hidden px-4 pt-3"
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
          difficultyLevel={difficulty}
          discoveredFactsCount={discoveredFactsCount}
          totalFactsCount={anamnesisFacts.length}
          hasNewFinding={hasNewFinding}
          onOpenChart={() => setChartSessionId(sessionId)}
          turnCount={messages.length}
          stageMinHeightClass={
            mode === "write" ? "min-h-[224px]" : undefined
          }
          className={mode === "talk" ? "flex-1" : undefined}
        />

        {/* Slim Hairline Utility Bar (keeps avatar viewport uncluttered on narrow screens) */}
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5">
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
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
                  ? "inline-flex h-7 items-center gap-1 rounded-full border border-[#C2F038]/60 bg-transparent px-2.5 text-[11px] font-medium text-[#F3F5F7] transition-colors hover:border-[#C2F038] hover:text-[#C2F038] disabled:opacity-45"
                  : "inline-flex h-7 items-center gap-1 rounded-full border border-white/[0.14] bg-transparent px-2.5 text-[11px] font-medium text-[#F3F5F7] transition-colors hover:border-[#C2F038] hover:text-[#C2F038] disabled:opacity-45"
              }
            >
              <Lightbulb className="h-3 w-3 text-[#C2F038]" />
              <span>{coachHint.isLoading ? "…" : "Hint"}</span>
            </button>
            <button
              type="button"
              onClick={() => setChartSessionId(sessionId)}
              aria-label="View patient chart"
              className="inline-flex h-7 items-center gap-1.5 rounded-full border border-white/[0.14] bg-transparent px-2.5 text-[11px] font-medium text-[#F3F5F7] transition-colors hover:border-white/[0.3]"
            >
              <FileText className="h-3 w-3 text-[#9BA3AE]" />
              <span>Chart</span>
            </button>
          </div>
        </div>

        {recoveryNotice && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 border-b border-white/[0.08] border-l-2 border-l-amber-400/75 bg-[#11151A]/75 px-3 py-2 text-[11px] text-[#9BA3AE]"
          >
            <span>{recoveryNotice}</span>
            <button
              type="button"
              onClick={dismissRecoveryNotice}
              aria-label="Dismiss recovery notice"
              className="shrink-0 text-[#646D78] hover:text-[#F3F5F7]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {(coachHint.hint || coachHint.error) && (
          <div className="mt-2 flex items-start justify-between gap-2 border-b border-white/[0.08] border-l-2 border-l-[#C2F038] bg-[#11151A]/75 px-3 py-2 text-xs text-[#F3F5F7]">
            <div className="flex items-start gap-2">
              <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#C2F038]" />
              <div>
                {coachHint.targetTopic && (
                  <span className="mr-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#C2F038]">
                    {coachHint.targetTopic}:
                  </span>
                )}
                <span className="leading-snug">
                  {coachHint.hint ?? coachHint.error}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={coachHint.clearHint}
              aria-label="Dismiss coach hint"
              className="shrink-0 text-[#646D78] hover:text-[#F3F5F7]"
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
          />
        )}
      </div>

      <MobileFrameFooter>
        <InteractionDock
          mode={mode}
          onModeChange={handleModeChange}
          draftText={draftText}
          onDraftChange={setDraftText}
          onSendText={() => void sendMessage(draftText, "write")}
          isListening={isListening}
          onToggleListening={toggleVoiceRecording}
          isBusy={isThinking}
          voiceHint={voiceError}
        />
      </MobileFrameFooter>

      <PatientChartModal
        key={sessionId}
        open={isChartOpen}
        onClose={() => setChartSessionId(null)}
        profile={profile}
        difficulty={difficulty}
        facts={facts}
        revealedFactIds={revealedFactIds}
      />
    </MobileFrame>
  );
}
