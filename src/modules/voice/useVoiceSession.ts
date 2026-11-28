"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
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
  CALIBRATION_UPDATED_EVENT,
  DEFAULT_CALIBRATION_PROFILE,
  calibrateNoiseFloor,
  clearCalibrationProfile,
  loadCalibrationProfile,
  type MicInputMode,
  type NoiseCalibrationProfile,
  type NoiseMeterSnapshot,
} from "./noiseCalibration";
import { sanitizePatientOutput } from "./outputSanitizer";
import { filterUserTranscript } from "./transcriptFilter";
import {
  VoiceTelemetryCollector,
  type VoiceTelemetryEvent,
  type VoiceTelemetrySnapshot,
} from "./telemetry";
import {
  isPlaceholderTranscriptText,
  voiceEmotionToAvatarEmotion,
  type VoiceAdapter,
  type VoiceAdapterCallbacks,
  type VoiceConfigResponse,
  type VoiceConnectConfig,
  type VoiceEmotion,
  type VoiceEmotionEvent,
  type VoiceHistoryTurn,
  type VoiceProvider,
  type VoiceProviderPreference,
  type VoiceStatus,
  type MicrophoneStatus,
  type VoiceTranscriptEvent,
  type VoiceTranscriptRetractEvent,
} from "./types";

const SPEAKING_THRESHOLD = 0.02;
const SPEAKING_RELEASE_MS = 180;
const AMPLITUDE_STATE_INTERVAL_MS = 33; // ~30fps React state updates
const AMPLITUDE_DELTA_THRESHOLD = 0.015;
const MAX_PRIMARY_RECONNECT_DROPS = 2;
const MAX_FAILOVER_HISTORY_TURNS = 20;
const DEFAULT_SILENCE_NUDGE_PROMPT =
  "[System note: The clinician has been quiet for a moment. Stay in character and briefly prompt them or ask if they need anything else.]";

export type VoiceAdapterFactory = (
  provider: VoiceProvider,
  callbacks?: VoiceAdapterCallbacks
) => VoiceAdapter;

export interface FailoverControllerCallbacks extends VoiceAdapterCallbacks {
  onProviderChange?: (provider: VoiceProvider) => void;
  onActiveVoiceChange?: (voice: string) => void;
  onFailover?: (nextProvider: VoiceProvider, reason: string) => void;
}

export function getFallbackProvider(primary: VoiceProvider): VoiceProvider {
  return primary === "gemini" ? "openai" : "gemini";
}

/**
 * Coordinates connection lifecycle, transcript context tracking, and automatic
 * primary -> fallback provider failover when `preference === "auto"`.
 */
export class FailoverVoiceController {
  private readonly adapterFactory: VoiceAdapterFactory;
  private readonly callbacks: FailoverControllerCallbacks;

  private adapter: VoiceAdapter | null = null;
  private connectSeq = 0;
  private adapterSeq = 0;
  private manualDisconnect = false;
  private isConnectingInitial = false;
  private isFailingOver = false;
  private hasFailedOver = false;
  private reconnectDrops = 0;
  private sawReconnectTelemetryForCurrentDrop = false;

  private _provider: VoiceProvider = "gemini";
  private _status: VoiceStatus = "idle";
  private _isMuted = false;
  private _isOutputMuted = false;
  private _failoverCount = 0;
  private _lastFailoverReason: string | null = null;

  private lastConfig: VoiceConnectConfig | null = null;
  private currentPreference: VoiceProviderPreference = "auto";
  private canFailoverToFallback = true;
  private pendingConnectPromise: Promise<void> | null = null;
  private transcriptTurns: Array<{
    id: string;
    speaker: "student" | "patient";
    text: string;
  }> = [];

  constructor(
    callbacks: FailoverControllerCallbacks = {},
    adapterFactory: VoiceAdapterFactory = createVoiceAdapter
  ) {
    this.callbacks = callbacks;
    this.adapterFactory = adapterFactory;
  }

  get provider(): VoiceProvider {
    return this._provider;
  }

  get status(): VoiceStatus {
    return this._status;
  }

  get isMuted(): boolean {
    return this._isMuted;
  }

  get isOutputMuted(): boolean {
    return this._isOutputMuted;
  }

  get activeVoice(): string | undefined {
    return this.adapter?.activeVoice;
  }

  get failoverCount(): number {
    return this._failoverCount;
  }

  get lastFailoverReason(): string | null {
    return this._lastFailoverReason;
  }

