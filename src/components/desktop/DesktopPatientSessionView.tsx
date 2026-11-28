"use client";

import { useState } from "react";
import { CheckCircle2, FileText } from "lucide-react";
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
    profile,
    facts,
    revealedFactIds,
    avatarMode,
    avatarUrl,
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
    sendMessage,
    toggleVoiceRecording,
    handleModeChange,
    handleToggleAudio,
    handleCompleteSession,
  } = usePatientConsultation();

  const [isChartOpen, setIsChartOpen] = useState(false);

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
              onClick={() => setIsChartOpen(true)}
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
              onClick={handleCompleteSession}
              title="Finish consultation"
              className="h-7 rounded-full px-3 text-xs"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
              Done
            </Button>
          </div>
        }
      />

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
        open={isChartOpen}
        onClose={() => setIsChartOpen(false)}
        profile={profile}
        difficulty={difficulty}
        facts={facts}
        revealedFactIds={revealedFactIds}
      />
    </DesktopFrame>
  );
}
