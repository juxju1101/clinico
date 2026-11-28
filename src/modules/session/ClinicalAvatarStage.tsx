"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { AvatarStage } from "@/modules/avatar";
import type { AvatarController } from "@/modules/avatar/types";
import { cn } from "@/lib/utils";
import { DEFAULT_AVATAR_URL, mapVoiceEmotionToAvatar } from "./adapters";
import type { ClinicalAvatarStageProps } from "./types";

/**
 * Clinical session wrapper around the canonical `@/modules/avatar` `<AvatarStage />`.
 * Maps domain `VoiceEmotion` + `difficultyLevel`/`difficultyIntensity` into avatar mood,
 * expression intensity, idle profile, micro-gestures, and 60fps ref-driven lip-sync.
 */
export function ClinicalAvatarStage({
  audioBandsRef,
  latestPatientText,
  isSpeaking = false,
  emotion = "calm",
  difficultyLevel,
  difficultyIntensity,
  personaPresentation,
  avatarUrl = DEFAULT_AVATAR_URL,
  avatarMode = "avatar",
  cameraView = "upper",
  onControllerReady,
  className = "",
  children,
}: ClinicalAvatarStageProps) {
  const controllerRef = useRef<AvatarController | null>(null);
  const prevEmotionRef = useRef(emotion);

  // Invert difficultyToIntensity (0.35..1.0 -> 1..10) accurately if difficultyLevel wasn't supplied
  const resolvedDifficultyLevel = useMemo(() => {
    if (typeof difficultyLevel === "number" && Number.isFinite(difficultyLevel)) {
      return Math.min(10, Math.max(1, Math.round(difficultyLevel)));
    }
    if (typeof difficultyIntensity !== "number" || !Number.isFinite(difficultyIntensity)) {
      return 5;
    }
    const clamped = Math.max(0.35, Math.min(1, difficultyIntensity));
    return Math.round(1 + ((clamped - 0.35) / 0.65) * 9);
  }, [difficultyLevel, difficultyIntensity]);

  const mapped = useMemo(
    () => mapVoiceEmotionToAvatar(emotion, resolvedDifficultyLevel),
    [emotion, resolvedDifficultyLevel]
  );

  const handleReady = useCallback(
    (controller: AvatarController) => {
      controllerRef.current = controller;
      controller.setMood(mapped.mood, mapped.intensity);
      onControllerReady?.(controller);
    },
    [mapped.mood, mapped.intensity, onControllerReady]
  );

  // Trigger micro-gesture on emotion transitions
  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) {
      prevEmotionRef.current = emotion;
      return;
    }
    if (prevEmotionRef.current !== emotion && mapped.gesture) {
      controller.playGesture(mapped.gesture);
    }
    prevEmotionRef.current = emotion;
  }, [emotion, mapped.gesture]);

  if (avatarMode === "audio_only") {
    // No avatar asset fits the speaker: voice-only, never someone else's avatar.
    return (
      <div
        data-speaking={isSpeaking ? "true" : "false"}
        data-emotion={emotion}
        data-avatar-mode="audio_only"
        className={cn(
          "relative flex h-full w-full items-center justify-center overflow-hidden bg-transparent",
          className
        )}
      >
        <div className="flex flex-col items-center gap-2 px-6 text-center sm:gap-3">
          <div
            aria-hidden
            className={cn(
              "h-12 w-12 rounded-full border transition-transform duration-150 sm:h-20 sm:w-20",
              isSpeaking
                ? "scale-110 border-[#C2F038] bg-[#11151A]"
                : "scale-100 border-white/15 bg-[#0B0E11]/80"
            )}
          />
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#F3F5F7]">
            Audio-only consultation
          </p>
          <p className="max-w-[205px] text-[11px] leading-snug text-[#646D78] sm:max-w-xs sm:text-xs sm:leading-relaxed">
            No visual avatar assigned for this speaker. Live voice and emotion telemetry remain active.
          </p>
        </div>
        {children}
      </div>
    );
  }

  return (
    <div
      data-speaking={isSpeaking ? "true" : "false"}
      data-emotion={emotion}
      data-avatar-mode="avatar"
      className={cn("relative h-full w-full overflow-hidden bg-transparent", className)}
    >
      <AvatarStage
        avatarUrl={avatarUrl}
        cameraView={cameraView}
        emotion={mapped.mood}
        emotionIntensity={mapped.intensity}
        difficultyIntensity={difficultyIntensity}
        personaPresentation={personaPresentation}
        audioBandsRef={audioBandsRef}
        rmsGain={1.45}
        isSpeaking={isSpeaking}
        cueText={latestPatientText}
        onReady={handleReady}
        className="h-full w-full rounded-none border-0 bg-transparent"
      >
        {children}
      </AvatarStage>
    </div>
  );
}