  get activeAdapter(): VoiceAdapter | null {
    return this.adapter;
  }

  clearTranscriptHistory(): void {
    this.transcriptTurns = [];
  }

  private setProvider(next: VoiceProvider): void {
    if (this._provider === next) return;
    this._provider = next;
    this.callbacks.onProviderChange?.(next);
  }

  private setStatus(next: VoiceStatus): void {
    if (this._status === next) return;
    this._status = next;
    this.callbacks.onStatusChange?.(next);
  }

  private recordTranscriptTurn(evt: VoiceTranscriptEvent): void {
    const trimmed = evt.text.trim();
    if (isPlaceholderTranscriptText(trimmed)) return;
    const idx = this.transcriptTurns.findIndex((t) => t.id === evt.id);
    if (idx === -1) {
      this.transcriptTurns.push({
        id: evt.id,
        speaker: evt.speaker,
        text: trimmed,
      });
    } else {
      this.transcriptTurns[idx] = {
        id: evt.id,
        speaker: evt.speaker,
        text: trimmed,
      };
    }
  }

  private buildHistoryTurns(): VoiceHistoryTurn[] {
    return this.transcriptTurns
      .slice(-MAX_FAILOVER_HISTORY_TURNS)
      .map(({ speaker, text }) => ({ speaker, text }));
  }

  async connect(
    config: VoiceConnectConfig,
    options: {
      preference: VoiceProviderPreference;
      primaryProvider?: VoiceProvider;
      availableProviders?: { gemini: boolean; openai: boolean };
      configLoaded?: boolean;
    }
  ): Promise<void> {
    const seq = ++this.connectSeq;
    this.manualDisconnect = false;
    this.isFailingOver = false;
    this.hasFailedOver = false;
    this.reconnectDrops = 0;
    this.sawReconnectTelemetryForCurrentDrop = false;
    this.lastConfig = config;
    this.currentPreference = options.preference;

    if (typeof config.initialMuted === "boolean") {
      this._isMuted = config.initialMuted;
    }

    if (config.historyTurns && config.historyTurns.length > 0) {
      this.transcriptTurns = config.historyTurns.map((t, idx) => ({
        id: `seed-${idx}-${Date.now()}`,
        speaker: t.speaker,
        text: t.text,
      }));
    }

    await this.teardownActiveAdapter();
    if (seq !== this.connectSeq || this.manualDisconnect) return;

    const primary: VoiceProvider =
      options.preference === "auto"
        ? options.primaryProvider ?? "gemini"
        : options.preference;

    const fallback = getFallbackProvider(primary);
    this.canFailoverToFallback =
      options.preference === "auto" &&
      (!options.configLoaded ||
        !options.availableProviders ||
        options.availableProviders[fallback]);

    this.setProvider(primary);
    this.setStatus("connecting");
    this.isConnectingInitial = true;

    const connectFlow = (async () => {
      try {
        await this.connectWithProvider(seq, primary, config);
      } catch (err) {
        this.isConnectingInitial = false;
        if (seq !== this.connectSeq || this.manualDisconnect) return;

        const primaryError =
          err instanceof Error ? err : new Error("Voice connection failed.");

        if (this.canFailoverToFallback && !this.hasFailedOver) {
          const reason = `Primary ${primary} connection failed: ${primaryError.message}`;
          await this.executeFailover(seq, fallback, reason);
          return;
        }

        this.setStatus("error");
        this.callbacks.onError?.(primaryError);
        throw primaryError;
      } finally {
        this.isConnectingInitial = false;
      }
    })();

    this.pendingConnectPromise = connectFlow;
    try {
      await connectFlow;
    } finally {
      if (this.pendingConnectPromise === connectFlow) {
        this.pendingConnectPromise = null;
      }
    }
  }

