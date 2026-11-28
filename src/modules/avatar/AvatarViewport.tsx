"use client";

import { useRef } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/utils";
import { ClinicalAvatarStage } from "@/modules/session";
import { ViewfinderFrame } from "@/components/ui/ViewfinderFrame";
import type { VoiceEmotion } from "@/modules/voice";
import type { EmotionState } from "@/types/patient";
import { ZERO_LIP_SYNC_BANDS, type LipSyncBands } from "./types";
import type { AvatarViewportProps } from "./viewport-types";

const EMOTION_LABELS: Record<EmotionState, string> = {
  neutral: "Calm",
  anxious: "Anxious",
  in_pain: "In Pain",
  defensive: "Guarded",
  cooperative: "Cooperative",
  confused: "Confused",
  relieved: "Relieved",
  distressed: "Distressed",
};

const EMOTION_TO_VOICE: Record<EmotionState, VoiceEmotion> = {
  neutral: "calm",
  cooperative: "calm",
  relieved: "calm",
  anxious: "anxious",
  confused: "anxious",
  distressed: "anxious",
  in_pain: "in_pain",
  defensive: "defensive",
};

export function AvatarViewport({
  emotion,
  isSpeaking = false,
  isListening = false,
  isThinking = false,
  renderer = "3d",
  preset = "default",
  patientName,
  patientMeta,
  audioEnabled,
  onToggleAudio,
  topActions,
  size = "md",
  className,
  audioBandsRef,
  latestPatientText,
  difficultyLevel,
  difficultyIntensity,
  personaPresentation,
  avatarUrl,
  avatarMode = "avatar",
  cameraView = "upper",
  onControllerReady,
}: AvatarViewportProps) {
  const fallbackBandsRef = useRef<LipSyncBands>({ ...ZERO_LIP_SYNC_BANDS });

  const statusText = isListening
    ? "LISTENING"
    : isThinking
      ? "PROCESSING"
      : isSpeaking
        ? "SPEAKING"
        : "STANDBY";

  const voiceEmotion = EMOTION_TO_VOICE[emotion] ?? "calm";

  return (
    <ViewfinderFrame
      className={cn(
        "flex flex-col justify-between overflow-hidden bg-[#11151A] text-[#F3F5F7]",
        size === "lg" ? "min-h-[360px]" : "min-h-[260px]",
        className
      )}
    >
      <section
        aria-label="Patient avatar"
        data-renderer={renderer}
        data-preset={preset}
        className="relative flex flex-1 flex-col justify-between"
      >
        {/* 3D TalkingHead Clinical Avatar Stage */}
        <div className="absolute inset-0 z-0">
          <ClinicalAvatarStage
            audioBandsRef={audioBandsRef ?? fallbackBandsRef}
            latestPatientText={latestPatientText}
            isSpeaking={isSpeaking}
            emotion={voiceEmotion}
            difficultyLevel={difficultyLevel}
            difficultyIntensity={difficultyIntensity}
            personaPresentation={personaPresentation}
            avatarUrl={avatarUrl}
            avatarMode={avatarMode}
            cameraView={cameraView}
            onControllerReady={onControllerReady}
            className="h-full w-full"
          />
        </div>

        {/* Top Telemetry Overlay: EMOTION + Actions / AUDIO */}
        <div className="relative z-10 flex w-full items-center justify-between gap-2 px-4 pt-3.5">
          <div className="inline-flex items-center gap-2 rounded-[2px] border border-white/[0.1] bg-[#0B0E11]/90 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.12em]">
            <span className="text-[#646D78]">EMOTION</span>
            <span className="text-[#F3F5F7]">{EMOTION_LABELS[emotion]}</span>
          </div>

          <div className="flex items-center gap-1.5">
            {topActions}

            {onToggleAudio && (
              <button
                type="button"
                onClick={onToggleAudio}
                aria-label={
                  audioEnabled ? "Mute patient voice" : "Unmute patient voice"
                }
                className="inline-flex h-7 items-center gap-1.5 rounded-full border border-white/[0.14] bg-[#0B0E11]/90 px-2.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[#9BA3AE] transition-colors hover:border-white/[0.3] hover:text-[#F3F5F7]"
              >
                <span
                  className={cn(
                    "h-[5px] w-[5px] rounded-full",
                    audioEnabled ? "bg-[#C2F038]" : "bg-[#646D78]"
                  )}
                />
                <span>AUDIO</span>
                {audioEnabled ? (
                  <Volume2 className="h-3 w-3 text-[#F3F5F7]" />
                ) : (
                  <VolumeX className="h-3 w-3 text-[#646D78]" />
                )}
              </button>
            )}
          </div>
        </div>

        {/* Bottom Identity & Telemetry Bar (Flat hairline, zero gradient) */}
        <div className="relative z-10 mt-auto flex w-full items-end justify-between gap-3 border-t border-white/[0.08] bg-[#0B0E11]/90 px-4 py-3">
          <div className="min-w-0">
            {patientName && (
              <h1
                className={cn(
                  "truncate font-medium tracking-tight text-[#F3F5F7]",
                  size === "lg" ? "text-base lg:text-lg" : "text-sm"
                )}
              >
                {patientName}
              </h1>
            )}
            {patientMeta && (
              <p className="truncate text-xs text-[#9BA3AE]">{patientMeta}</p>
            )}
          </div>

          <div className="inline-flex shrink-0 items-center gap-2 rounded-[2px] border border-white/[0.1] bg-[#11151A] px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-[#F3F5F7]">
            <span className="text-[#646D78]">SPEAKER</span>
            <span
              className={cn(
                "h-[5px] w-[5px] rounded-full",
                isSpeaking || isListening ? "bg-[#C2F038]" : "bg-[#646D78]"
              )}
            />
            <span>{statusText}</span>
          </div>
        </div>
      </section>
    </ViewfinderFrame>
  );
}
