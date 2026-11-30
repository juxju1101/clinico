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
  type VoiceConnectConfig,
  type VoiceEmotion,
  type VoiceEmotionEvent,
  type VoiceProvider,
  type VoiceStatus,
  type MicrophoneStatus,
  type VoiceTranscriptEvent,
  type VoiceTranscriptRetractEvent,
} from "./types";

const SPEAKING_THRESHOLD = 0.02;
const SPEAKING_RELEASE_MS = 180;
const AMPLITUDE_STATE_INTERVAL_MS = 33; // ~30fps React state updates
const AMPLITUDE_DELTA_THRESHOLD = 0.015;
const DEFAULT_SILENCE_NUDGE_PROMPT =
  "[System note: The clinician has been quiet for a moment. Stay in character and briefly prompt them or ask if they need anything else.]";

export const VOICE_TURN_WATCHDOG_STAGE1_MS = 2500;
export const VOICE_TURN_WATCHDOG_STAGE2_MS = 5000;

export interface VoiceTurnWatchdogOptions {
  turnId: string;
  clinicianText: string;
  stage1Ms?: number;
  stage2Ms?: number;
  canSendNudge: () => boolean;
  sendSystemNudge: (prompt: string) => Promise<boolean>;
  onFallbackReply: () => Promise<void>;
}

export interface VoiceTurnWatchdogHandle {
  readonly turnId: string;
  triggerEmptyTurnSignal: () => void;
  cancel: () => void;
}

export function createVoiceTurnWatchdog(
  options: VoiceTurnWatchdogOptions
): VoiceTurnWatchdogHandle {
  const stage1Ms = options.stage1Ms ?? VOICE_TURN_WATCHDOG_STAGE1_MS;
  const stage2Ms = options.stage2Ms ?? VOICE_TURN_WATCHDOG_STAGE2_MS;
  let cancelled = false;
  let stage1Triggered = false;
  let stage2Triggered = false;
  let stage1Timer: ReturnType<typeof setTimeout> | null = null;
  let stage2Timer: ReturnType<typeof setTimeout> | null = null;

  const clearTimers = () => {
    if (stage1Timer !== null) {
      clearTimeout(stage1Timer);
      stage1Timer = null;
    }
    if (stage2Timer !== null) {
      clearTimeout(stage2Timer);
      stage2Timer = null;
    }
  };

  const triggerStage2 = () => {
    if (cancelled || stage2Triggered) return;
    stage2Triggered = true;
    clearTimers();
    void options.onFallbackReply();
  };

  const triggerStage1 = () => {
    if (cancelled || stage1Triggered || stage2Triggered) return;
    stage1Triggered = true;
    if (stage1Timer !== null) {
      clearTimeout(stage1Timer);
      stage1Timer = null;
    }

    if (!options.canSendNudge()) {
      triggerStage2();
      return;
    }

    const nudgePrompt = `[System: The clinician just said: "${options.clinicianText}". Respond briefly and naturally in character right away.]`;
    void options
      .sendSystemNudge(nudgePrompt)
      .then((sent) => {
        if (!sent) {
          triggerStage2();
        }
      })
      .catch(() => {
        triggerStage2();
      });
  };

  stage1Timer = setTimeout(() => {
    stage1Timer = null;
    triggerStage1();
  }, stage1Ms);

  stage2Timer = setTimeout(() => {
    stage2Timer = null;
    triggerStage2();
  }, stage2Ms);

  return {
    turnId: options.turnId,
    triggerEmptyTurnSignal: () => {
      if (cancelled || stage2Triggered) return;
      if (!stage1Triggered) {
        triggerStage1();
      } else {
        triggerStage2();
      }
    },
    cancel: () => {
      cancelled = true;
      clearTimers();
    },
  };
}