  private async connectWithProvider(
    seq: number,
    targetProvider: VoiceProvider,
    config: VoiceConnectConfig
  ): Promise<void> {
    const adapterToken = ++this.adapterSeq;
    const adapter = this.adapterFactory(targetProvider, {
      onTranscript: (evt) => {
        if (seq !== this.connectSeq || adapterToken !== this.adapterSeq) return;
        this.recordTranscriptTurn(evt);
        this.callbacks.onTranscript?.(evt);
      },
      onTranscriptRetract: (evt) => {
        if (seq !== this.connectSeq || adapterToken !== this.adapterSeq) return;
        this.transcriptTurns = this.transcriptTurns.filter(
          (t) => t.id !== evt.id
        );
        this.callbacks.onTranscriptRetract?.(evt);
      },
      onEmotion: (evt) => {
        if (seq !== this.connectSeq || adapterToken !== this.adapterSeq) return;
        this.callbacks.onEmotion?.(evt);
      },
      onAudioAmplitude: (amp) => {
        if (seq !== this.connectSeq || adapterToken !== this.adapterSeq) return;
        this.callbacks.onAudioAmplitude?.(amp);
      },
      onAudioBands: (bands) => {
        if (seq !== this.connectSeq || adapterToken !== this.adapterSeq) return;
        this.callbacks.onAudioBands?.(bands);
      },
      onLatency: (ms) => {
        if (seq !== this.connectSeq || adapterToken !== this.adapterSeq) return;
        this.callbacks.onLatency?.(ms);
      },
      onTelemetryEvent: (evt) => {
        if (seq !== this.connectSeq || adapterToken !== this.adapterSeq) return;
        this.callbacks.onTelemetryEvent?.(evt);
        if (evt.type === "reconnect_start") {
          this.handleReconnectStartTelemetry(seq);
        }
      },
      onMicrophoneStatusChange: (status) => {
        if (seq !== this.connectSeq || adapterToken !== this.adapterSeq) return;
        if (status === "unavailable") this._isMuted = true;
        this.callbacks.onMicrophoneStatusChange?.(status);
      },
      onStatusChange: (nextStatus) => {
        if (seq !== this.connectSeq || adapterToken !== this.adapterSeq) return;
        if (nextStatus === "connected" && adapter.activeVoice) {
          this.callbacks.onActiveVoiceChange?.(adapter.activeVoice);
        }
        this.handleAdapterStatusChange(seq, nextStatus);
      },
      onError: (err) => {
        if (seq !== this.connectSeq || adapterToken !== this.adapterSeq) return;
        this.callbacks.onError?.(err);
      },
    });

    this.adapter = adapter;
    adapter.setOutputMuted?.(this._isOutputMuted);

    await adapter.connect({
      ...config,
      initialMuted: this._isMuted,
    });
    if (
      seq === this.connectSeq &&
      adapterToken === this.adapterSeq &&
      adapter.activeVoice
    ) {
      this.callbacks.onActiveVoiceChange?.(adapter.activeVoice);
    }
  }

  private handleReconnectStartTelemetry(seq: number): void {
    if (seq !== this.connectSeq || this.manualDisconnect || this.isFailingOver) {
      return;
    }

    const shouldAttemptFailover =
      !this.isConnectingInitial &&
      this.currentPreference === "auto" &&
      this.canFailoverToFallback &&
      !this.hasFailedOver;

    if (!shouldAttemptFailover) {
      return;
    }

    this.reconnectDrops += 1;
    this.sawReconnectTelemetryForCurrentDrop = true;
    if (this.reconnectDrops >= MAX_PRIMARY_RECONNECT_DROPS) {
      const fallback = getFallbackProvider(this._provider);
      void this.executeFailover(
        seq,
        fallback,
        `Primary ${this._provider} dropped repeatedly (${this.reconnectDrops} reconnects)`
      ).catch(() => {});
      return;
    }
    this.setStatus("reconnecting");
  }

  private handleAdapterStatusChange(
    seq: number,
    nextStatus: VoiceStatus
  ): void {
    if (this.manualDisconnect) {
      return;
    }

    if (nextStatus === "connected") {
      this.reconnectDrops = 0;
      this.sawReconnectTelemetryForCurrentDrop = false;
      this.setStatus("connected");
      return;
    }

    if (this.isFailingOver) {
      return;
    }

    const shouldAttemptFailover =
      !this.isConnectingInitial &&
      this.currentPreference === "auto" &&
      this.canFailoverToFallback &&
      !this.hasFailedOver;

    if (nextStatus === "reconnecting" && shouldAttemptFailover) {
      if (this.sawReconnectTelemetryForCurrentDrop) {
        this.sawReconnectTelemetryForCurrentDrop = false;
        this.setStatus("reconnecting");
        return;
      }
      this.reconnectDrops += 1;
      if (this.reconnectDrops >= MAX_PRIMARY_RECONNECT_DROPS) {
        const fallback = getFallbackProvider(this._provider);
        void this.executeFailover(
          seq,
          fallback,
          `Primary ${this._provider} dropped repeatedly (${this.reconnectDrops} reconnects)`
        ).catch(() => {});
        return;
      }
      this.setStatus("reconnecting");
      return;
    }

    if (
      (nextStatus === "error" ||
        (nextStatus === "disconnected" &&
          (this._status === "connected" || this._status === "reconnecting"))) &&
      shouldAttemptFailover
    ) {
      const fallback = getFallbackProvider(this._provider);
      void this.executeFailover(
        seq,
        fallback,
        `Primary ${this._provider} session ended (${nextStatus})`
      ).catch(() => {});
      return;
    }

    this.setStatus(nextStatus);
  }

