"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { AvatarStage } from "@/modules/avatar";
import type { AvatarController } from "@/modules/avatar/types";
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

  return (
    <div
      data-speaking={isSpeaking ? "true" : "false"}
      data-emotion={emotion}
      className={`relative h-full w-full overflow-hidden ${className}`}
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
        className="h-full w-full rounded-none border-0"
      >
        {children}
      </AvatarStage>
    </div>
  );
}
