"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { VipEventBus } from "@/types/events";
import type { EmotionState } from "@/types/patient";
import { createVoiceAdapter } from "./factory";
import { ZERO_AUDIO_BANDS, type AudioVisemeBands } from "./audioIO";
import {
  VoiceTelemetryCollector,
  type VoiceTelemetryEvent,
  type VoiceTelemetrySnapshot,
} from "./telemetry";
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
  initialEmotion?: VoiceEmotion;
  enableSpacebarPtt?: boolean;
  silenceNudgeMs?: number;
  silenceNudgePrompt?: string;
  eventBus?: VipEventBus;
  sessionId?: string;
  telemetry?: VoiceTelemetryCollector;
  onTranscript?: (event: VoiceTranscriptEvent) => void;
  onEmotion?: (event: VoiceEmotionEvent) => void;
  onLatency?: (latencyMs: number) => void;
  onTelemetryEvent?: (event: VoiceTelemetryEvent) => void;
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
  telemetry: VoiceTelemetrySnapshot;
  telemetryCollector: VoiceTelemetryCollector;
  resetTelemetry: () => void;
  connect: (config: VoiceConnectConfig) => Promise<void>;
  disconnect: () => Promise<void>;
  sendText: (text: string) => Promise<void>;
  setMuted: (muted: boolean) => void;
  toggleMuted: () => void;
  clearTranscript: () => void;
}

export function useVoiceSession(
  options: UseVoiceSessionOptions = {}
): UseVoiceSessionReturn {
  const {
    providerOverride,
    initialMuted = false,
    initialEmotion = "calm",
    enableSpacebarPtt = false,
    silenceNudgeMs,
    silenceNudgePrompt = DEFAULT_SILENCE_NUDGE_PROMPT,
    eventBus,
    sessionId = "voice-session",
    telemetry: externalTelemetry,
    onTranscript,
    onEmotion,
    onLatency,
    onTelemetryEvent,
    onError,
  } = options;

  const [ownedTelemetry] = useState<VoiceTelemetryCollector | null>(() =>
    externalTelemetry ? null : new VoiceTelemetryCollector({ sessionId })
  );
  const telemetryCollector = externalTelemetry ?? ownedTelemetry!;

  const subscribeTelemetry = useCallback(
    (listener: () => void) => telemetryCollector.subscribe(listener),
    [telemetryCollector]
  );
  const getTelemetrySnapshot = useCallback(
    () => telemetryCollector.getSnapshot(),
    [telemetryCollector]
  );
  const telemetry = useSyncExternalStore(
    subscribeTelemetry,
    getTelemetrySnapshot,
    getTelemetrySnapshot
  );

  useEffect(() => {
    telemetryCollector.setSessionId(sessionId);
  }, [telemetryCollector, sessionId]);

  const [provider, setProvider] = useState<VoiceProvider>(
    providerOverride ?? "gemini"
  );
  const [availableProviders, setAvailableProviders] = useState({
    gemini: false,
    openai: false,
  });
  const [status, setStatus] = useState<VoiceStatus>("idle");
  const [isMuted, setIsMuted] = useState<boolean>(initialMuted);
  const [isPttActive, setIsPttActive] = useState<boolean>(false);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [emotion, setEmotion] = useState<VoiceEmotion>(initialEmotion);
  const [audioAmplitude, setAudioAmplitude] = useState<number>(0);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [transcript, setTranscript] = useState<VoiceTranscriptEvent[]>([]);
  const [error, setError] = useState<string | null>(null);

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
  const emotionRef = useRef<VoiceEmotion>(initialEmotion);
  const isMutedRef = useRef<boolean>(initialMuted);

  // Keep latest callback props in refs to avoid recreating adapter closures
  const callbacksRef = useRef({
    eventBus,
    sessionId,
    onTranscript,
    onEmotion,
    onLatency,
    onTelemetryEvent,
    onError,
  });

  useEffect(() => {
    callbacksRef.current = {
      eventBus,
      sessionId,
      onTranscript,
      onEmotion,
      onLatency,
      onTelemetryEvent,
      onError,
    };
  }, [
    eventBus,
    sessionId,
    onTranscript,
    onEmotion,
    onLatency,
    onTelemetryEvent,
    onError,
  ]);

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
        onTelemetryEvent: (evt) => {
          if (seq !== connectSeqRef.current) return;
          const recorded = telemetryCollector.record(evt);
          callbacksRef.current.onTelemetryEvent?.(recorded);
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
      telemetryCollector,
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

  const toggleMuted = useCallback((): void => {
    setMuted(!isMutedRef.current);
  }, [setMuted]);

  const clearTranscript = useCallback((): void => {
    setTranscript([]);
  }, []);

  const resetTelemetry = useCallback((): void => {
    telemetryCollector.reset();
  }, [telemetryCollector]);

  // Spacebar Push-to-Talk helper (unmutes on keydown, re-mutes on keyup/blur)
  useEffect(() => {
    if (!enableSpacebarPtt || status !== "connected") {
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
  }, [enableSpacebarPtt, status, setMuted, clearSilenceNudgeTimer]);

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
    clearSpeakingTimer();
    clearSilenceNudgeTimer();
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
    telemetry,
    telemetryCollector,
    resetTelemetry,
    connect,
    disconnect,
    sendText,
    setMuted,
    toggleMuted,
    clearTranscript,
  };
}
