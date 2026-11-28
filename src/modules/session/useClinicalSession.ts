"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AvatarController, AvatarGesture } from "@/modules/avatar/types";
import {
  useVoiceSession,
  type VoiceEmotion,
  type VoiceEmotionEvent,
  type VoiceTranscriptEvent,
} from "@/modules/voice";
import {
  DEFAULT_AVATAR_URL,
  difficultyToIntensity,
  formatSessionDuration,
  mapVoiceEmotionToAvatar,
  normalizeDifficultyLevel,
  resolveAvatarBody,
} from "./adapters";
import type {
  AvatarCameraView,
  AvatarStageProps,
  ClinicalPatientPayload,
  ClinicalSessionPhase,
  SwapPatientOptions,
  UseClinicalSessionOptions,
  UseClinicalSessionReturn,
} from "./types";

export function useClinicalSession(
  options: UseClinicalSessionOptions = {}
): UseClinicalSessionReturn {
  const {
    providerOverride,
    initialMuted = false,
    enableSpacebarPtt = true,
    silenceNudgeMs,
    eventBus,
    initialCameraView = "upper",
    onTranscript,
    onEmotion,
    onError,
  } = options;

  const [hasStarted, setHasStarted] = useState<boolean>(false);
  const [isSwapping, setIsSwapping] = useState<boolean>(false);
  const [isEnded, setIsEnded] = useState<boolean>(false);
  const [activePayload, setActivePayload] =
    useState<ClinicalPatientPayload | null>(null);
  const [sessionGeneration, setSessionGeneration] = useState<number>(0);
  const [cameraView, setCameraView] =
    useState<AvatarCameraView>(initialCameraView);
  const [emotionHistory, setEmotionHistory] = useState<VoiceEmotionEvent[]>([]);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [localError, setLocalError] = useState<string | null>(null);

  const sessionGenRef = useRef<number>(0);
  const avatarControllerRef = useRef<AvatarController | null>(null);
  const latestPatientTextRef = useRef<string>("");

  const callbacksRef = useRef({ onTranscript, onEmotion, onError });
  useEffect(() => {
    callbacksRef.current = { onTranscript, onEmotion, onError };
  }, [onTranscript, onEmotion, onError]);

  const handleVoiceTranscript = useCallback((evt: VoiceTranscriptEvent) => {
    if (evt.speaker === "patient" && evt.text.trim()) {
      latestPatientTextRef.current = evt.text;
    }
    callbacksRef.current.onTranscript?.(evt);
  }, []);

  const handleVoiceEmotion = useCallback((evt: VoiceEmotionEvent) => {
    setEmotionHistory((prev) => [...prev, evt]);
    callbacksRef.current.onEmotion?.(evt);
  }, []);

  const handleVoiceError = useCallback((err: Error) => {
    setLocalError(err.message);
    callbacksRef.current.onError?.(err);
  }, []);

  const voiceSessionId =
    activePayload?.caseId ?? `clinical-session-${sessionGeneration}`;

  const voice = useVoiceSession({
    providerOverride,
    initialMuted,
    initialEmotion: activePayload?.patientMeta?.baselineEmotion ?? "calm",
    enableSpacebarPtt,
    silenceNudgeMs,
    eventBus,
    sessionId: voiceSessionId,
    onTranscript: handleVoiceTranscript,
    onEmotion: handleVoiceEmotion,
    onError: handleVoiceError,
  });

  const phase: ClinicalSessionPhase = useMemo(() => {
    if (isSwapping) return "swapping";
    if (localError || voice.status === "error") return "error";
    switch (voice.status) {
      case "connecting":
        return "starting";
      case "connected":
        return "active";
      case "reconnecting":
        return "reconnecting";
      case "disconnected":
        return hasStarted || isEnded ? "ended" : "idle";
      case "idle":
      default:
        return hasStarted ? "starting" : "idle";
    }
  }, [isSwapping, localError, voice.status, hasStarted, isEnded]);

  // Session duration timer while active
  useEffect(() => {
    if (phase !== "active") return;
    const interval = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [phase]);

  const difficultyLevel = useMemo(
    () => normalizeDifficultyLevel(activePayload?.difficultyLevel),
    [activePayload?.difficultyLevel]
  );

  const difficultyIntensity = useMemo(
    () => difficultyToIntensity(difficultyLevel),
    [difficultyLevel]
  );

  const avatarMapping = useMemo(
    () => mapVoiceEmotionToAvatar(voice.emotion, difficultyLevel),
    [voice.emotion, difficultyLevel]
  );

  const latestPatientText = useMemo(() => {
    for (let i = voice.transcript.length - 1; i >= 0; i -= 1) {
      const entry = voice.transcript[i];
      if (entry.speaker === "patient" && entry.text.trim()) {
        return entry.text;
      }
    }
    return "";
  }, [voice.transcript]);

  const bindAvatarController = useCallback(
    (controller: AvatarController | null) => {
      avatarControllerRef.current = controller;
      if (controller) {
        controller.setMood(avatarMapping.mood, avatarMapping.intensity);
      }
    },
    [avatarMapping.mood, avatarMapping.intensity]
  );

  const triggerGesture = useCallback((gesture: AvatarGesture) => {
    avatarControllerRef.current?.playGesture(gesture);
  }, []);

  const clearError = useCallback(() => {
    setLocalError(null);
  }, []);

  const startSession = useCallback(
    async (payload: ClinicalPatientPayload): Promise<void> => {
      if (!payload.systemPrompt || payload.systemPrompt.trim().length === 0) {
        setLocalError("Cannot start clinical session: systemPrompt is empty.");
        return;
      }

      const nextGen = sessionGenRef.current + 1;
      sessionGenRef.current = nextGen;
      setSessionGeneration(nextGen);

      setIsSwapping(false);
      setIsEnded(false);
      setHasStarted(true);
      setLocalError(null);
      setElapsedSeconds(0);
      setEmotionHistory([]);
      latestPatientTextRef.current = "";
      voice.clearTranscript();
      setActivePayload(payload);

      const baseline: VoiceEmotion =
        payload.patientMeta?.baselineEmotion ?? "calm";
      const mapped = mapVoiceEmotionToAvatar(baseline, payload.difficultyLevel);
      avatarControllerRef.current?.setMouthLevel(0);
      avatarControllerRef.current?.setMood(mapped.mood, mapped.intensity);

      try {
        await voice.connect({
          systemPrompt: payload.systemPrompt,
          voiceName: payload.patientMeta?.voiceName,
          caseId: payload.caseId,
          initialMuted,
        });
      } catch (err) {
        if (sessionGenRef.current !== nextGen) return;
        const message =
          err instanceof Error ? err.message : "Failed to start clinical session.";
        setLocalError(message);
      }
    },
    [initialMuted, voice]
  );

  const endSession = useCallback(async (): Promise<void> => {
    sessionGenRef.current += 1;
    setSessionGeneration(sessionGenRef.current);
    setIsEnded(true);
    avatarControllerRef.current?.setMouthLevel(0);
    await voice.disconnect().catch(() => {});
  }, [voice]);

  const resetSession = useCallback(async (): Promise<void> => {
    const nextGen = sessionGenRef.current + 1;
    sessionGenRef.current = nextGen;
    setSessionGeneration(nextGen);

    setIsSwapping(true);
    await voice.disconnect().catch(() => {});
    if (sessionGenRef.current !== nextGen) return;

    voice.clearTranscript();
    latestPatientTextRef.current = "";
    setEmotionHistory([]);
    setElapsedSeconds(0);
    setLocalError(null);
    setActivePayload(null);
    setHasStarted(false);
    setIsEnded(false);

    const neutralMapping = mapVoiceEmotionToAvatar("calm", 5);
    avatarControllerRef.current?.setMouthLevel(0);
    avatarControllerRef.current?.setMood(
      neutralMapping.mood,
      neutralMapping.intensity
    );

    setIsSwapping(false);
  }, [voice]);

  const swapPatient = useCallback(
    async (
      nextPayload: ClinicalPatientPayload,
      swapOptions: SwapPatientOptions = {}
    ): Promise<void> => {
      const { autoStart = false } = swapOptions;
      const nextGen = sessionGenRef.current + 1;
      sessionGenRef.current = nextGen;
      setSessionGeneration(nextGen);

      setIsSwapping(true);
      setHasStarted(false);
      setIsEnded(false);
      setLocalError(null);

      await voice.disconnect().catch(() => {});
      if (sessionGenRef.current !== nextGen) return;

      voice.clearTranscript();
      latestPatientTextRef.current = "";
      setEmotionHistory([]);
      setElapsedSeconds(0);
      setActivePayload(nextPayload);

      const baseline: VoiceEmotion =
        nextPayload.patientMeta?.baselineEmotion ?? "calm";
      const mapped = mapVoiceEmotionToAvatar(
        baseline,
        nextPayload.difficultyLevel
      );
      avatarControllerRef.current?.setMouthLevel(0);
      avatarControllerRef.current?.setMood(mapped.mood, mapped.intensity);

      setIsSwapping(false);

      if (autoStart) {
        await startSession(nextPayload);
      }
    },
    [startSession, voice]
  );

  const sendMessage = useCallback(
    async (text: string): Promise<void> => {
      const trimmed = text.trim();
      if (!trimmed) return;
      await voice.sendText(trimmed);
    },
    [voice]
  );

  const avatarStageProps: AvatarStageProps = {
    audioBandsRef: voice.audioBandsRef,
    latestPatientText,
    isSpeaking: voice.isSpeaking,
    emotion: voice.emotion,
    difficultyIntensity,
    personaPresentation: {
      sex: resolveAvatarBody(activePayload?.patientMeta?.sex),
      age: activePayload?.patientMeta?.age,
    },
    avatarUrl: activePayload?.patientMeta?.avatarUrl ?? DEFAULT_AVATAR_URL,
    cameraView,
    onControllerReady: bindAvatarController,
  };

  return {
    phase,
    voiceStatus: voice.status,
    provider: voice.provider,
    availableProviders: voice.availableProviders,
    activePayload,
    sessionGeneration,
    isConnected: voice.isConnected,
    isConnecting: voice.isConnecting,
    isReconnecting: voice.isReconnecting,
    isSwapping,
    isSpeaking: voice.isSpeaking,
    isMuted: voice.isMuted,
    isPttActive: voice.isPttActive,
    emotion: voice.emotion,
    avatarEmotion: voice.avatarEmotion,
    avatarMood: avatarMapping.mood,
    difficultyLevel,
    difficultyIntensity,
    cameraView,
    latencyMs: voice.latencyMs,
    elapsedSeconds,
    formattedDuration: formatSessionDuration(elapsedSeconds),
    transcript: voice.transcript,
    emotionHistory,
    error: localError ?? voice.error,
    audioAmplitude: voice.audioAmplitude,
    audioBandsRef: voice.audioBandsRef,
    latestPatientTextRef,
    avatarStageProps,
    startSession,
    endSession,
    resetSession,
    swapPatient,
    sendMessage,
    setMuted: voice.setMuted,
    toggleMuted: voice.toggleMuted,
    setCameraView,
    triggerGesture,
    bindAvatarController,
    clearError,
  };
}