function extractChatContextFromConfig(config: VoiceConnectConfig | null): {
  roleName: string;
  patientName: string;
  patientSummary: string;
  difficulty: number;
  systemPrompt?: string;
} {
  const rawPrompt = config?.systemPrompt?.trim() ?? "";
  const roleMatch = rawPrompt.match(/consulting a ([^.\n]+)/i);
  const nameMatch = rawPrompt.match(
    /You are (?:roleplaying as patient )?([^(\n,]+?)(?:\s*\(|,|\s+consulting|\s+a simulated)/i
  );
  const diffMatch = rawPrompt.match(/Difficulty(?:\s+level)?:\s*(\d+)\s*\/\s*10/i);
  const parsedDifficulty = diffMatch ? Number(diffMatch[1]) : 5;
  const difficulty =
    Number.isFinite(parsedDifficulty) && parsedDifficulty >= 1 && parsedDifficulty <= 10
      ? Math.round(parsedDifficulty)
      : 5;

  return {
    roleName: roleMatch?.[1]?.trim() || "Clinician",
    patientName: nameMatch?.[1]?.trim() || "Patient",
    patientSummary:
      rawPrompt.slice(0, 500) || "Active clinical patient consultation.",
    difficulty,
    ...(rawPrompt ? { systemPrompt: rawPrompt } : {}),
  };
}

function mapChatEmotionToVoiceEmotion(
  rawEmotion: string | undefined
): VoiceEmotion | null {
  switch (rawEmotion?.trim().toLowerCase()) {
    case "anxious":
      return "anxious";
    case "defensive":
      return "defensive";
    case "in_pain":
      return "in_pain";
    case "relieved":
      return "relieved";
    case "neutral":
    case "cooperative":
      return "calm";
    default:
      return null;
  }
}

export type VoiceAdapterFactory = (
  provider: VoiceProvider,
  callbacks?: VoiceAdapterCallbacks
) => VoiceAdapter;

export interface VoiceSessionControllerCallbacks extends VoiceAdapterCallbacks {
  onActiveVoiceChange?: (voice: string) => void;
}

/**
 * Coordinates Gemini Live voice connection lifecycle, transcript tracking,
 * and stale-attempt isolation.
 */
export class VoiceSessionController {
  private readonly adapterFactory: VoiceAdapterFactory;
  private readonly callbacks: VoiceSessionControllerCallbacks;

  private adapter: VoiceAdapter | null = null;
  private connectSeq = 0;
  private adapterSeq = 0;
  private manualDisconnect = false;

  private readonly _provider: VoiceProvider = "gemini";
  private _status: VoiceStatus = "idle";
  private _isMuted = false;
  private _isOutputMuted = false;

  private pendingConnectPromise: Promise<void> | null = null;
  private transcriptTurns: Array<{
    id: string;
    speaker: "student" | "patient";
    text: string;
  }> = [];

  constructor(
    callbacks: VoiceSessionControllerCallbacks = {},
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

  get activeAdapter(): VoiceAdapter | null {
    return this.adapter;
  }

  clearTranscriptHistory(): void {
    this.transcriptTurns = [];
  }

  recordExternalTranscript(evt: VoiceTranscriptEvent): void {
    this.recordTranscriptTurn(evt);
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

  async connect(config: VoiceConnectConfig): Promise<void> {
    const seq = ++this.connectSeq;
    this.manualDisconnect = false;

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

    this.setStatus("connecting");

    const connectFlow = (async () => {
      try {
        await this.connectAdapter(seq, config);
      } catch (err) {
        if (seq !== this.connectSeq || this.manualDisconnect) return;

        const connectError =
          err instanceof Error ? err : new Error("Voice connection failed.");
        this.setStatus("error");
        this.callbacks.onError?.(connectError);
        throw connectError;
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

  private async connectAdapter(
    seq: number,
    config: VoiceConnectConfig
  ): Promise<void> {
    const adapterToken = ++this.adapterSeq;
    const adapter = this.adapterFactory("gemini", {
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
        if (!this.manualDisconnect) {
          this.setStatus(nextStatus);
        }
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
  onTelemetryEvent?: (event: VoiceTelemetryEvent) => void;
  onNoiseMeter?: (snapshot: NoiseMeterSnapshot) => void;
  onError?: (error: Error) => void;
}

export interface UseVoiceSessionReturn {
  provider: VoiceProvider;
  activeVoice: string | null;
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
    onTelemetryEvent,
    onNoiseMeter,
    onError,
  } = options;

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

  const [activeVoice, setActiveVoice] = useState<string | null>(null);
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
  const controllerRef = useRef<VoiceSessionController | null>(null);
  const connectSeqRef = useRef<number>(0);
  const lastConnectConfigRef = useRef<VoiceConnectConfig | null>(null);
  const transcriptRef = useRef<VoiceTranscriptEvent[]>([]);
  const statusRef = useRef<VoiceStatus>("idle");
  const turnWatchdogRef = useRef<VoiceTurnWatchdogHandle | null>(null);
  const turnWatchdogAbortRef = useRef<AbortController | null>(null);
  const watchedFallbackTurnIdsRef = useRef<Set<string>>(new Set());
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

  const cancelTurnWatchdog = useCallback(() => {
    if (turnWatchdogRef.current) {
      turnWatchdogRef.current.cancel();
      turnWatchdogRef.current = null;
    }
    if (turnWatchdogAbortRef.current) {
      turnWatchdogAbortRef.current.abort();
      turnWatchdogAbortRef.current = null;
    }
  }, []);

  useEffect(() => {
    transcriptRef.current = transcript;
  }, [transcript]);

  const handleAmplitude = useCallback(
    (amplitude: number) => {
      const clamped = Math.max(0, Math.min(1, amplitude));
      audioAmplitudeRef.current = clamped;

      if (clamped > SPEAKING_THRESHOLD) {
        cancelTurnWatchdog();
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
    [cancelTurnWatchdog, clearSpeakingTimer]
  );

  const getOrCreateController = useCallback((): VoiceSessionController => {
    if (controllerRef.current) {
      return controllerRef.current;
    }

    const controller = new VoiceSessionController(
      {
        onActiveVoiceChange: (nextVoice) => {
          setActiveVoice(nextVoice);
        },
        onTranscriptRetract: (evt) => {
          if (
            evt.speaker === "student" &&
            turnWatchdogRef.current?.turnId === evt.id
          ) {
            cancelTurnWatchdog();
          }
          setTranscript((prev) => {
            const next = prev.filter((item) => item.id !== evt.id);
            transcriptRef.current = next;
            return next;
          });
          callbacksRef.current.onTranscriptRetract?.(evt);
        },
        onTranscript: (evt) => {
          let normalizedText = evt.text;
          if (evt.speaker === "student") {
            const filtered = filterUserTranscript(evt.text);
            if (!filtered.accepted) {
              if (turnWatchdogRef.current?.turnId === evt.id) {
                cancelTurnWatchdog();
              }
              setTranscript((prev) => {
                const next = prev.filter((item) => item.id !== evt.id);
                transcriptRef.current = next;
                return next;
              });
              return;
            }
            normalizedText = filtered.text;
          } else if (evt.speaker === "patient") {
            normalizedText = sanitizePatientOutput(evt.text);
          }

          if (isPlaceholderTranscriptText(normalizedText)) {
            if (
              evt.speaker === "student" &&
              turnWatchdogRef.current?.turnId === evt.id
            ) {
              cancelTurnWatchdog();
            }
            setTranscript((prev) => {
              const next = prev.filter((item) => item.id !== evt.id);
              transcriptRef.current = next;
              return next;
            });
            return;
          }

          const normalizedEvent: VoiceTranscriptEvent =
            normalizedText === evt.text
              ? evt
              : { ...evt, text: normalizedText };

          if (normalizedEvent.speaker === "student") {
            clearSilenceNudgeTimer();
            nudgedThisTurnRef.current = false;
            if (!normalizedEvent.isFinal && turnWatchdogRef.current) {
              cancelTurnWatchdog();
            }
          } else if (normalizedEvent.speaker === "patient") {
            cancelTurnWatchdog();
          }

          let nextTranscriptSnapshot: VoiceTranscriptEvent[] = [];
          setTranscript((prev) => {
            const idx = prev.findIndex((item) => item.id === normalizedEvent.id);
            if (idx === -1) {
              nextTranscriptSnapshot = [...prev, normalizedEvent];
            } else {
              const next = [...prev];
              next[idx] = normalizedEvent;
              nextTranscriptSnapshot = next;
            }
            transcriptRef.current = nextTranscriptSnapshot;
            return nextTranscriptSnapshot;
          });

          if (
            normalizedEvent.speaker === "student" &&
            normalizedEvent.isFinal &&
            !watchedFallbackTurnIdsRef.current.has(normalizedEvent.id) &&
            turnWatchdogRef.current?.turnId !== normalizedEvent.id &&
            (statusRef.current === "connected" ||
              statusRef.current === "reconnecting")
          ) {
            const watchedSeq = connectSeqRef.current;
            const turnId = normalizedEvent.id;
            const clinicianText = normalizedEvent.text;
            cancelTurnWatchdog();
            turnWatchdogRef.current = createVoiceTurnWatchdog({
              turnId,
              clinicianText,
              stage1Ms: VOICE_TURN_WATCHDOG_STAGE1_MS,
              stage2Ms: VOICE_TURN_WATCHDOG_STAGE2_MS,
              canSendNudge: () =>
                watchedSeq === connectSeqRef.current &&
                statusRef.current === "connected" &&
                Boolean(controllerRef.current),
              sendSystemNudge: async (prompt) => {
                if (
                  watchedSeq !== connectSeqRef.current ||
                  !controllerRef.current
                ) {
                  return false;
                }
                return controllerRef.current.sendSystemNudge(prompt);
              },
              onFallbackReply: async () => {
                if (
                  watchedSeq !== connectSeqRef.current ||
                  watchedFallbackTurnIdsRef.current.has(turnId)
                ) {
                  return;
                }
                const currentTranscript = transcriptRef.current;
                const turnIdx = currentTranscript.findIndex(
                  (t) => t.id === turnId
                );
                const alreadyReplied =
                  turnIdx >= 0 &&
                  currentTranscript
                    .slice(turnIdx + 1)
                    .some(
                      (t) =>
                        t.speaker === "patient" && t.text.trim().length > 0
                    );
                if (alreadyReplied || isSpeakingRef.current) {
                  return;
                }

                watchedFallbackTurnIdsRef.current.add(turnId);
                const abortController = new AbortController();
                turnWatchdogAbortRef.current = abortController;

                try {
                  const ctx = extractChatContextFromConfig(
                    lastConnectConfigRef.current
                  );
                  const historyMessages = currentTranscript
                    .filter((t) => t.isFinal && t.text.trim().length > 0)
                    .map((t) => ({
                      speaker: (t.speaker === "student"
                        ? "doctor"
                        : "patient") as "doctor" | "patient",
                      text: t.text.trim(),
                    }));
                  const lastDoctor = [...historyMessages]
                    .reverse()
                    .find((m) => m.speaker === "doctor")?.text;
                  const payloadMessages =
                    lastDoctor === clinicianText
                      ? historyMessages
                      : [
                          ...historyMessages,
                          { speaker: "doctor" as const, text: clinicianText },
                        ];

                  const res = await fetch("/api/patient/chat", {
                    method: "POST",
                    signal: abortController.signal,
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      roleName: ctx.roleName,
                      patientName: ctx.patientName,
                      patientSummary: ctx.patientSummary,
                      difficulty: ctx.difficulty,
                      stream: false,
                      ...(ctx.systemPrompt
                        ? { systemPrompt: ctx.systemPrompt }
                        : {}),
                      messages: payloadMessages,
                    }),
                  });

                  if (
                    !res.ok ||
                    abortController.signal.aborted ||
                    watchedSeq !== connectSeqRef.current
                  ) {
                    return;
                  }

                  const data = (await res.json()) as {
                    reply?: string;
                    emotion?: string;
                  };
                  const rawReply = data.reply?.trim();
                  if (
                    !rawReply ||
                    abortController.signal.aborted ||
                    watchedSeq !== connectSeqRef.current
                  ) {
                    return;
                  }

                  const safeReply = sanitizePatientOutput(rawReply);
                  if (isPlaceholderTranscriptText(safeReply)) {
                    return;
                  }

                  const latestTranscript = transcriptRef.current;
                  const latestIdx = latestTranscript.findIndex(
                    (t) => t.id === turnId
                  );
                  const repliedDuringFetch =
                    latestIdx >= 0 &&
                    latestTranscript
                      .slice(latestIdx + 1)
                      .some(
                        (t) =>
                          t.speaker === "patient" && t.text.trim().length > 0
                      );
                  if (repliedDuringFetch || isSpeakingRef.current) {
                    return;
                  }

                  const fallbackEvt: VoiceTranscriptEvent = {
                    id: `watchdog-${turnId}`,
                    speaker: "patient",
                    text: safeReply,
                    isFinal: true,
                    timestamp: Date.now(),
                    source: "text",
                  };

                  setTranscript((prev) => {
                    if (prev.some((item) => item.id === fallbackEvt.id)) {
                      return prev;
                    }
                    const next = [...prev, fallbackEvt];
                    transcriptRef.current = next;
                    return next;
                  });
                  controllerRef.current?.recordExternalTranscript(fallbackEvt);
                  callbacksRef.current.onTranscript?.(fallbackEvt);
                  callbacksRef.current.eventBus?.emit({
                    type: "TRANSCRIPT_UPDATE",
                    sessionId: callbacksRef.current.sessionId,
                    timestamp: fallbackEvt.timestamp,
                    payload: {
                      id: fallbackEvt.id,
                      speaker: fallbackEvt.speaker,
                      text: fallbackEvt.text,
                      isFinal: fallbackEvt.isFinal,
                      source: fallbackEvt.source,
                    },
                  });

                  const mappedEmotion = mapChatEmotionToVoiceEmotion(
                    data.emotion
                  );
                  if (mappedEmotion) {
                    const prevAvatarEmotion = voiceEmotionToAvatarEmotion(
                      emotionRef.current
                    );
                    const nextAvatarEmotion =
                      voiceEmotionToAvatarEmotion(mappedEmotion);
                    emotionRef.current = mappedEmotion;
                    setEmotion(mappedEmotion);
                    const emotionEvt: VoiceEmotionEvent = {
                      emotion: mappedEmotion,
                      timestamp: Date.now(),
                    };
                    callbacksRef.current.onEmotion?.(emotionEvt);
                    callbacksRef.current.eventBus?.emit({
                      type: "EMOTION_CHANGE",
                      sessionId: callbacksRef.current.sessionId,
                      timestamp: emotionEvt.timestamp,
                      payload: {
                        previousEmotion: prevAvatarEmotion,
                        currentEmotion: nextAvatarEmotion,
                        intensity: mappedEmotion === "calm" ? 0.3 : 0.75,
                      },
                    });
                  }
                } catch {
                  // Non-blocking fallback
                } finally {
                  if (turnWatchdogAbortRef.current === abortController) {
                    turnWatchdogAbortRef.current = null;
                  }
                  if (turnWatchdogRef.current?.turnId === turnId) {
                    turnWatchdogRef.current = null;
                  }
                }
              },
            });
          }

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
          if (evt.type === "turn_latency" && evt.meta?.emptyTurn === true) {
            turnWatchdogRef.current?.triggerEmptyTurnSignal();
          }
        },
        onMicrophoneStatusChange: (nextStatus) => {
          setMicrophoneStatus(nextStatus);
          if (nextStatus === "unavailable") {
            isMutedRef.current = true;
            setIsMuted(true);
          }
        },
        onStatusChange: (nextStatus) => {
          statusRef.current = nextStatus;
          setStatus(nextStatus);
          if (nextStatus !== "connected") setMicrophoneStatus(null);
          if (nextStatus === "disconnected" || nextStatus === "error") {
            cancelTurnWatchdog();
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
  }, [
    cancelTurnWatchdog,
    clearSilenceNudgeTimer,
    clearSpeakingTimer,
    customCreateAdapter,
    handleAmplitude,
  ]);

  const connect = useCallback(
    async (config: VoiceConnectConfig): Promise<void> => {
      const seq = ++connectSeqRef.current;
      lastConnectConfigRef.current = config;
      watchedFallbackTurnIdsRef.current.clear();
      cancelTurnWatchdog();
      setError(null);
      statusRef.current = "connecting";
      setStatus("connecting");

      const effectiveMuted = config.initialMuted ?? isMutedRef.current;
      isMutedRef.current = effectiveMuted;
      setIsMuted(effectiveMuted);

      const controller = getOrCreateController();

      try {
        await controller.connect({
          ...config,
          initialMuted: effectiveMuted,
          noiseProfile: config.noiseProfile ?? effectiveCalibrationProfile,
          echoGuard: config.echoGuard ?? echoGuardRef.current,
          gateBleedDuringPlayback: config.gateBleedDuringPlayback ?? true,
          isPatientSpeaking:
            config.isPatientSpeaking ?? (() => isSpeakingRef.current),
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
      cancelTurnWatchdog,
      effectiveCalibrationProfile,
      getOrCreateController,
    ]
  );

  const disconnect = useCallback(async (): Promise<void> => {
    connectSeqRef.current++;
    cancelTurnWatchdog();
    clearSpeakingTimer();
    setIsSpeaking(false);
    audioAmplitudeRef.current = 0;
    audioBandsRef.current = ZERO_AUDIO_BANDS;
    setAudioAmplitude(0);

    const controller = controllerRef.current;
    if (controller) {
      await controller.disconnect();
    } else {
      statusRef.current = "disconnected";
      setStatus("disconnected");
    }
  }, [cancelTurnWatchdog, clearSpeakingTimer]);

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
      cancelTurnWatchdog();
      nudgedThisTurnRef.current = false;
      await controller.sendText(text);
    },
    [cancelTurnWatchdog, clearSilenceNudgeTimer, clearSpeakingTimer]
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
    cancelTurnWatchdog();
    watchedFallbackTurnIdsRef.current.clear();
    transcriptRef.current = [];
    setTranscript([]);
    controllerRef.current?.clearTranscriptHistory();
  }, [cancelTurnWatchdog]);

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
    cancelTurnWatchdog();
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
  }, [cancelTurnWatchdog, clearSpeakingTimer, clearSilenceNudgeTimer]);

  useEffect(() => {
    return () => {
      teardownOnUnmount();
    };
  }, [teardownOnUnmount]);

  return {
    provider: "gemini",
    activeVoice,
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
