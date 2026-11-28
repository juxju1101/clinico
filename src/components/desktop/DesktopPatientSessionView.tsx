"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, FileText, Lightbulb, X } from "lucide-react";
import { usePatientConsultation } from "@/hooks/usePatientConsultation";
import { AvatarViewport } from "@/modules/avatar";
import {
  Button,
  ChatTranscript,
  DesktopFrame,
  DesktopHeader,
  InteractionDock,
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
    <DesktopFrame label="Patient consultation desktop workspace">
      <DesktopHeader
        brand="AVELIOS"
        subtitle="Consultation"
        backLabel="Specialties"
        backHref="/"
        center={
          <div className="flex max-w-[190px] items-center gap-2 font-mono text-xs tabular-nums text-[#9BA3AE] xl:max-w-none">
            <span className="truncate">{profile.roleName}</span>
            <span className="text-[#646D78]">/</span>
            <span className="shrink-0 text-[#F3F5F7]">Lv.{difficulty}</span>
          </div>
        }
        right={
          <div className="flex items-center gap-2 xl:gap-2.5">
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
                isHintOpen ? "border-[#C2F038]/60 text-[#F3F5F7]" : undefined
              }
              title={
                isHintOpen
                  ? "Hide Socratic coach hint"
                  : "Get Socratic coach hint"
              }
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
            <TimerBadge seconds={elapsedSeconds} showLiveDot className="px-1.5" />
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

      {/* Persistent Asymmetric 2-Column Workspace (40% / 60% split) */}
      <main className="grid w-full flex-1 grid-cols-1 gap-10 px-6 py-6 sm:px-8 lg:h-[calc(100dvh-4rem)] lg:grid-cols-12 lg:gap-12 lg:px-12">
        {/* Left: ViewfinderFrame 3D Avatar Viewport + Concise Chief Presentation */}
        <div className="flex min-h-0 flex-col gap-4 lg:col-span-5">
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
            size="lg"
            className="min-h-0 flex-1"
          />

          <div className="border-b border-white/[0.08] pb-3.5">
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
              Chief Presentation
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#9BA3AE]">
              {profile.summary}
            </p>
          </div>
        </div>

        {/* Right: Calm Unboxed Consultation Transcript Stream + Interaction Dock */}
        <section
          aria-label="Consultation transcript and controls"
          className="flex min-h-0 flex-col lg:col-span-7 lg:border-l lg:border-white/[0.08] lg:pl-10"
        >
          <div className="flex items-baseline justify-between gap-4 border-b border-white/[0.08] pb-4">
            <div className="min-w-0">
              <h2 className="text-lg font-light tracking-[-0.02em] text-[#F3F5F7]">
                Consultation transcript
              </h2>
              <p className="mt-0.5 truncate text-xs text-[#646D78]">
                {profile.patientName} · {profile.roleName}
              </p>
            </div>
            <span className="shrink-0 font-mono text-[11px] tabular-nums text-[#646D78]">
              {anamnesisFacts.length > 0
                ? `${messages.length} ${messages.length === 1 ? "turn" : "turns"} · ${discoveredFactsCount}/${anamnesisFacts.length} findings`
                : `${messages.length} ${messages.length === 1 ? "turn" : "turns"}`}
            </span>
          </div>

          {/* Recovery Banner for missing/invalid caseKey or sessionId */}
          {recoveryNotice && (
            <div
              role="status"
              className="flex items-center justify-between gap-3 border-b border-white/[0.08] border-l-2 border-l-amber-400/75 bg-[#11151A]/75 px-4 py-2.5 text-xs text-[#9BA3AE]"
            >
              <span>{recoveryNotice}</span>
              <button
                type="button"
                onClick={dismissRecoveryNotice}
                aria-label="Dismiss recovery notice"
                className="shrink-0 text-[#646D78] transition-colors hover:text-[#F3F5F7]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Top Hairline Coach Hint Annotation Bar */}
          {(coachHint.hint || coachHint.error) && (
            <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] border-l-2 border-l-[#C2F038] bg-[#11151A]/75 px-4 py-3 text-xs text-[#F3F5F7]">
              <div className="flex items-start gap-2.5">
                <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#C2F038]" />
                <div>
                  {coachHint.targetTopic && (
                    <span className="mr-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[#C2F038]">
                      {coachHint.targetTopic}:
                    </span>
                  )}
                  <span className="leading-relaxed text-[#F3F5F7]">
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
          )}

          <ChatTranscript
            messages={messages}
            interimText={interimVoiceText}
            isThinking={isThinking}
            size="lg"
            className="min-h-0 flex-1 py-2"
          />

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
            className="border-t border-white/[0.08] pt-5"
          />
        </section>
      </main>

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
