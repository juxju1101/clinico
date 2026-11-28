"use client";

import { useRef } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/utils";
import { ClinicalAvatarStage } from "@/modules/session";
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

/**
 * Compatibility wrapper around `ClinicalAvatarStage` (`@/modules/session`)
 * preserving `origin/frontend`'s rounded stage container and HUD overlays.
 */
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
    ? "Listening to you…"
    : isThinking
      ? "Thinking…"
      : isSpeaking
        ? "Speaking…"
        : "Ready";

  const voiceEmotion = EMOTION_TO_VOICE[emotion] ?? "calm";

  return (
    <section
      aria-label="Patient avatar"
      data-renderer={renderer}
      data-preset={preset}
      className={cn(
        "relative flex flex-col items-center justify-between overflow-hidden rounded-2xl border border-border bg-surface text-foreground shadow-subtle",
        size === "lg" ? "min-h-[360px]" : "min-h-[260px]",
        className
      )}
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

      {/* Subtle bottom gradient for HUD legibility */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-[1] h-28 bg-gradient-to-t from-background/85 via-background/40 to-transparent"
      />

      {/* Top Overlay: Emotion Tag & Optional Actions / Audio Toggle */}
      <div className="relative z-10 flex w-full items-center justify-between gap-2 px-4 pt-4">
        <span
          className={cn(
            "rounded-full border border-secondary/40 bg-background/80 font-mono font-medium uppercase tracking-wider text-foreground backdrop-blur-sm dark:text-secondary",
            size === "lg" ? "px-3.5 py-1 text-xs" : "px-2.5 py-0.5 text-[10px]"
          )}
        >
          {EMOTION_LABELS[emotion]}
        </span>

        <div className="flex items-center gap-1.5">
          {topActions}

          {onToggleAudio && (
            <button
              type="button"
              onClick={onToggleAudio}
              aria-label={
                audioEnabled ? "Mute patient voice" : "Unmute patient voice"
              }
              className={cn(
                "inline-flex items-center justify-center rounded-full border border-border bg-background/80 text-muted backdrop-blur-sm transition-colors hover:border-primary hover:text-primary",
                size === "lg" ? "h-9 w-9" : "h-7 w-7"
              )}
            >
              {audioEnabled ? (
                <Volume2
                  className={cn("text-primary", size === "lg" ? "h-4 w-4" : "h-3.5 w-3.5")}
                />
              ) : (
                <VolumeX className={size === "lg" ? "h-4 w-4" : "h-3.5 w-3.5"} />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Bottom Identity & Live Status */}
      <div className="relative z-10 mt-auto flex w-full flex-col items-center px-4 pb-3.5 pt-2 text-center">
        {patientName && (
          <h1
            className={cn(
              "font-semibold tracking-tight text-foreground",
              size === "lg" ? "text-xl lg:text-2xl" : "text-base"
            )}
          >
            {patientName}
          </h1>
        )}
        {patientMeta && (
          <p
            className={cn(
              "text-muted",
              size === "lg" ? "mt-0.5 text-sm" : "text-xs"
            )}
          >
            {patientMeta}
          </p>
        )}

        <div
          className={cn(
            "mt-2.5 inline-flex items-center gap-2 rounded-full border border-border bg-background/85 text-foreground backdrop-blur-sm",
            size === "lg" ? "px-4 py-1.5 text-xs" : "px-3 py-1 text-[11px]"
          )}
        >
          <span
            className={cn(
              "h-1.5 w-1.5 rounded-full",
              isSpeaking
                ? "animate-pulse bg-primary"
                : isListening
                  ? "animate-pulse bg-secondary"
                  : isThinking
                    ? "animate-pulse bg-muted"
                    : "bg-primary"
            )}
          />
          <span>{statusText}</span>
        </div>
      </div>
    </section>
  );
}
