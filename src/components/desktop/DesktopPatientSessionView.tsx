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
        brand="AVELIOS"
        subtitle="Consultation"
        backLabel="Roles"
        backHref="/"
        center={
          <div className="flex items-center gap-2 font-mono text-xs tabular-nums text-[#9BA3AE]">
            <span>{profile.roleName}</span>
            <span className="text-[#646D78]">/</span>
            <span className="text-[#F3F5F7]">Lv.{difficulty}</span>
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
            >
              <Lightbulb className="h-3.5 w-3.5 text-[#C2F038]" />
              {coachHint.isLoading ? "Thinking…" : "Coach Hint"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setChartSessionId(sessionId)}
              title="View patient chart"
            >
              <FileText className="h-3.5 w-3.5 text-[#9BA3AE]" />
              Patient Chart
            </Button>
            <TimerBadge seconds={elapsedSeconds} showLiveDot />
            <Button
              variant="primary"
              size="sm"
              disabled={isCompleting}
              onClick={() => void handleCompleteSession()}
              title="Finish consultation"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {isCompleting ? "Saving…" : "Done"}
            </Button>
          </div>
        }
      />

      {/* Laser-Lime Hairline Coach Hint Annotation Bar */}
      {(coachHint.hint || coachHint.error) && (
        <div className="px-6 pt-4 sm:px-8 lg:px-12">
          <div className="flex items-center justify-between gap-3 border border-white/[0.08] border-l-2 border-l-[#C2F038] bg-[#11151A] px-4 py-2.5 text-xs text-[#F3F5F7]">
            <div className="flex items-center gap-2.5">
              <Lightbulb className="h-3.5 w-3.5 shrink-0 text-[#C2F038]" />
              <div>
                {coachHint.targetTopic && (
                  <span className="mr-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[#C2F038]">
                    {coachHint.targetTopic}:
                  </span>
                )}
                <span className="text-[#F3F5F7]">
                  {coachHint.hint ?? coachHint.error}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={coachHint.clearHint}
              aria-label="Dismiss coach hint"
              className="shrink-0 text-[#646D78] transition-colors hover:text-[#F3F5F7]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {mode === "talk" ? (
        /* Talk Mode: Pure spoken dialogue with the patient avatar */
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
            className="w-full flex-1"
          />

          <Panel variant="elevated" className="w-full px-6 py-5">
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
        /* Write Mode: Avatar + flat hairline Patient Brief on left, Consultation Chat on right */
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
              className="flex-1"
            />

            {/* Flat hairline Patient Brief spec row */}
            <div className="space-y-2 border-y border-white/[0.08] py-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
                  Patient Brief
                </span>
                <span className="font-mono text-[11px] tabular-nums text-[#9BA3AE]">
                  {profile.roleName} · Lv.{difficulty}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[#9BA3AE]">
                {profile.summary}
              </p>
            </div>
          </div>

          <div className="flex min-h-0 flex-col lg:col-span-6 xl:col-span-7">
            <Panel
              variant="elevated"
              className="flex h-[calc(100dvh-7.5rem)] min-h-[520px] flex-col overflow-hidden p-6"
            >
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3.5">
                <div>
                  <h2 className="text-base font-medium text-[#F3F5F7]">
                    Consultation Chat
                  </h2>
                  <p className="text-xs text-[#646D78]">
                    Speaking with {profile.patientName}
                  </p>
                </div>
                <span className="font-mono text-xs tabular-nums text-[#646D78]">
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

              <div className="border-t border-white/[0.08] pt-4">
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
