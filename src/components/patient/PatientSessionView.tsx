"use client";

import { useState } from "react";
import { CheckCircle2, FileText, NotebookPen } from "lucide-react";
import { usePatientConsultation } from "@/hooks/usePatientConsultation";
import { AvatarViewport } from "@/modules/avatar";
import {
  Button,
  ChatTranscript,
  ConsultationNotesModal,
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
    difficulty,
    mode,
    messages,
    emotion,
    draftText,
    setDraftText,
    notes,
    setNotes,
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

  const [chartSessionId, setChartSessionId] = useState<string | null>(null);
  const [notesSessionId, setNotesSessionId] = useState<string | null>(null);
  const isChartOpen = chartSessionId === sessionId;
  const isNotesOpen = notesSessionId === sessionId;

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
              onClick={handleCompleteSession}
              title="Finish consultation"
              className="h-6 rounded-full px-2 text-[10px]"
            >
              <CheckCircle2 className="h-3 w-3 text-primary" />
              Done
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
          topActions={
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setNotesSessionId(sessionId)}
                aria-label="Open personal notes"
                className="inline-flex h-7 items-center gap-1 rounded-full border border-border bg-background/80 px-2.5 text-[11px] font-medium text-foreground transition-colors hover:border-primary hover:text-primary"
              >
                <NotebookPen className="h-3 w-3 text-primary" />
                <span>Notes</span>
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
        open={isChartOpen}
        onClose={() => setChartSessionId(null)}
        profile={profile}
        difficulty={difficulty}
      />

      <ConsultationNotesModal
        key={`notes-${sessionId}`}
        open={isNotesOpen}
        onClose={() => setNotesSessionId(null)}
        notes={notes}
        onChange={setNotes}
        patientName={profile.patientName}
      />
    </MobileFrame>
  );
}
