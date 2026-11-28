"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { VipEventBus } from "@/types/events";
import type { EmotionState } from "@/types/patient";
import { createVoiceAdapter } from "./factory";
import {
  AmbientNoiseMonitor,
  ZERO_AUDIO_BANDS,
  type AudioVisemeBands,
} from "./audioIO";
import {
  AcousticEchoGuard,
  DEFAULT_CALIBRATION_PROFILE,
  calibrateNoiseFloor,
  clearCalibrationProfile,
  loadCalibrationProfile,
  type MicInputMode,
  type NoiseCalibrationProfile,
  type NoiseMeterSnapshot,
} from "./noiseCalibration";
import {
  voiceEmotionToAvatarEmotion,
  type VoiceAdapter,
  type VoiceConfigResponse,
  type VoiceConnectConfig,
  type VoiceEmotion,
  type VoiceEmotionEvent,
  type VoiceProvider,
  type VoiceStatus,
  type VoiceTranscriptEvent,
} from "./types";

const SPEAKING_THRESHOLD = 0.02;
const SPEAKING_RELEASE_MS = 180;
const AMPLITUDE_STATE_INTERVAL_MS = 33; // ~30fps React state updates
const AMPLITUDE_DELTA_THRESHOLD = 0.015;
const DEFAULT_SILENCE_NUDGE_PROMPT =
  "[System note: The clinician has been quiet for a moment. Stay in character and briefly prompt them or ask if they need anything else.]";

export interface UseVoiceSessionOptions {
  providerOverride?: VoiceProvider;
  initialMuted?: boolean;
  initialMicMode?: MicInputMode;
  initialEmotion?: VoiceEmotion;
  enableSpacebarPtt?: boolean;
  enableNoiseMeter?: boolean;
  noiseProfile?: NoiseCalibrationProfile;
  silenceNudgeMs?: number;
  silenceNudgePrompt?: string;
  eventBus?: VipEventBus;
  sessionId?: string;
  onTranscript?: (event: VoiceTranscriptEvent) => void;
  onEmotion?: (event: VoiceEmotionEvent) => void;
  onLatency?: (latencyMs: number) => void;
  onNoiseMeter?: (snapshot: NoiseMeterSnapshot) => void;
  onError?: (error: Error) => void;
}

export interface UseVoiceSessionReturn {
  provider: VoiceProvider;
  availableProviders: { gemini: boolean; openai: boolean };
  status: VoiceStatus;
  isConnected: boolean;
  isConnecting: boolean;
  isReconnecting: boolean;
  isMuted: boolean;
  micMode: MicInputMode;
  isPttActive: boolean;
  isSpeaking: boolean;
  emotion: VoiceEmotion;
  avatarEmotion: EmotionState;
  audioAmplitude: number;
  audioAmplitudeRef: React.RefObject<number>;
  audioBandsRef: React.RefObject<AudioVisemeBands>;
  latencyMs: number | null;
  transcript: VoiceTranscriptEvent[];
  error: string | null;
  calibrationProfile: NoiseCalibrationProfile;
  isCalibrating: boolean;
  calibrationProgress: number;
  noiseMeter: NoiseMeterSnapshot;
  echoGuardActive: boolean;
  rejectedBleedBursts: number;
  connect: (config: VoiceConnectConfig) => Promise<void>;
  disconnect: () => Promise<void>;
  sendText: (text: string) => Promise<void>;
  setMuted: (muted: boolean) => void;
  setMicMode: (mode: MicInputMode) => void;
  toggleMuted: () => void;
  calibrateRoomNoise: (durationMs?: number) => Promise<NoiseCalibrationProfile>;
  resetCalibration: () => void;
  clearTranscript: () => void;
}

