"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef } from "react";
import type { AvatarConfig, AvatarController } from "@/modules/avatar/types";
import { ZERO_AUDIO_BANDS } from "@/modules/voice";
import { DEFAULT_AVATAR_URL, mapVoiceEmotionToAvatar } from "./adapters";
import type { AvatarStageProps } from "./types";

const AvatarView = dynamic(
  () => import("@/modules/avatar/AvatarView").then((mod) => mod.AvatarView),
  { ssr: false }
);

/**
 * Replaceable 3D patient stage wrapper.
 * Bridges headless session state (audioBandsRef, emotion, difficultyIntensity, personaPresentation)
 * into TalkingHead's AvatarView without coupling to Patient Engine schemas.
 */
export function AvatarStage({
  audioBandsRef,
  latestPatientText,
  isSpeaking = false,
  emotion = "calm",
  difficultyIntensity,
  personaPresentation,
  avatarUrl = DEFAULT_AVATAR_URL,
  cameraView = "upper",
  onControllerReady,
  className = "",
  children,
}: AvatarStageProps) {
  const controllerRef = useRef<AvatarController | null>(null);
  const prevEmotionRef = useRef(emotion);
  const latestTextRef = useRef(latestPatientText ?? "");

  useEffect(() => {
    latestTextRef.current = latestPatientText ?? "";
  }, [latestPatientText]);

  const difficultyLevelApprox = useMemo(() => {
    if (typeof difficultyIntensity !== "number") return 5;
    return Math.round(1 + Math.max(0, Math.min(1, difficultyIntensity)) * 9);
  }, [difficultyIntensity]);

  const initialMapping = useMemo(
    () => mapVoiceEmotionToAvatar(emotion, difficultyLevelApprox),
    [emotion, difficultyLevelApprox]
  );

  const avatarConfig: AvatarConfig = useMemo(
    () => ({
      url: avatarUrl,
      body: personaPresentation?.sex ?? "F",
      cameraView,
      mood: initialMapping.mood,
    }),
    [avatarUrl, personaPresentation?.sex, cameraView, initialMapping.mood]
  );

  const handleReady = useCallback(
    (controller: AvatarController) => {
      controllerRef.current = controller;
      const mapped = mapVoiceEmotionToAvatar(emotion, difficultyLevelApprox);
      controller.setMood(mapped.mood, mapped.intensity);
      onControllerReady?.(controller);
    },
    [emotion, difficultyLevelApprox, onControllerReady]
  );

  // Sync mood & micro-gesture on emotion transitions
  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) {
      prevEmotionRef.current = emotion;
      return;
    }
    const mapped = mapVoiceEmotionToAvatar(emotion, difficultyLevelApprox);
    controller.setMood(mapped.mood, mapped.intensity);
    if (prevEmotionRef.current !== emotion && mapped.gesture) {
      controller.playGesture(mapped.gesture);
    }
    prevEmotionRef.current = emotion;
  }, [emotion, difficultyLevelApprox]);

  // 60fps multi-viseme lip-sync loop driven by audioBandsRef
  useEffect(() => {
    if (!audioBandsRef) return;
    let rafId = 0;
    const tick = () => {
      const bands = audioBandsRef.current ?? ZERO_AUDIO_BANDS;
      controllerRef.current?.setAudioBands(
        {
          rms: Math.min(1, bands.rms * 1.45),
          low: bands.low,
          mid: bands.mid,
          high: bands.high,
        },
        latestTextRef.current
      );
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      controllerRef.current?.setMouthLevel(0);
    };
  }, [audioBandsRef]);

  // Ensure mouth settles cleanly when speaking stops
  useEffect(() => {
    if (!isSpeaking) {
      controllerRef.current?.setMouthLevel(0);
    }
  }, [isSpeaking]);

  return (
    <div
      data-speaking={isSpeaking ? "true" : "false"}
      data-emotion={emotion}
      className={`relative h-full w-full overflow-hidden ${className}`}
    >
      <AvatarView
        config={avatarConfig}
        onReady={handleReady}
        className="h-full w-full"
      />
      {children}
    </div>
  );
}
