"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { VipEventBus } from "@/types/events";
import type { EmotionState } from "@/types/patient";
import { createVoiceAdapter } from "./factory";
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

export interface UseVoiceSessionOptions {
  providerOverride?: VoiceProvider;
  initialMuted?: boolean;
  initialEmotion?: VoiceEmotion;
  eventBus?: VipEventBus;
  sessionId?: string;
  onTranscript?: (event: VoiceTranscriptEvent) => void;
  onEmotion?: (event: VoiceEmotionEvent) => void;
  onLatency?: (latencyMs: number) => void;
  onError?: (error: Error) => void;
}

export interface UseVoiceSessionReturn {
  provider: VoiceProvider;
  availableProviders: { gemini: boolean; openai: boolean };
  status: VoiceStatus;
  isConnected: boolean;
  isConnecting: boolean;
  isMuted: boolean;
  isSpeaking: boolean;
  emotion: VoiceEmotion;
  avatarEmotion: EmotionState;
  audioAmplitude: number;
  audioAmplitudeRef: React.RefObject<number>;
  latencyMs: number | null;
  transcript: VoiceTranscriptEvent[];
  error: string | null;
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
    eventBus,
    sessionId = "voice-session",
    onTranscript,
    onEmotion,
    onLatency,
    onError,
  } = options;

  const [provider, setProvider] = useState<VoiceProvider>(
    providerOverride ?? "gemini"
  );
  const [availableProviders, setAvailableProviders] = useState({
    gemini: false,
    openai: false,
  });
  const [status, setStatus] = useState<VoiceStatus>("idle");
  const [isMuted, setIsMuted] = useState<boolean>(initialMuted);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [emotion, setEmotion] = useState<VoiceEmotion>(initialEmotion);
  const [audioAmplitude, setAudioAmplitude] = useState<number>(0);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [transcript, setTranscript] = useState<VoiceTranscriptEvent[]>([]);
  const [error, setError] = useState<string | null>(null);

  const audioAmplitudeRef = useRef<number>(0);
  const adapterRef = useRef<VoiceAdapter | null>(null);
  const connectSeqRef = useRef<number>(0);
  const configLoadedRef = useRef<boolean>(Boolean(providerOverride));
  const lastAmplitudeEmitMsRef = useRef<number>(0);
  const speakingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const emotionRef = useRef<VoiceEmotion>(initialEmotion);
  const isMutedRef = useRef<boolean>(initialMuted);

  // Keep latest callback props in refs to avoid recreating adapter closures
  const callbacksRef = useRef({
    eventBus,
    sessionId,
    onTranscript,
    onEmotion,
    onLatency,
    onError,
  });

  useEffect(() => {
    callbacksRef.current = {
      eventBus,
      sessionId,
      onTranscript,
      onEmotion,
      onLatency,
      onError,
    };
  }, [eventBus, sessionId, onTranscript, onEmotion, onLatency, onError]);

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
    setAudioAmplitude(0);

    const adapter = adapterRef.current;
    adapterRef.current = null;
    if (adapter) {
      await adapter.disconnect();
    } else {
      setStatus("disconnected");
    }
  }, [clearSpeakingTimer]);

  const sendText = useCallback(async (text: string): Promise<void> => {
    const adapter = adapterRef.current;
    if (!adapter) {
      throw new Error("Voice session is not connected.");
    }
    await adapter.sendText(text);
  }, []);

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

  const teardownOnUnmount = useCallback(() => {
    connectSeqRef.current++;
    clearSpeakingTimer();
    const adapter = adapterRef.current;
    adapterRef.current = null;
    if (adapter) {
      void adapter.disconnect();
    }
  }, [clearSpeakingTimer]);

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
    isMuted,
    isSpeaking,
    emotion,
    avatarEmotion: voiceEmotionToAvatarEmotion(emotion),
    audioAmplitude,
    audioAmplitudeRef,
    latencyMs,
    transcript,
    error,
    connect,
    disconnect,
    sendText,
    setMuted,
    toggleMuted,
    clearTranscript,
  };
}