const INITIAL_NOISE_METER: NoiseMeterSnapshot = {
  rms: 0,
  db: -90,
  noiseFloorRms: DEFAULT_CALIBRATION_PROFILE.baselineRms,
  noiseFloorDb: DEFAULT_CALIBRATION_PROFILE.noiseFloorDb,
  effectiveThresholdRms: DEFAULT_CALIBRATION_PROFILE.vadThresholdRms,
  effectiveThresholdDb: DEFAULT_CALIBRATION_PROFILE.vadThresholdDb,
  isPatientSpeaking: false,
  speechDetected: false,
  bargeInAllowed: false,
  echoGuardActive: false,
  sustainedSpeechMs: 0,
  rejectedBursts: 0,
  bands: DEFAULT_CALIBRATION_PROFILE.spectralFloor,
};

export function useVoiceSession(
  options: UseVoiceSessionOptions = {}
): UseVoiceSessionReturn {
  const {
    providerOverride,
    initialMuted = false,
    initialMicMode,
    initialEmotion = "calm",
    enableSpacebarPtt = false,
    enableNoiseMeter = false,
    noiseProfile,
    silenceNudgeMs,
    silenceNudgePrompt = DEFAULT_SILENCE_NUDGE_PROMPT,
    eventBus,
    sessionId = "voice-session",
    onTranscript,
    onEmotion,
    onLatency,
    onNoiseMeter,
    onError,
  } = options;

  const resolvedInitialMicMode: MicInputMode =
    initialMicMode ??
    (initialMuted ? "muted" : enableSpacebarPtt ? "push_to_talk" : "open_mic");
  const resolvedInitialMuted =
    initialMicMode !== undefined ? initialMicMode !== "open_mic" : initialMuted;

  const [provider, setProvider] = useState<VoiceProvider>(
    providerOverride ?? "gemini"
  );
  const [availableProviders, setAvailableProviders] = useState({
    gemini: false,
    openai: false,
  });
  const [status, setStatus] = useState<VoiceStatus>("idle");
  const [isMuted, setIsMuted] = useState<boolean>(resolvedInitialMuted);
  const [micMode, setMicModeState] = useState<MicInputMode>(
    resolvedInitialMicMode
  );
  const [isPttActive, setIsPttActive] = useState<boolean>(false);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [emotion, setEmotion] = useState<VoiceEmotion>(initialEmotion);
  const [audioAmplitude, setAudioAmplitude] = useState<number>(0);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [transcript, setTranscript] = useState<VoiceTranscriptEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [calibrationProfile, setCalibrationProfile] =
    useState<NoiseCalibrationProfile>(
      () => noiseProfile ?? DEFAULT_CALIBRATION_PROFILE
    );
  const [isCalibrating, setIsCalibrating] = useState<boolean>(false);
  const [calibrationProgress, setCalibrationProgress] = useState<number>(0);
  const [noiseMeter, setNoiseMeter] =
    useState<NoiseMeterSnapshot>(INITIAL_NOISE_METER);

  const audioAmplitudeRef = useRef<number>(0);
  const audioBandsRef = useRef<AudioVisemeBands>(ZERO_AUDIO_BANDS);
  const adapterRef = useRef<VoiceAdapter | null>(null);
  const connectSeqRef = useRef<number>(0);
  const configLoadedRef = useRef<boolean>(Boolean(providerOverride));
  const lastAmplitudeEmitMsRef = useRef<number>(0);
  const speakingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const silenceNudgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const nudgedThisTurnRef = useRef<boolean>(false);
  const wasSpeakingRef = useRef<boolean>(false);
  const isSpeakingRef = useRef<boolean>(false);
  const emotionRef = useRef<VoiceEmotion>(initialEmotion);
  const isMutedRef = useRef<boolean>(resolvedInitialMuted);
  const micModeRef = useRef<MicInputMode>(resolvedInitialMicMode);
  const echoGuardRef = useRef<AcousticEchoGuard>(
    new AcousticEchoGuard(noiseProfile ?? DEFAULT_CALIBRATION_PROFILE)
  );
  const noiseMonitorRef = useRef<AmbientNoiseMonitor | null>(null);
  const calibrationAbortRef = useRef<AbortController | null>(null);

  // Keep latest callback props in refs to avoid recreating adapter closures
  const callbacksRef = useRef({
    eventBus,
    sessionId,
    onTranscript,
    onEmotion,
    onLatency,
    onNoiseMeter,
    onError,
  });

  useEffect(() => {
    callbacksRef.current = {
      eventBus,
      sessionId,
      onTranscript,
      onEmotion,
      onLatency,
      onNoiseMeter,
      onError,
    };
  }, [
    eventBus,
    sessionId,
    onTranscript,
    onEmotion,
    onLatency,
    onNoiseMeter,
    onError,
  ]);

  useEffect(() => {
    isSpeakingRef.current = isSpeaking;
  }, [isSpeaking]);

  useEffect(() => {
    if (noiseProfile) {
      echoGuardRef.current.updateProfile(noiseProfile);
      noiseMonitorRef.current?.updateProfile(noiseProfile);
      return;
    }
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      const saved = loadCalibrationProfile();
      if (saved) {
        setCalibrationProfile(saved);
        echoGuardRef.current.updateProfile(saved);
        noiseMonitorRef.current?.updateProfile(saved);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [noiseProfile]);

  const effectiveCalibrationProfile = noiseProfile ?? calibrationProfile;

  const effectiveProvider = providerOverride ?? provider;

  const fetchVoiceConfig = useCallback(async (): Promise<VoiceProvider> => {
    if (providerOverride) {
      configLoadedRef.current = true;
      return providerOverride;
    }

    const res = await fetch("/api/voice/config", { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`Failed to load voice config (HTTP ${res.status}).`);
    }

    const data = (await res.json()) as VoiceConfigResponse;
    setProvider(data.provider);
    setAvailableProviders(data.availableProviders);
    configLoadedRef.current = true;
    return data.provider;
  }, [providerOverride]);

  useEffect(() => {
    if (providerOverride) {
      configLoadedRef.current = true;
      return;
    }

    let cancelled = false;
    fetch("/api/voice/config", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`Failed to load voice config (HTTP ${res.status}).`);
        }
        return (await res.json()) as VoiceConfigResponse;
      })
      .then((data) => {
        if (cancelled) return;
        setProvider(data.provider);
        setAvailableProviders(data.availableProviders);
        configLoadedRef.current = true;
      })
      .catch((err) => {
        if (cancelled) return;
        const message =
          err instanceof Error ? err.message : "Failed to load voice config.";
        setError(message);
      });

    return () => {
      cancelled = true;
    };
  }, [providerOverride]);

  const clearSpeakingTimer = useCallback(() => {
    if (speakingTimeoutRef.current !== null) {
      clearTimeout(speakingTimeoutRef.current);
      speakingTimeoutRef.current = null;
    }
  }, []);

  const clearSilenceNudgeTimer = useCallback(() => {
    if (silenceNudgeTimerRef.current !== null) {
      clearTimeout(silenceNudgeTimerRef.current);
      silenceNudgeTimerRef.current = null;
    }
  }, []);

  const handleAmplitude = useCallback(
    (amplitude: number) => {
      const clamped = Math.max(0, Math.min(1, amplitude));
      audioAmplitudeRef.current = clamped;

      if (clamped > SPEAKING_THRESHOLD) {
        clearSpeakingTimer();
        setIsSpeaking(true);
      } else {
        if (speakingTimeoutRef.current === null) {
          speakingTimeoutRef.current = setTimeout(() => {
            speakingTimeoutRef.current = null;
            setIsSpeaking(false);
          }, SPEAKING_RELEASE_MS);
        }
      }

      const now = performance.now();
      setAudioAmplitude((prev) => {
        if (
          clamped === 0 && prev !== 0 ||
          (now - lastAmplitudeEmitMsRef.current >= AMPLITUDE_STATE_INTERVAL_MS &&
            Math.abs(clamped - prev) >= AMPLITUDE_DELTA_THRESHOLD)
        ) {
          lastAmplitudeEmitMsRef.current = now;
          return clamped;
        }
        return prev;
      });
    },
    [clearSpeakingTimer]
  );

  const connect = useCallback(
    async (config: VoiceConnectConfig): Promise<void> => {
      const seq = ++connectSeqRef.current;
      setError(null);
      setStatus("connecting");

      if (adapterRef.current) {
        const prev = adapterRef.current;
        adapterRef.current = null;
        await prev.disconnect().catch(() => {});
      }

      if (seq !== connectSeqRef.current) return;

      let activeProvider: VoiceProvider;
      try {
        activeProvider =
          providerOverride ??
          (configLoadedRef.current ? provider : await fetchVoiceConfig());
      } catch (err) {
        const errorObj =
          err instanceof Error
            ? err
            : new Error("Failed to resolve voice provider configuration.");
        setStatus("error");
        setError(errorObj.message);
        callbacksRef.current.onError?.(errorObj);
        throw errorObj;
      }

      if (seq !== connectSeqRef.current) return;

      const adapter = createVoiceAdapter(activeProvider, {
        onTranscript: (evt) => {
          if (seq !== connectSeqRef.current) return;
          if (evt.speaker === "student") {
            clearSilenceNudgeTimer();
            nudgedThisTurnRef.current = false;
          }
          setTranscript((prev) => {
            const idx = prev.findIndex((item) => item.id === evt.id);
            if (idx === -1) {
              return [...prev, evt];
            }
            const next = [...prev];
            next[idx] = evt;
            return next;
          });

          callbacksRef.current.onTranscript?.(evt);
          callbacksRef.current.eventBus?.emit({
            type: "TRANSCRIPT_UPDATE",
            sessionId: callbacksRef.current.sessionId,
            timestamp: evt.timestamp,
            payload: {
              id: evt.id,
              speaker: evt.speaker,
              text: evt.text,
              isFinal: evt.isFinal,
              source: evt.source,
            },
          });
        },
        onEmotion: (evt) => {
          if (seq !== connectSeqRef.current) return;
          const previousEmotion = voiceEmotionToAvatarEmotion(
            emotionRef.current
          );
          const currentEmotion = voiceEmotionToAvatarEmotion(evt.emotion);
          emotionRef.current = evt.emotion;
          setEmotion(evt.emotion);

          callbacksRef.current.onEmotion?.(evt);
          callbacksRef.current.eventBus?.emit({
            type: "EMOTION_CHANGE",
            sessionId: callbacksRef.current.sessionId,
            timestamp: evt.timestamp,
            payload: {
              previousEmotion,
              currentEmotion,
              intensity: evt.emotion === "calm" ? 0.3 : 0.75,
              reason: evt.reason,
            },
          });
        },
        onAudioAmplitude: (amp) => {
          if (seq !== connectSeqRef.current) return;
          handleAmplitude(amp);
        },
        onAudioBands: (bands) => {
          if (seq !== connectSeqRef.current) return;
          audioBandsRef.current = bands;
        },
        onLatency: (ms) => {
          if (seq !== connectSeqRef.current) return;
          setLatencyMs(ms);
          callbacksRef.current.onLatency?.(ms);
        },
        onStatusChange: (nextStatus) => {
          if (seq !== connectSeqRef.current) return;
          setStatus(nextStatus);
          if (nextStatus === "disconnected" || nextStatus === "error") {
            clearSpeakingTimer();
            setIsSpeaking(false);
            audioAmplitudeRef.current = 0;
            audioBandsRef.current = ZERO_AUDIO_BANDS;
            setAudioAmplitude(0);
          }
        },
        onError: (err) => {
          if (seq !== connectSeqRef.current) return;
          setError(err.message);
          callbacksRef.current.onError?.(err);
        },
      });

      adapterRef.current = adapter;

      const effectiveMuted = config.initialMuted ?? isMutedRef.current;
      isMutedRef.current = effectiveMuted;
      setIsMuted(effectiveMuted);

      try {
        await adapter.connect({
          ...config,
          initialMuted: effectiveMuted,
        });
      } catch (err) {
        if (seq === connectSeqRef.current) {
          const errorObj =
            err instanceof Error ? err : new Error("Voice connection failed.");
          setError(errorObj.message);
          setStatus("error");
        }
        throw err;
      }
    },
    [
      clearSpeakingTimer,
      clearSilenceNudgeTimer,
      fetchVoiceConfig,
      handleAmplitude,
      provider,
      providerOverride,
    ]
  );

  const disconnect = useCallback(async (): Promise<void> => {
    connectSeqRef.current++;
    clearSpeakingTimer();
    setIsSpeaking(false);
    audioAmplitudeRef.current = 0;
    audioBandsRef.current = ZERO_AUDIO_BANDS;
    setAudioAmplitude(0);

    const adapter = adapterRef.current;
    adapterRef.current = null;
    if (adapter) {
      await adapter.disconnect();
    } else {
      setStatus("disconnected");
    }
  }, [clearSpeakingTimer]);

  const sendText = useCallback(
    async (text: string): Promise<void> => {
      const adapter = adapterRef.current;
      if (!adapter) {
        throw new Error("Voice session is not connected.");
      }
      clearSilenceNudgeTimer();
      nudgedThisTurnRef.current = false;
      await adapter.sendText(text);
    },
    [clearSilenceNudgeTimer]
  );

  const setMuted = useCallback((muted: boolean): void => {
    isMutedRef.current = muted;
    setIsMuted(muted);
    adapterRef.current?.setMuted(muted);
  }, []);

  const setMicMode = useCallback(
    (mode: MicInputMode): void => {
      micModeRef.current = mode;
      setMicModeState(mode);
      if (mode === "open_mic") {
        setIsPttActive(false);
        setMuted(false);
      } else {
        setIsPttActive(false);
        setMuted(true);
      }
    },
    [setMuted]
  );

  const toggleMuted = useCallback((): void => {
    const nextMuted = !isMutedRef.current;
    setMuted(nextMuted);
    if (micModeRef.current !== "push_to_talk") {
      const nextMode: MicInputMode = nextMuted ? "muted" : "open_mic";
      micModeRef.current = nextMode;
      setMicModeState(nextMode);
    }
  }, [setMuted]);

  const calibrateRoomNoise = useCallback(
    async (durationMs?: number): Promise<NoiseCalibrationProfile> => {
      calibrationAbortRef.current?.abort();
      const controller = new AbortController();
      calibrationAbortRef.current = controller;
      setIsCalibrating(true);
      setCalibrationProgress(0);
      try {
        const profile = await calibrateNoiseFloor({
          durationMs,
          signal: controller.signal,
          onProgress: (progress) => {
            setCalibrationProgress(progress);
          },
        });
        setCalibrationProfile(profile);
        echoGuardRef.current.updateProfile(profile);
        echoGuardRef.current.reset();
        noiseMonitorRef.current?.updateProfile(profile);
        return profile;
      } finally {
        if (calibrationAbortRef.current === controller) {
          calibrationAbortRef.current = null;
        }
        setIsCalibrating(false);
        setCalibrationProgress(0);
      }
    },
    []
  );

  const resetCalibration = useCallback((): void => {
    clearCalibrationProfile();
    setCalibrationProfile(DEFAULT_CALIBRATION_PROFILE);
    echoGuardRef.current.updateProfile(DEFAULT_CALIBRATION_PROFILE);
    echoGuardRef.current.reset();
    noiseMonitorRef.current?.updateProfile(DEFAULT_CALIBRATION_PROFILE);
  }, []);

  const clearTranscript = useCallback((): void => {
    setTranscript([]);
  }, []);

  // Spacebar Push-to-Talk helper (unmutes on keydown, re-mutes on keyup/blur)
  const pttEnabled = enableSpacebarPtt || micMode === "push_to_talk";
  useEffect(() => {
    if (!pttEnabled || status !== "connected") {
      return;
    }

    const isEditableTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target.isContentEditable
      );
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat || isEditableTarget(e.target)) return;
      e.preventDefault();
      clearSilenceNudgeTimer();
      nudgedThisTurnRef.current = false;
      setIsPttActive(true);
      if (isMutedRef.current) {
        setMuted(false);
      }
    };

    const releasePtt = () => {
      setIsPttActive(false);
      if (!isMutedRef.current) {
        setMuted(true);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      if (isEditableTarget(e.target)) return;
      e.preventDefault();
      releasePtt();
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", releasePtt);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", releasePtt);
    };
  }, [pttEnabled, status, setMuted, clearSilenceNudgeTimer]);

  // Optional live ambient noise meter + AcousticEchoGuard monitor
  useEffect(() => {
    if (!enableNoiseMeter) {
      return;
    }

    let cancelled = false;
    const monitor = new AmbientNoiseMonitor({
      echoGuard: echoGuardRef.current,
      isPatientSpeaking: () => isSpeakingRef.current,
      onMeter: (snapshot) => {
        if (cancelled) return;
        setNoiseMeter(snapshot);
        callbacksRef.current.onNoiseMeter?.(snapshot);
      },
      onError: (err) => {
        if (cancelled) return;
        callbacksRef.current.onError?.(err);
      },
    });
    noiseMonitorRef.current = monitor;
    void monitor.start().catch(() => {});

    return () => {
      cancelled = true;
      if (noiseMonitorRef.current === monitor) {
        noiseMonitorRef.current = null;
      }
      void monitor.stop();
    };
  }, [enableNoiseMeter]);

  // Optional silence nudge timer: fires once after the patient finishes speaking
  useEffect(() => {
    const wasSpeaking = wasSpeakingRef.current;
    wasSpeakingRef.current = isSpeaking;

    if (!silenceNudgeMs || silenceNudgeMs <= 0 || status !== "connected") {
      clearSilenceNudgeTimer();
      return;
    }

    if (isSpeaking) {
      clearSilenceNudgeTimer();
      nudgedThisTurnRef.current = false;
      return;
    }

    if (wasSpeaking && !isSpeaking && !nudgedThisTurnRef.current) {
      clearSilenceNudgeTimer();
      silenceNudgeTimerRef.current = setTimeout(() => {
        silenceNudgeTimerRef.current = null;
        if (nudgedThisTurnRef.current) return;
        nudgedThisTurnRef.current = true;
        const adapter = adapterRef.current;
        if (adapter?.sendSystemNudge) {
          void adapter.sendSystemNudge(silenceNudgePrompt).catch(() => {});
        }
      }, silenceNudgeMs);
    }
  }, [
    isSpeaking,
    status,
    silenceNudgeMs,
    silenceNudgePrompt,
    clearSilenceNudgeTimer,
  ]);

  const teardownOnUnmount = useCallback(() => {
    connectSeqRef.current++;
    calibrationAbortRef.current?.abort();
    clearSpeakingTimer();
    clearSilenceNudgeTimer();
    if (noiseMonitorRef.current) {
      void noiseMonitorRef.current.stop();
      noiseMonitorRef.current = null;
    }
    const adapter = adapterRef.current;
    adapterRef.current = null;
    if (adapter) {
      void adapter.disconnect();
    }
  }, [clearSpeakingTimer, clearSilenceNudgeTimer]);

  useEffect(() => {
    return () => {
      teardownOnUnmount();
    };
  }, [teardownOnUnmount]);

  return {
    provider: effectiveProvider,
    availableProviders,
    status,
    isConnected: status === "connected",
    isConnecting: status === "connecting",
    isReconnecting: status === "reconnecting",
    isMuted,
    micMode,
    isPttActive: status === "connected" && isPttActive,
    isSpeaking,
    emotion,
    avatarEmotion: voiceEmotionToAvatarEmotion(emotion),
    audioAmplitude,
    audioAmplitudeRef,
    audioBandsRef,
    latencyMs,
    transcript,
    error,
    calibrationProfile: effectiveCalibrationProfile,
    isCalibrating,
    calibrationProgress,
    noiseMeter,
    echoGuardActive: isSpeaking || noiseMeter.echoGuardActive,
    rejectedBleedBursts: noiseMeter.rejectedBursts,
    connect,
    disconnect,
    sendText,
    setMuted,
    setMicMode,
    toggleMuted,
    calibrateRoomNoise,
    resetCalibration,
    clearTranscript,
  };
}