  private async executeFailover(
    seq: number,
    fallbackProvider: VoiceProvider,
    reason: string
  ): Promise<void> {
    if (
      seq !== this.connectSeq ||
      this.manualDisconnect ||
      this.isFailingOver ||
      this.hasFailedOver ||
      !this.lastConfig
    ) {
      return;
    }

    this.isFailingOver = true;
    this.hasFailedOver = true;
    this.reconnectDrops = 0;
    this.sawReconnectTelemetryForCurrentDrop = false;
    this._failoverCount += 1;
    this._lastFailoverReason = reason;

    const previousProvider = this._provider;
    const previousVoice = this.adapter?.activeVoice ?? null;

    this.setStatus("reconnecting");
    this.callbacks.onFailover?.(fallbackProvider, reason);
    this.callbacks.onTelemetryEvent?.({
      type: "provider_failover",
      provider: fallbackProvider,
      message: `Failing over from ${previousProvider} to ${fallbackProvider}: ${reason}`,
      meta: {
        fromProvider: previousProvider,
        toProvider: fallbackProvider,
        previousVoice,
        reason,
      },
    });

    await this.teardownActiveAdapter();
    if (seq !== this.connectSeq || this.manualDisconnect) {
      this.isFailingOver = false;
      return;
    }

    const historyTurns = this.buildHistoryTurns();
    this.setProvider(fallbackProvider);

    try {
      await this.connectWithProvider(seq, fallbackProvider, {
        ...this.lastConfig,
        historyTurns:
          historyTurns.length > 0 ? historyTurns : this.lastConfig.historyTurns,
      });
      if (seq === this.connectSeq && !this.manualDisconnect) {
        const nextVoice = this.adapter?.activeVoice ?? null;
        if (nextVoice && nextVoice !== previousVoice) {
          this.callbacks.onTelemetryEvent?.({
            type: "provider_failover",
            provider: fallbackProvider,
            message: `Voice changed on failover (${previousVoice ?? "unknown"} -> ${nextVoice})`,
            meta: {
              fromProvider: previousProvider,
              toProvider: fallbackProvider,
              previousVoice,
              nextVoice,
              voiceChanged: true,
            },
          });
        }
      }
    } catch (err) {
      if (seq === this.connectSeq && !this.manualDisconnect) {
        const errorObj =
          err instanceof Error
            ? err
            : new Error(`Failover to ${fallbackProvider} failed.`);
        this.setStatus("error");
        this.callbacks.onError?.(errorObj);
        throw errorObj;
      }
    } finally {
      this.isFailingOver = false;
    }
  }

  private async teardownActiveAdapter(): Promise<void> {
    this.adapterSeq++;
    const prev = this.adapter;
    this.adapter = null;
    if (prev) {
      await prev.disconnect().catch(() => {});
    }
  }

  async disconnect(): Promise<void> {
    this.connectSeq++;
    this.manualDisconnect = true;
    this.isFailingOver = false;
    await this.teardownActiveAdapter();
    this.setStatus("disconnected");
  }

  async sendText(text: string): Promise<void> {
    if (!this.adapter && this.pendingConnectPromise) {
      await this.pendingConnectPromise.catch(() => {});
    }
    if (!this.adapter) {
      throw new Error("Voice session is not connected.");
    }
    await this.adapter.sendText(text);
  }

  async sendSystemNudge(prompt: string): Promise<boolean> {
    if (
      this._status !== "connected" ||
      !this.adapter ||
      this.adapter.status !== "connected" ||
      !this.adapter.sendSystemNudge ||
      !prompt.trim()
    ) {
      return false;
    }
    await this.adapter.sendSystemNudge(prompt);
    return true;
  }

  setMuted(muted: boolean): void {
    this._isMuted = muted;
    this.adapter?.setMuted(muted);
  }

