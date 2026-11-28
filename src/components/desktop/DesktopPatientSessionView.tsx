"use client";

import { useState } from "react";
import { CheckCircle2, FileText, Lightbulb, X } from "lucide-react";
import { usePatientConsultation } from "@/hooks/usePatientConsultation";
import { AvatarViewport } from "@/modules/avatar";
import {
  Button,
  ChatTranscript,
  DesktopFrame,
  DesktopHeader,
  InteractionDock,
  Panel,
  PatientChartModal,
  TimerBadge,
} from "@/components/ui";

export function DesktopPatientSessionView() {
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
    <DesktopFrame label="Patient consultation desktop workspace">
      <DesktopHeader
        brand="Avelios"
        subtitle="Consultation"
        backLabel="Roles"
        backHref="/"
        center={
          <div className="flex items-center gap-2 rounded-full border border-border bg-surface px-3.5 py-1 font-mono text-xs text-secondary shadow-subtle">
            <span>{profile.roleName}</span>
            <span className="text-muted">·</span>
            <span className="text-primary">Lv.{difficulty}</span>
          </div>
        }
        right={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={coachHint.isLoading}
              onClick={() => void coachHint.requestHint()}
              title="Get Socratic coach hint"
              className="h-7 rounded-full px-3 text-xs"
            >
              <Lightbulb className="h-3.5 w-3.5 text-primary" />
              {coachHint.isLoading ? "Thinking…" : "Coach Hint"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setChartSessionId(sessionId)}
              title="View patient chart"
              className="h-7 rounded-full px-3 text-xs"
            >
              <FileText className="h-3.5 w-3.5 text-secondary" />
              Patient Chart
            </Button>
            <TimerBadge seconds={elapsedSeconds} showLiveDot />
            <Button
              variant="outline"
              size="sm"
              disabled={isCompleting}
              onClick={() => void handleCompleteSession()}
              title="Finish consultation"
              className="h-7 rounded-full px-3 text-xs"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
              {isCompleting ? "Saving…" : "Done"}
            </Button>
          </div>
        }
      />

      {(coachHint.hint || coachHint.error) && (
        <div className="px-6 pt-4 sm:px-8 lg:px-12">
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-surface px-4 py-2.5 text-sm text-foreground shadow-subtle">
            <div className="flex items-center gap-2.5">
              <Lightbulb className="h-4 w-4 shrink-0 text-primary" />
              <div>
                {coachHint.targetTopic && (
                  <span className="mr-2 font-mono text-xs uppercase tracking-wider text-secondary">
                    {coachHint.targetTopic}:
                  </span>
                )}
                <span>{coachHint.hint ?? coachHint.error}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={coachHint.clearHint}
              aria-label="Dismiss coach hint"
              className="shrink-0 text-muted hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {mode === "talk" ? (
        /* Talk Mode: Pure spoken dialogue with the patient avatar (no chat visible) */
        <main className="flex w-full flex-1 flex-col gap-5 px-6 py-6 sm:px-8 lg:px-12">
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
            size="lg"
            className="w-full flex-1 justify-center px-6 py-8"
          />

          <Panel className="w-full px-6 py-6">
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
              size="lg"
            />
          </Panel>
        </main>
      ) : (
        /* Write Mode: Avatar + case overview on left, chat transcript & input on right */
        <main className="grid w-full flex-1 grid-cols-1 gap-6 px-6 py-6 sm:px-8 lg:grid-cols-12 lg:gap-8 lg:px-12">
          <div className="flex flex-col gap-5 lg:col-span-6 xl:col-span-5">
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
              size="lg"
              className="flex-1 justify-center px-6 py-8"
            />

            <Panel className="space-y-2 p-5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs uppercase tracking-wider text-secondary">
                  Patient Brief
                </span>
                <span className="font-mono text-xs text-muted">
                  {profile.roleName} · Lv.{difficulty}
                </span>
              </div>
              <p className="text-sm leading-relaxed text-muted">
                {profile.summary}
              </p>
            </Panel>
          </div>

          <div className="flex min-h-0 flex-col lg:col-span-6 xl:col-span-7">
            <Panel className="flex h-[calc(100dvh-7.5rem)] min-h-[520px] flex-col overflow-hidden p-6">
              <div className="flex items-center justify-between border-b border-border pb-3.5">
                <div>
                  <h2 className="text-lg font-semibold text-foreground">
                    Consultation Chat
                  </h2>
                  <p className="text-sm text-muted">
                    Speaking with {profile.patientName}
                  </p>
                </div>
                <span className="font-mono text-xs text-muted">
                  {messages.length} messages
                </span>
              </div>

              <ChatTranscript
                messages={messages}
                interimText={interimVoiceText}
                isThinking={isThinking}
                size="lg"
                className="my-4"
              />

              <div className="border-t border-border pt-4">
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
                  size="lg"
                />
              </div>
            </Panel>
          </div>
        </main>
      )}

      <PatientChartModal
        key={sessionId}
        open={isChartOpen}
        onClose={() => setChartSessionId(null)}
        profile={profile}
        difficulty={difficulty}
        facts={facts}
        revealedFactIds={revealedFactIds}
      />
    </DesktopFrame>
  );
}
