"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AvatarController, AvatarGesture } from "@/modules/avatar/types";
import {
  useVoiceSession,
  type VoiceEmotion,
  type VoiceEmotionEvent,
  type VoiceTranscriptEvent,
} from "@/modules/voice";
import type { VoiceSpeakerPersona } from "@/modules/voice/types";
import {
  difficultyToIntensity,
  formatSessionDuration,
  mapVoiceEmotionToAvatar,
  normalizeDifficultyLevel,
  resolveAvatarBody,
  resolveSpeakerPresentation,
} from "./adapters";
import type {
  AvatarCameraView,
  ClinicalAvatarStageProps,
  ClinicalPatientPayload,
  ClinicalSessionPhase,
  StartSessionOptions,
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
    initialEmotion:
      activePayload?.speakerMeta?.baselineEmotion ??
      activePayload?.patientMeta?.baselineEmotion ??
      "calm",
    enableSpacebarPtt,
    silenceNudgeMs,
    eventBus,
    sessionId: voiceSessionId,
    onTranscript: handleVoiceTranscript,
    onEmotion: handleVoiceEmotion,
    onError: handleVoiceError,
  });

  const {
    connect: voiceConnect,
    disconnect: voiceDisconnect,
    clearTranscript: voiceClearTranscript,
    sendText: voiceSendText,
    sendSystemNudge: voiceSendSystemNudge,
    setMuted: voiceSetMuted,
    setOutputMuted: voiceSetOutputMuted,
    resumeOutputAudio: voiceResumeOutputAudio,
    toggleMuted: voiceToggleMuted,
    audioBandsRef: voiceAudioBandsRef,
  } = voice;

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

  const avatarMappingRef = useRef(avatarMapping);
  useEffect(() => {
    avatarMappingRef.current = avatarMapping;
  }, [avatarMapping]);

  const bindAvatarController = useCallback(
    (controller: AvatarController | null) => {
      avatarControllerRef.current = controller;
      if (controller) {
        controller.setMood(
          avatarMappingRef.current.mood,
          avatarMappingRef.current.intensity
        );
      }
    },
    []
  );

  const triggerGesture = useCallback((gesture: AvatarGesture) => {
    avatarControllerRef.current?.playGesture(gesture);
  }, []);

  const clearError = useCallback(() => {
    setLocalError(null);
  }, []);

  const startSession = useCallback(
    async (
      payload: ClinicalPatientPayload,
      sessionOptions?: StartSessionOptions
    ): Promise<void> => {
      if (!payload.systemPrompt || payload.systemPrompt.trim().length === 0) {
        setLocalError("Cannot start clinical session: systemPrompt is empty.");
        return;
      }

      const preserveTranscript = Boolean(sessionOptions?.preserveTranscript);
      const nextGen = sessionGenRef.current + 1;
      sessionGenRef.current = nextGen;
      setSessionGeneration(nextGen);

      setIsSwapping(false);
      setIsEnded(false);
      setHasStarted(true);
      setLocalError(null);
      if (!preserveTranscript) {
        setElapsedSeconds(0);
        setEmotionHistory([]);
        latestPatientTextRef.current = "";
        voiceClearTranscript();
      }
      setActivePayload(payload);

      const baseline: VoiceEmotion =
        payload.speakerMeta?.baselineEmotion ??
        payload.patientMeta?.baselineEmotion ??
        "calm";
      if (!preserveTranscript) {
        const mapped = mapVoiceEmotionToAvatar(baseline, payload.difficultyLevel);
        avatarControllerRef.current?.setMouthLevel(0);
        avatarControllerRef.current?.setMood(mapped.mood, mapped.intensity);
      }

      const speaker = payload.speakerMeta;
      const rawSex = speaker ? speaker.sex : payload.patientMeta?.sex;
      const normalizedSex =
        rawSex === "M" || rawSex === "male"
          ? "male"
          : rawSex === "F" || rawSex === "female"
            ? "female"
            : rawSex;
      const isCaregiver = Boolean(
        speaker?.relationship && speaker.relationship.toLowerCase() !== "self"
      );
      const persona: VoiceSpeakerPersona = {
        sex: normalizedSex,
        age: speaker ? speaker.age : payload.patientMeta?.age,
        isCaregiver,
        affect:
          speaker?.emotionalBaseline ??
          speaker?.baselineEmotion ??
          payload.patientMeta?.baselineEmotion,
      };

      try {
        await voiceConnect({
          systemPrompt: payload.systemPrompt,
          voiceName:
            payload.speakerMeta?.voiceName ?? payload.patientMeta?.voiceName,
          persona,
          caseId: payload.caseId,
          initialMuted,
          historyTurns: sessionOptions?.historyTurns,
        });
      } catch (err) {
        if (sessionGenRef.current !== nextGen) return;
        const message =
          err instanceof Error ? err.message : "Failed to start clinical session.";
        setLocalError(message);
      }
    },
    [initialMuted, voiceClearTranscript, voiceConnect]
  );

  const endSession = useCallback(async (): Promise<void> => {
    sessionGenRef.current += 1;
    setSessionGeneration(sessionGenRef.current);
    setIsEnded(true);
    avatarControllerRef.current?.setMouthLevel(0);
    await voiceDisconnect().catch(() => {});
  }, [voiceDisconnect]);

  const resetSession = useCallback(async (): Promise<void> => {
    const nextGen = sessionGenRef.current + 1;
    sessionGenRef.current = nextGen;
    setSessionGeneration(nextGen);

    setIsSwapping(true);
    await voiceDisconnect().catch(() => {});
    if (sessionGenRef.current !== nextGen) return;

    voiceClearTranscript();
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
    avatarControllerRef.current?.setView(cameraView);

    setIsSwapping(false);
  }, [cameraView, voiceClearTranscript, voiceDisconnect]);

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

      await voiceDisconnect().catch(() => {});
      if (sessionGenRef.current !== nextGen) return;

      voiceClearTranscript();
      latestPatientTextRef.current = "";
      setEmotionHistory([]);
      setElapsedSeconds(0);
      setActivePayload(nextPayload);

      const baseline: VoiceEmotion =
        nextPayload.speakerMeta?.baselineEmotion ??
        nextPayload.patientMeta?.baselineEmotion ??
        "calm";
      const mapped = mapVoiceEmotionToAvatar(
        baseline,
        nextPayload.difficultyLevel
      );
      avatarControllerRef.current?.setMouthLevel(0);
      avatarControllerRef.current?.setMood(mapped.mood, mapped.intensity);
      avatarControllerRef.current?.setView(cameraView);

      setIsSwapping(false);

      if (autoStart) {
        await startSession(nextPayload);
      }
    },
    [cameraView, startSession, voiceClearTranscript, voiceDisconnect]
  );

  const sendMessage = useCallback(
    async (text: string): Promise<void> => {
      const trimmed = text.trim();
      if (!trimmed) return;
      await voiceSendText(trimmed);
    },
    [voiceSendText]
  );

  // Avatar body, age and asset come from speakerMeta (the caregiver in a
  // caregiver interview); audio-only when no asset fits the speaker.
  const {
    sex: speakerSex,
    age: speakerAge,
    avatarUrl: speakerAvatarUrl,
    avatarMode,
  } = resolveSpeakerPresentation(activePayload);

  // Audio-only unmounts the avatar: drop its controller so no call reaches a disposed rig.
  useEffect(() => {
    if (avatarMode === "audio_only") avatarControllerRef.current = null;
  }, [avatarMode]);

  const avatarStageProps: ClinicalAvatarStageProps = useMemo(
    () => ({
      audioBandsRef: voiceAudioBandsRef,
      latestPatientText,
      isSpeaking: voice.isSpeaking,
      emotion: voice.emotion,
      difficultyLevel,
      difficultyIntensity,
      personaPresentation: {
        sex: resolveAvatarBody(speakerSex),
        age: speakerAge,
      },
      avatarUrl: speakerAvatarUrl,
      avatarMode,
      cameraView,
      onControllerReady: bindAvatarController,
    }),
    [
      voiceAudioBandsRef,
      latestPatientText,
      voice.isSpeaking,
      voice.emotion,
      difficultyLevel,
      difficultyIntensity,
      speakerSex,
      speakerAge,
      speakerAvatarUrl,
      avatarMode,
      cameraView,
      bindAvatarController,
    ]
  );

  return {
    phase,
    voiceStatus: voice.status,
    microphoneStatus: voice.microphoneStatus,
    provider: voice.provider,
    activeVoice: voice.activeVoice,
    availableProviders: voice.availableProviders,
    activePayload,
    sessionGeneration,
    isConnected: voice.isConnected,
    isConnecting: voice.isConnecting,
    isReconnecting: voice.isReconnecting,
    isSwapping,
    isSpeaking: voice.isSpeaking,
    isMuted: voice.isMuted,
    isOutputMuted: voice.isOutputMuted,
    isPttActive: voice.isPttActive,
    emotion: voice.emotion,
    avatarEmotion: voice.avatarEmotion,
    avatarMood: avatarMapping.mood,
    avatarMode,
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
    sendSystemNudge: voiceSendSystemNudge,
    setMuted: voiceSetMuted,
    setOutputMuted: voiceSetOutputMuted,
    resumeOutputAudio: voiceResumeOutputAudio,
    toggleMuted: voiceToggleMuted,
    setCameraView,
    triggerGesture,
    bindAvatarController,
    clearError,
  };
}