  setOutputMuted(muted: boolean): void {
    this._isOutputMuted = muted;
    this.adapter?.setOutputMuted?.(muted);
  }

  resumeOutputAudio(): void {
    this.adapter?.resumeOutputAudio?.();
  }

  interruptPlayback(source?: string): void {
    this.adapter?.interruptPlayback?.(source);
  }
}

export interface UseVoiceSessionOptions {
  provider?: VoiceProviderPreference;
  providerOverride?: VoiceProviderPreference;
  createAdapter?: VoiceAdapterFactory;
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
  telemetry?: VoiceTelemetryCollector;
  onTranscript?: (event: VoiceTranscriptEvent) => void;
  onTranscriptRetract?: (event: VoiceTranscriptRetractEvent) => void;
  onEmotion?: (event: VoiceEmotionEvent) => void;
  onLatency?: (latencyMs: number) => void;
  onFailover?: (nextProvider: VoiceProvider, reason: string) => void;
  onTelemetryEvent?: (event: VoiceTelemetryEvent) => void;
  onNoiseMeter?: (snapshot: NoiseMeterSnapshot) => void;
  onError?: (error: Error) => void;
}

export interface UseVoiceSessionReturn {
  provider: VoiceProvider;
  activeVoice: string | null;
  availableProviders: { gemini: boolean; openai: boolean };
  status: VoiceStatus;
  microphoneStatus: MicrophoneStatus | null;
  isConnected: boolean;
  isConnecting: boolean;
  isReconnecting: boolean;
  isMuted: boolean;
  isOutputMuted: boolean;
  micMode: MicInputMode;
  isPttActive: boolean;
  isSpeaking: boolean;
  emotion: VoiceEmotion;
  avatarEmotion: EmotionState;
  audioAmplitude: number;
  audioAmplitudeRef: React.RefObject<number>;
  audioBandsRef: React.RefObject<AudioVisemeBands>;
  latencyMs: number | null;
  failoverCount: number;
  lastFailoverReason: string | null;
  transcript: VoiceTranscriptEvent[];
  error: string | null;
  telemetry: VoiceTelemetrySnapshot;
  telemetryCollector: VoiceTelemetryCollector;
  resetTelemetry: () => void;
  calibrationProfile: NoiseCalibrationProfile;
  isCalibrating: boolean;
  calibrationProgress: number;
  noiseMeter: NoiseMeterSnapshot;
  echoGuardActive: boolean;
  rejectedBleedBursts: number;
  connect: (config: VoiceConnectConfig) => Promise<void>;
  disconnect: () => Promise<void>;
  sendText: (text: string) => Promise<void>;
  sendSystemNudge: (instruction: string) => Promise<boolean>;
  setMuted: (muted: boolean) => void;
  setOutputMuted: (muted: boolean) => void;
  resumeOutputAudio: () => void;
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
    provider: requestedProvider,
    providerOverride,
    createAdapter: customCreateAdapter,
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
    telemetry: externalTelemetry,
    onTranscript,
    onTranscriptRetract,
    onEmotion,
    onLatency,
    onFailover,
    onTelemetryEvent,
    onNoiseMeter,
    onError,
  } = options;

  const preference: VoiceProviderPreference =
    providerOverride ?? requestedProvider ?? "auto";
  const isExplicitProvider = preference !== "auto";

  const [ownedTelemetry] = useState<VoiceTelemetryCollector>(
    () => new VoiceTelemetryCollector({ sessionId })
  );
  const telemetryCollector = externalTelemetry ?? ownedTelemetry;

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

  const resolvedInitialMicMode: MicInputMode =
    initialMicMode ??
    (initialMuted ? "muted" : enableSpacebarPtt ? "push_to_talk" : "open_mic");
  const resolvedInitialMuted =
    initialMicMode !== undefined ? initialMicMode !== "open_mic" : initialMuted;

  const [provider, setProvider] = useState<VoiceProvider>(
    isExplicitProvider ? preference : "gemini"
  );
  const [activeVoice, setActiveVoice] = useState<string | null>(null);
  const [availableProviders, setAvailableProviders] = useState({
    gemini: false,
    openai: false,
  });
  const [status, setStatus] = useState<VoiceStatus>("idle");
  const [microphoneStatus, setMicrophoneStatus] = useState<MicrophoneStatus | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(resolvedInitialMuted);
  const [isOutputMuted, setIsOutputMuted] = useState<boolean>(false);
  const [micMode, setMicModeState] = useState<MicInputMode>(
    resolvedInitialMicMode
  );
  const [isPttActive, setIsPttActive] = useState<boolean>(false);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [emotion, setEmotion] = useState<VoiceEmotion>(initialEmotion);
  const [audioAmplitude, setAudioAmplitude] = useState<number>(0);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [failoverCount, setFailoverCount] = useState<number>(0);
  const [lastFailoverReason, setLastFailoverReason] = useState<string | null>(
    null
  );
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
  const controllerRef = useRef<FailoverVoiceController | null>(null);
  const connectSeqRef = useRef<number>(0);
  const configLoadedRef = useRef<boolean>(isExplicitProvider);
  const availableProvidersRef = useRef(availableProviders);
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
  const isOutputMutedRef = useRef<boolean>(false);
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
    telemetryCollector,
    onTranscript,
    onTranscriptRetract,
    onEmotion,
    onLatency,
    onFailover,
    onTelemetryEvent,
    onNoiseMeter,
    onError,
  });

  useEffect(() => {
    callbacksRef.current = {
      eventBus,
      sessionId,
      telemetryCollector,
      onTranscript,
      onTranscriptRetract,
      onEmotion,
      onLatency,
      onFailover,
      onTelemetryEvent,
      onNoiseMeter,
      onError,
    };
  }, [
    eventBus,
    sessionId,
    telemetryCollector,
    onTranscript,
    onTranscriptRetract,
    onEmotion,
    onLatency,
    onFailover,
    onTelemetryEvent,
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
    const handleCalibrationUpdated = (event: Event) => {
      const updated = (event as CustomEvent<NoiseCalibrationProfile>).detail;
      if (updated && typeof updated.vadThresholdRms === "number") {
        setCalibrationProfile(updated);
        echoGuardRef.current.updateProfile(updated);
        echoGuardRef.current.reset();
        noiseMonitorRef.current?.updateProfile(updated);
      }
    };

    if (typeof window !== "undefined") {
      window.addEventListener(
        CALIBRATION_UPDATED_EVENT,
        handleCalibrationUpdated
      );
    }

    return () => {
      cancelled = true;
      if (typeof window !== "undefined") {
        window.removeEventListener(
          CALIBRATION_UPDATED_EVENT,
          handleCalibrationUpdated
        );
      }
    };
  }, [noiseProfile]);

  const effectiveCalibrationProfile = noiseProfile ?? calibrationProfile;

  const effectiveProvider = isExplicitProvider ? preference : provider;

  const fetchVoiceConfig = useCallback(async (): Promise<VoiceConfigResponse | null> => {
    if (isExplicitProvider) {
      configLoadedRef.current = true;
      return null;
    }

    const res = await fetch("/api/voice/config", { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`Failed to load voice config (HTTP ${res.status}).`);
    }

    const data = (await res.json()) as VoiceConfigResponse;
    setProvider(data.provider);
    setAvailableProviders(data.availableProviders);
    availableProvidersRef.current = data.availableProviders;
    configLoadedRef.current = true;
    return data;
  }, [isExplicitProvider]);

  useEffect(() => {
    if (isExplicitProvider) {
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
        availableProvidersRef.current = data.availableProviders;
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
  }, [isExplicitProvider]);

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
          (clamped === 0 && prev !== 0) ||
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

  const getOrCreateController = useCallback((): FailoverVoiceController => {
    if (controllerRef.current) {
      return controllerRef.current;
    }

    const controller = new FailoverVoiceController(
      {
        onProviderChange: (nextProvider) => {
          setProvider(nextProvider);
        },
        onActiveVoiceChange: (nextVoice) => {
          setActiveVoice(nextVoice);
        },
        onFailover: (nextProvider, reason) => {
          setFailoverCount((c) => c + 1);
          setLastFailoverReason(reason);
          setError(null);
          callbacksRef.current.onFailover?.(nextProvider, reason);
        },
        onTranscriptRetract: (evt) => {
          setTranscript((prev) => prev.filter((item) => item.id !== evt.id));
          callbacksRef.current.onTranscriptRetract?.(evt);
        },
        onTranscript: (evt) => {
          let normalizedText = evt.text;
          if (evt.speaker === "student") {
            const filtered = filterUserTranscript(evt.text);
            if (!filtered.accepted) {
              setTranscript((prev) => prev.filter((item) => item.id !== evt.id));
              return;
            }
            normalizedText = filtered.text;
          } else if (evt.speaker === "patient") {
            normalizedText = sanitizePatientOutput(evt.text);
          }

          if (isPlaceholderTranscriptText(normalizedText)) {
            setTranscript((prev) => prev.filter((item) => item.id !== evt.id));
            return;
          }

          const normalizedEvent: VoiceTranscriptEvent =
            normalizedText === evt.text
              ? evt
              : { ...evt, text: normalizedText };

          if (normalizedEvent.speaker === "student") {
            clearSilenceNudgeTimer();
            nudgedThisTurnRef.current = false;
          }
          setTranscript((prev) => {
            const idx = prev.findIndex((item) => item.id === normalizedEvent.id);
            if (idx === -1) {
              return [...prev, normalizedEvent];
            }
            const next = [...prev];
            next[idx] = normalizedEvent;
            return next;
          });

          callbacksRef.current.onTranscript?.(normalizedEvent);
          callbacksRef.current.eventBus?.emit({
            type: "TRANSCRIPT_UPDATE",
            sessionId: callbacksRef.current.sessionId,
            timestamp: normalizedEvent.timestamp,
            payload: {
              id: normalizedEvent.id,
              speaker: normalizedEvent.speaker,
              text: normalizedEvent.text,
              isFinal: normalizedEvent.isFinal,
              source: normalizedEvent.source,
            },
          });
        },
        onEmotion: (evt) => {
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
          handleAmplitude(amp);
        },
        onAudioBands: (bands) => {
          audioBandsRef.current = bands;
        },
        onLatency: (ms) => {
          setLatencyMs(ms);
          callbacksRef.current.onLatency?.(ms);
        },
        onTelemetryEvent: (evt) => {
          const recorded = callbacksRef.current.telemetryCollector.record(evt);
          callbacksRef.current.onTelemetryEvent?.(recorded);
        },
        onMicrophoneStatusChange: (nextStatus) => {
          setMicrophoneStatus(nextStatus);
          if (nextStatus === "unavailable") {
            isMutedRef.current = true;
            setIsMuted(true);
          }
        },
        onStatusChange: (nextStatus) => {
          setStatus(nextStatus);
          if (nextStatus !== "connected") setMicrophoneStatus(null);
          if (nextStatus === "disconnected" || nextStatus === "error") {
            clearSpeakingTimer();
            setIsSpeaking(false);
            audioAmplitudeRef.current = 0;
            audioBandsRef.current = ZERO_AUDIO_BANDS;
            setAudioAmplitude(0);
          }
        },
        onError: (err) => {
          setError(err.message);
          callbacksRef.current.onError?.(err);
        },
      },
      customCreateAdapter ?? createVoiceAdapter
    );

    controller.setOutputMuted(isOutputMutedRef.current);
    controllerRef.current = controller;
    return controller;
  }, [clearSilenceNudgeTimer, clearSpeakingTimer, customCreateAdapter, handleAmplitude]);

  const connect = useCallback(
    async (config: VoiceConnectConfig): Promise<void> => {
      const seq = ++connectSeqRef.current;
      setError(null);
      setStatus("connecting");

      let primaryProvider: VoiceProvider = isExplicitProvider
        ? preference
        : provider;

      if (!isExplicitProvider && !configLoadedRef.current) {
        try {
          const cfg = await fetchVoiceConfig();
          if (cfg) {
            primaryProvider = cfg.provider;
          }
        } catch {
          // In auto mode, continue with default primary ("gemini") -> fallback ("openai")
          primaryProvider = "gemini";
        }
      }

      if (seq !== connectSeqRef.current) return;

      const effectiveMuted = config.initialMuted ?? isMutedRef.current;
      isMutedRef.current = effectiveMuted;
      setIsMuted(effectiveMuted);

      const controller = getOrCreateController();

      try {
        await controller.connect(
          {
            ...config,
            initialMuted: effectiveMuted,
            noiseProfile: config.noiseProfile ?? effectiveCalibrationProfile,
            echoGuard: config.echoGuard ?? echoGuardRef.current,
            gateBleedDuringPlayback: config.gateBleedDuringPlayback ?? true,
            isPatientSpeaking:
              config.isPatientSpeaking ?? (() => isSpeakingRef.current),
          },
          {
            preference,
            primaryProvider,
            availableProviders: availableProvidersRef.current,
            configLoaded: configLoadedRef.current,
          }
        );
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
      effectiveCalibrationProfile,
      fetchVoiceConfig,
      getOrCreateController,
      isExplicitProvider,
      preference,
      provider,
    ]
  );

  const disconnect = useCallback(async (): Promise<void> => {
    connectSeqRef.current++;
    clearSpeakingTimer();
    setIsSpeaking(false);
    audioAmplitudeRef.current = 0;
    audioBandsRef.current = ZERO_AUDIO_BANDS;
    setAudioAmplitude(0);

    const controller = controllerRef.current;
    if (controller) {
      await controller.disconnect();
    } else {
      setStatus("disconnected");
    }
  }, [clearSpeakingTimer]);

  const sendText = useCallback(
    async (text: string): Promise<void> => {
      const controller = controllerRef.current;
      if (!controller) {
        throw new Error("Voice session is not connected.");
      }
      clearSpeakingTimer();
      isSpeakingRef.current = false;
      setIsSpeaking(false);
      clearSilenceNudgeTimer();
      nudgedThisTurnRef.current = false;
      await controller.sendText(text);
    },
    [clearSilenceNudgeTimer, clearSpeakingTimer]
  );

  const sendSystemNudge = useCallback(
    async (instruction: string): Promise<boolean> => {
      const controller = controllerRef.current;
      if (!controller) {
        return false;
      }
      return controller.sendSystemNudge(instruction);
    },
    []
  );

  const setMuted = useCallback((muted: boolean): void => {
    isMutedRef.current = muted;
    setIsMuted(muted);
    controllerRef.current?.setMuted(muted);
  }, []);

  const setOutputMuted = useCallback((muted: boolean): void => {
    isOutputMutedRef.current = muted;
    setIsOutputMuted(muted);
    controllerRef.current?.setOutputMuted(muted);
  }, []);

  const resumeOutputAudio = useCallback((): void => {
    controllerRef.current?.resumeOutputAudio();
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
    controllerRef.current?.clearTranscriptHistory();
  }, []);

  const resetTelemetry = useCallback((): void => {
    telemetryCollector.reset();
  }, [telemetryCollector]);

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
      // Zero-delay Spacebar Push-to-Talk barge-in: immediately stop playback
      // and clear speaking state so mic frames flow without echo-guard delay.
      if (isSpeakingRef.current) {
        clearSpeakingTimer();
        isSpeakingRef.current = false;
        setIsSpeaking(false);
        audioAmplitudeRef.current = 0;
        audioBandsRef.current = ZERO_AUDIO_BANDS;
        setAudioAmplitude(0);
      }
      controllerRef.current?.interruptPlayback("spacebar_ptt");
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
  }, [pttEnabled, status, setMuted, clearSilenceNudgeTimer, clearSpeakingTimer]);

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
        void controllerRef.current
          ?.sendSystemNudge(silenceNudgePrompt)
          .catch(() => {});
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
    const controller = controllerRef.current;
    controllerRef.current = null;
    if (controller) {
      void controller.disconnect();
    }
  }, [clearSpeakingTimer, clearSilenceNudgeTimer]);

  useEffect(() => {
    return () => {
      teardownOnUnmount();
    };
  }, [teardownOnUnmount]);

  return {
    provider: effectiveProvider,
    activeVoice,
    availableProviders,
    status,
    microphoneStatus,
    isConnected: status === "connected",
    isConnecting: status === "connecting",
    isReconnecting: status === "reconnecting",
    isMuted,
    isOutputMuted,
    micMode,
    isPttActive: status === "connected" && isPttActive,
    isSpeaking,
    emotion,
    avatarEmotion: voiceEmotionToAvatarEmotion(emotion),
    audioAmplitude,
    audioAmplitudeRef,
    audioBandsRef,
    latencyMs,
    failoverCount,
    lastFailoverReason,
    transcript,
    error,
    telemetry,
    telemetryCollector,
    resetTelemetry,
    calibrationProfile: effectiveCalibrationProfile,
    isCalibrating,
    calibrationProgress,
    noiseMeter,
    echoGuardActive: isSpeaking || noiseMeter.echoGuardActive,
    rejectedBleedBursts: noiseMeter.rejectedBursts,
    connect,
    disconnect,
    sendText,
    sendSystemNudge,
    setMuted,
    setOutputMuted,
    resumeOutputAudio,
    setMicMode,
    toggleMuted,
    calibrateRoomNoise,
    resetCalibration,
    clearTranscript,
  };
}
