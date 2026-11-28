"use client";

import { useState } from "react";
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
    sendMessage,
    toggleVoiceRecording,
    handleModeChange,
    handleToggleAudio,
    handleCompleteSession,
  } = usePatientConsultation();

  const [chartSessionId, setChartSessionId] = useState<string | null>(null);
  const isChartOpen = chartSessionId === sessionId;

  return (
    <MobileFrame label="Patient consultation screen">
      <MobileFrameHeader
        backLabel="Roles"
        backHref="/"
        center={
          <div className="flex items-center gap-1.5 font-mono text-[11px] text-secondary">
            <span>{profile.roleName}</span>
            <span className="text-muted">·</span>
            <span className="text-primary">Lv.{difficulty}</span>
          </div>
        }
        right={
          <div className="flex items-center gap-1.5">
            <TimerBadge seconds={elapsedSeconds} showLiveDot />
            <Button
              variant="outline"
              size="sm"
              disabled={isCompleting}
              onClick={() => void handleCompleteSession()}
              title="Finish consultation"
              className="h-6 rounded-full px-2 text-[10px]"
            >
              <CheckCircle2 className="h-3 w-3 text-primary" />
              {isCompleting ? "Saving…" : "Done"}
            </Button>
          </div>
        }
      />

      <div
        className={
          mode === "talk"
            ? "flex flex-1 flex-col justify-center overflow-hidden px-4 py-4"
            : "flex flex-1 flex-col gap-3 overflow-hidden px-4 pt-3.5"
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
          topActions={
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void coachHint.requestHint()}
                disabled={coachHint.isLoading}
                aria-label="Get Socratic coach hint"
                className="inline-flex h-7 items-center gap-1 rounded-full border border-border bg-background/80 px-2.5 text-[11px] font-medium text-foreground transition-colors hover:border-primary hover:text-primary disabled:opacity-50"
              >
                <Lightbulb className="h-3 w-3 text-primary" />
                <span>{coachHint.isLoading ? "…" : "Hint"}</span>
              </button>
              <button
                type="button"
                onClick={() => setChartSessionId(sessionId)}
                aria-label="View patient chart"
                className="inline-flex h-7 items-center gap-1.5 rounded-full border border-border bg-background/80 px-2.5 text-[11px] font-medium text-foreground transition-colors hover:border-primary hover:text-primary"
              >
                <FileText className="h-3 w-3 text-secondary" />
                <span>Chart</span>
              </button>
            </div>
          }
          className={mode === "talk" ? "flex-1 justify-center py-6" : undefined}
        />

        {(coachHint.hint || coachHint.error) && (
          <div className="mt-2.5 flex items-start justify-between gap-2 rounded-xl border border-primary/30 bg-surface px-3 py-2 text-xs text-foreground shadow-subtle">
            <div className="flex items-start gap-2">
              <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
              <div>
                {coachHint.targetTopic && (
                  <span className="mr-1.5 font-mono text-[10px] uppercase tracking-wider text-secondary">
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
              className="shrink-0 text-muted hover:text-foreground"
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
