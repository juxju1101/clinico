import {
  Behavior,
  EndSensitivity,
  FunctionResponseScheduling,
  GoogleGenAI,
  Modality,
  StartSensitivity,
  Type,
  type FunctionResponse,
  type LiveServerMessage,
  type Session,
} from "@google/genai";
import {
  MicrophoneCapture,
  PcmAudioPlayer,
  TARGET_INPUT_SAMPLE_RATE,
  ZERO_AUDIO_BANDS,
  parsePcmSampleRate,
} from "./audioIO";
import {
  activatePlayAndRecordAudioSession,
  activatePlaybackAudioSession,
  isMobileBrowser,
  restorePlaybackAudioSession,
} from "./mobileAudioRouting";
import { sanitizePatientOutput } from "./outputSanitizer";
import { filterUserTranscript } from "./transcriptFilter";
import {
  DEFAULT_GEMINI_LIVE_MODEL,
  FALLBACK_GEMINI_LIVE_MODEL,
  SET_EMOTION_TOOL_DESCRIPTION,
  SET_EMOTION_TOOL_NAME,
  VOICE_EMOTIONS,
  enrichSystemPromptWithEmotionTool,
  enrichSystemPromptWithHistory,
  isCuratedGeminiVoiceName,
  isPlaceholderTranscriptText,
  isVoiceEmotion,
  resolveCuratedVoiceForPersona,
  resolveGeminiVoiceName,
  type CuratedGeminiVoiceName,
  type VoiceAdapter,
  type VoiceAdapterCallbacks,
  type VoiceConnectConfig,
  type VoiceHistoryTurn,
  type VoiceStatus,
} from "./types";

/**
 * Deterministically resolves a Gemini Live voice strictly within the 10-voice
 * curated roster, matching by explicit voiceName (if curated) or speaker persona
 * (sex, age bracket, caregiver/proxy status, and Calm/Anxious affect).
 */
export function resolveGeminiVoiceForConfig(
  config?: Pick<VoiceConnectConfig, "voiceName" | "persona">,
  devOverride?: string
): CuratedGeminiVoiceName {
  if (devOverride?.trim()) {
    return resolveGeminiVoiceName(undefined, devOverride);
  }

  const rawVoice = config?.voiceName?.trim();
  if (rawVoice && rawVoice.toLowerCase() !== "auto") {
    if (isCuratedGeminiVoiceName(rawVoice) || !config?.persona) {
      return resolveGeminiVoiceName(rawVoice);
    }
  }

  if (config?.persona) {
    return resolveCuratedVoiceForPersona(config.persona).name;
  }

  return resolveGeminiVoiceName(rawVoice);
}

interface GeminiTokenResponse {
  token: string;
  model?: string;
}

export interface GeminiLiveAdapterDeps {
  connectLive?: (params: {
    apiKey: string;
    model: string;
    config: Record<string, unknown>;
    callbacks: {
      onmessage?: (message: LiveServerMessage) => void;
      onerror?: (event: { message?: string }) => void;
      onclose?: (event: { code?: number; reason?: string }) => void;
    };
  }) => Promise<Session>;
}
const MAX_HISTORY_TURNS = 20;
const RECONNECT_DELAYS_MS = [500, 1500, 3000] as const;
/**
 * Pause tolerance before the server commits end-of-turn. Kept tight enough
 * to feel responsive while still allowing brief natural thinking pauses.
 */
const ANAMNESIS_SILENCE_DURATION_MS = 850;
const MIN_ANAMNESIS_SILENCE_MS = 700;
const MAX_ANAMNESIS_SILENCE_MS = 1050;
const VAD_PREFIX_PADDING_MS = 260;
const ENGLISH_LANGUAGE_CODE = "en-US";
const SETUP_COMPLETE_TIMEOUT_MS = 3000;
const SEND_TEXT_READY_TIMEOUT_MS = 8000;
const TEXT_TURN_MIC_QUIET_MS = 180;
const GEMINI_LIVE_TEMPERATURE = 0.5;
const REJECTED_TURN_SUPPRESSION_TTL_MS = 2000;

/**
 * Computes a deterministic 31-bit positive integer seed from session context
 * so reconnects within the same consultation retain identical vocal sampling.
 */
export function computeSessionSeed(caseId?: string, voiceName?: string): number {
  const input = `${caseId ?? "default"}:${voiceName ?? "Kore"}`;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash & 0x7fffffff) || 1;
}

export class GeminiLiveAdapter implements VoiceAdapter {
  readonly provider = "gemini" as const;

  onTranscript?: VoiceAdapterCallbacks["onTranscript"];
  onTranscriptRetract?: VoiceAdapterCallbacks["onTranscriptRetract"];
  onEmotion?: VoiceAdapterCallbacks["onEmotion"];
  onAudioAmplitude?: VoiceAdapterCallbacks["onAudioAmplitude"];
  onAudioBands?: VoiceAdapterCallbacks["onAudioBands"];
  onLatency?: VoiceAdapterCallbacks["onLatency"];
  onTelemetryEvent?: VoiceAdapterCallbacks["onTelemetryEvent"];
  onStatusChange?: VoiceAdapterCallbacks["onStatusChange"];
  onError?: VoiceAdapterCallbacks["onError"];
  onMicrophoneStatusChange?: VoiceAdapterCallbacks["onMicrophoneStatusChange"];

  private _status: VoiceStatus = "idle";
  private _isMuted = false;
  private _isOutputMuted = false;
  private _lastTurnLatencyMs: number | null = null;
  private _activeModel: string = DEFAULT_GEMINI_LIVE_MODEL;
  private _activeVoice: string = resolveGeminiVoiceName();

  private session: Session | null = null;
  private micCapture: MicrophoneCapture | null = null;
  private audioPlayer: PcmAudioPlayer | null = null;

  private connectSeq = 0;
  private manualDisconnect = false;
  private pendingLatencyStartMs: number | null = null;
  private pendingTurnStartMs: number | null = null;
  private ttfaRecordedForTurn = false;
  private connectStartedAtMs: number | null = null;
  private reconnectStartedAtMs: number | null = null;

  private lastConfig: VoiceConnectConfig | null = null;
  private lockedVoiceName: CuratedGeminiVoiceName | null = null;
  private sessionSeed: number | null = null;
  private resumptionHandle: string | null = null;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private historyTurns: VoiceHistoryTurn[] = [];
  private emotionEmittedThisTurn: string | null = null;
  private turnInFlight = false;
  private setupCompleteReceived = false;
  private setupCompletePromise: Promise<void> | null = null;
  private resolveSetupComplete: (() => void) | null = null;
  private rejectSetupWait: ((err: Error) => void) | null = null;
  private pendingConnectPromise: Promise<void> | null = null;
  private suppressMicUntilMs = 0;
  private serverModelTurnActive = false;
  private suppressInterruptedTurnAudio = false;
  private suppressRejectedTurnResponse = false;
  private suppressRejectedTurnUntilMs = 0;
  private hasValidClinicianTurn = false;
  private turnHasModelOutput = false;
  private serverTurnInterrupted = false;

  private pendingUserTranscriptId: string | null = null;
  private pendingUserTranscriptText = "";
  private pendingUserTranscriptEmitted = false;
  private pendingAssistantTranscriptId: string | null = null;
  private pendingAssistantTranscriptText = "";
  private readonly deps: GeminiLiveAdapterDeps;

  private activateRejectedTurnSuppression(): void {
    if (this.hasValidClinicianTurn) {
      return;
    }
    this.suppressRejectedTurnResponse = true;
    this.suppressRejectedTurnUntilMs =
      performance.now() + REJECTED_TURN_SUPPRESSION_TTL_MS;
  }

  private clearRejectedTurnSuppression(): void {
    this.suppressRejectedTurnResponse = false;
    this.suppressRejectedTurnUntilMs = 0;
  }

  private isRejectedTurnSuppressed(): boolean {
    if (this.hasValidClinicianTurn) {
      this.clearRejectedTurnSuppression();
      return false;
    }
    if (!this.suppressRejectedTurnResponse) return false;
    if (performance.now() > this.suppressRejectedTurnUntilMs) {
      this.clearRejectedTurnSuppression();
      return false;
    }
    return true;
  }

  constructor(
    callbacks?: VoiceAdapterCallbacks,
    deps: GeminiLiveAdapterDeps = {}
  ) {
    this.deps = deps;
    if (callbacks) {
      this.onTranscript = callbacks.onTranscript;
      this.onTranscriptRetract = callbacks.onTranscriptRetract;
      this.onEmotion = callbacks.onEmotion;
      this.onAudioAmplitude = callbacks.onAudioAmplitude;
      this.onAudioBands = callbacks.onAudioBands;
      this.onLatency = callbacks.onLatency;
      this.onTelemetryEvent = callbacks.onTelemetryEvent;
      this.onStatusChange = callbacks.onStatusChange;
      this.onError = callbacks.onError;
      this.onMicrophoneStatusChange = callbacks.onMicrophoneStatusChange;
    }
  }

  get status(): VoiceStatus {
    return this._status;
  }

  get isMuted(): boolean {
    return this._isMuted;
  }

  get lastTurnLatencyMs(): number | null {
    return this._lastTurnLatencyMs;
  }

  get activeModel(): string {
    return this._activeModel;
  }

  get activeVoice(): string {
    return this._activeVoice;
  }

  private setStatus(status: VoiceStatus): void {
    if (this._status === status) return;
    this._status = status;
    this.onStatusChange?.(status);
  }

  async connect(config: VoiceConnectConfig): Promise<void> {
    const seq = ++this.connectSeq;
    this.clearReconnectTimer();
    await this.cleanupResources();

    if (seq !== this.connectSeq) return;

    this.manualDisconnect = false;
    this.lastConfig = config;
    const lockedVoice = resolveGeminiVoiceForConfig(config);
    this.lockedVoiceName = lockedVoice;
    this._activeVoice = lockedVoice;
    this.sessionSeed = computeSessionSeed(config.caseId, lockedVoice);
    this.resumptionHandle = null;
    this.reconnectAttempts = 0;
    this.historyTurns = config.historyTurns
      ? config.historyTurns.slice(-MAX_HISTORY_TURNS)
      : [];
    this.emotionEmittedThisTurn = null;
    this.pendingLatencyStartMs = null;
    this._lastTurnLatencyMs = null;
    this.pendingTurnStartMs = null;
    this.ttfaRecordedForTurn = false;
    this.connectStartedAtMs = performance.now();
    this.reconnectStartedAtMs = null;
    this.clearRejectedTurnSuppression();
    this.onTelemetryEvent?.({
      type: "session_connect_start",
      provider: this.provider,
      message: "Starting Gemini Live session",
    });
    if (typeof config.initialMuted === "boolean") {
      this._isMuted = config.initialMuted;
    }
    if (isMobileBrowser() && this._isMuted) {
      activatePlaybackAudioSession();
    }

    this.setStatus("connecting");
    const connectPromise = this.establishSession(seq, config, {
      isReconnect: false,
    });
    this.pendingConnectPromise = connectPromise;
    try {
      await connectPromise;
    } finally {
      if (this.pendingConnectPromise === connectPromise) {
        this.pendingConnectPromise = null;
      }
    }
  }

  private resetSetupGate(): void {
    this.setupCompleteReceived = false;
    const prevResolve = this.resolveSetupComplete;
    this.resolveSetupComplete = null;
    this.rejectSetupWait = null;
    prevResolve?.();
    this.setupCompletePromise = new Promise<void>((resolve, reject) => {
      this.resolveSetupComplete = resolve;
      this.rejectSetupWait = reject;
    });
    void this.setupCompletePromise.catch(() => {});
  }

  private markSetupComplete(): void {
    if (this.setupCompleteReceived) return;
    this.setupCompleteReceived = true;
    const resolve = this.resolveSetupComplete;
    this.resolveSetupComplete = null;
    this.rejectSetupWait = null;
    resolve?.();
  }

  private failSetupWait(err: Error): void {
    if (this.setupCompleteReceived) return;
    const reject = this.rejectSetupWait;
    this.resolveSetupComplete = null;
    this.rejectSetupWait = null;
    reject?.(err);
  }

  private async waitForSetupComplete(timeoutMs: number): Promise<void> {
    if (this.setupCompleteReceived || !this.setupCompletePromise) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      await Promise.race([
        this.setupCompletePromise,
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, timeoutMs);
        }),
      ]);
    } finally {
      if (timer !== null) {
        clearTimeout(timer);
      }
    }
  }

  private async establishSession(
    seq: number,
    config: VoiceConnectConfig,
    options: { isReconnect: boolean; includeHistoryFallback?: boolean }
  ): Promise<void> {
    let errorReportedForSession = false;

    this.clearRejectedTurnSuppression();
    this.suppressInterruptedTurnAudio = false;
    this.serverModelTurnActive = false;
    this.turnInFlight = false;
    this.hasValidClinicianTurn = false;
    this.turnHasModelOutput = false;
    this.serverTurnInterrupted = false;
    this.pendingUserTranscriptId = null;
    this.pendingUserTranscriptText = "";
    this.pendingUserTranscriptEmitted = false;
    this.pendingAssistantTranscriptId = null;
    this.pendingAssistantTranscriptText = "";

    try {
      if (isMobileBrowser() && this._isMuted) {
        activatePlaybackAudioSession();
      }

      let playerReady: Promise<void> | undefined;
      if (!this.audioPlayer) {
        const player = new PcmAudioPlayer(
          (amplitude) => {
            this.onAudioAmplitude?.(amplitude);
          },
          (bands) => {
            this.onAudioBands?.(bands);
          }
        );
        player.setMuted(this._isOutputMuted);
        this.audioPlayer = player;
        playerReady = player.ensureReady();
        void playerReady.catch(() => {});
      }

      if (seq !== this.connectSeq) return;
      if (this.manualDisconnect) {
        await this.cleanupResources();
        return;
      }

      const [tokenRes] = await Promise.all([
        fetch("/api/voice/gemini-token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        }),
        playerReady ?? Promise.resolve(),
      ]);

      const tokenJson = (await tokenRes.json().catch(() => ({}))) as Partial<
        GeminiTokenResponse & { error?: string }
      >;

      if (!tokenRes.ok || !tokenJson.token) {
        throw new Error(
          tokenJson.error ??
            `Failed to fetch Gemini ephemeral token (HTTP ${tokenRes.status}).`
        );
      }
      const apiKey = tokenJson.token;

      const model = tokenJson.model?.trim() || DEFAULT_GEMINI_LIVE_MODEL;
      this._activeModel = model;

      if (seq !== this.connectSeq) return;
      if (this.manualDisconnect) {
        await this.cleanupResources();
        return;
      }

      const ai = new GoogleGenAI({
        apiKey: tokenJson.token,
        httpOptions: { apiVersion: "v1alpha" },
      });

      // Lock voiceName and seed once per session so reconnects never drift voices
      const voiceName =
        this.lockedVoiceName ?? resolveGeminiVoiceForConfig(config);
      this.lockedVoiceName = voiceName;
      this._activeVoice = voiceName;
      const sessionSeed =
        this.sessionSeed ?? computeSessionSeed(config.caseId, voiceName);
      this.sessionSeed = sessionSeed;

      let systemPrompt = enrichSystemPromptWithEmotionTool(config.systemPrompt);
      if (
        (options.includeHistoryFallback || !options.isReconnect) &&
        this.historyTurns.length > 0
      ) {
        systemPrompt = enrichSystemPromptWithHistory(
          systemPrompt,
          this.historyTurns
        );
      }

      const silenceDurationMs = config.noiseProfile
        ? Math.min(
            MAX_ANAMNESIS_SILENCE_MS,
            Math.max(
              MIN_ANAMNESIS_SILENCE_MS,
              Math.round(config.noiseProfile.vadHoldTimeMs * 2.5)
            )
          )
        : ANAMNESIS_SILENCE_DURATION_MS;

      const buildLiveConfig = (includeExtendedConfig: boolean) => ({
        responseModalities: [Modality.AUDIO],
        temperature: GEMINI_LIVE_TEMPERATURE,
        ...(includeExtendedConfig
          ? {
              seed: sessionSeed,
              enableAffectiveDialog: false,
              contextWindowCompression: {
                slidingWindow: {},
              },
            }
          : {}),
        systemInstruction: {
          parts: [{ text: systemPrompt }],
        },
        speechConfig: {
          languageCode: ENGLISH_LANGUAGE_CODE,
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName,
            },
          },
        },
        realtimeInputConfig: {
          automaticActivityDetection: {
            startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_HIGH,
            endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_LOW,
            prefixPaddingMs: VAD_PREFIX_PADDING_MS,
            silenceDurationMs,
          },
        },
        sessionResumption: this.resumptionHandle
          ? { handle: this.resumptionHandle }
          : {},
        inputAudioTranscription: {
          languageCodes: [ENGLISH_LANGUAGE_CODE],
        },
        outputAudioTranscription: {
          languageCodes: [ENGLISH_LANGUAGE_CODE],
        },
        tools: [
          {
            functionDeclarations: [
              {
                name: SET_EMOTION_TOOL_NAME,
                description: SET_EMOTION_TOOL_DESCRIPTION,
                behavior: Behavior.NON_BLOCKING,
                parameters: {
                  type: Type.OBJECT,
                  properties: {
                    emotion: {
                      type: Type.STRING,
                      enum: [...VOICE_EMOTIONS],
                      description: "Patient emotional state",
                    },
                    reason: {
                      type: Type.STRING,
                      description: "Brief reason for the emotional shift",
                    },
                  },
                  required: ["emotion"],
                },
              },
            ],
          },
        ],
      });

      const attemptLiveConnect = async (
        includeExtendedConfig: boolean,
        targetModel: string = model
      ): Promise<Session> => {
        let attemptSetupCompleted = false;
        let attemptAborted = false;
        let preSetupError: Error | null = null;
        const liveConfig = buildLiveConfig(includeExtendedConfig);
        const liveCallbacks = {
          onmessage: (message: LiveServerMessage) => {
            if (attemptAborted || seq !== this.connectSeq) return;
            this.handleServerMessage(seq, message);
          },
          onerror: (event: { message?: string }) => {
            if (attemptAborted || seq !== this.connectSeq || this.manualDisconnect) {
              return;
            }
            const err = new Error(
              event?.message || "Gemini Live WebSocket error."
            );
            if (!attemptSetupCompleted) {
              preSetupError = err;
              this.failSetupWait(err);
              return;
            }
            errorReportedForSession = true;
            this.onError?.(err);
            this.onTelemetryEvent?.({
              type: "session_error",
              provider: this.provider,
              message: err.message,
            });
          },
          onclose: (event: { code?: number; reason?: string }) => {
            if (attemptAborted || seq !== this.connectSeq || this.manualDisconnect) {
              return;
            }
            const reason = event?.reason || "Unexpected closure";
            const code = event?.code;
            if (!attemptSetupCompleted) {
              const err =
                preSetupError ??
                new Error(
                  `Gemini Live setup closed (${code ?? "unknown"}): ${reason}`
                );
              this.failSetupWait(err);
              return;
            }
            if (
              this.lastConfig &&
              this.reconnectAttempts < RECONNECT_DELAYS_MS.length
            ) {
              this.scheduleReconnect(seq, code, reason);
              return;
            }
            if (
              !errorReportedForSession &&
              code &&
              code !== 1000 &&
              code !== 1005
            ) {
              errorReportedForSession = true;
              this.onError?.(
                new Error(`Gemini Live connection closed (${code}): ${reason}`)
              );
            }
            void this.cleanupResources().then(() => {
              if (seq === this.connectSeq) {
                this.setStatus(
                  errorReportedForSession ? "error" : "disconnected"
                );
              }
            });
          },
        };

        this.resetSetupGate();

        let candidateSession: Session;
        try {
          candidateSession = this.deps.connectLive
            ? await this.deps.connectLive({
                apiKey,
                model: targetModel,
                config: liveConfig,
                callbacks: liveCallbacks,
              })
            : await ai.live.connect({
                model: targetModel,
                config: liveConfig,
                callbacks: liveCallbacks,
              });
        } catch (connectErr) {
          attemptAborted = true;
          throw connectErr;
        }

        if (this.deps.connectLive) {
          this.markSetupComplete();
        } else {
          try {
            await this.waitForSetupComplete(SETUP_COMPLETE_TIMEOUT_MS);
          } catch (setupErr) {
            attemptAborted = true;
            try {
              candidateSession.close();
            } catch {
              // Ignore close errors on failed setup
            }
            throw setupErr;
          }
        }

        attemptSetupCompleted = true;
        return candidateSession;
      };

      const connectWithConfigFallback = async (
        targetModel: string
      ): Promise<Session> => {
        try {
          return await attemptLiveConnect(true, targetModel);
        } catch (extendedErr) {
          if (seq !== this.connectSeq || this.manualDisconnect) {
            throw extendedErr;
          }
          const message =
            extendedErr instanceof Error
              ? extendedErr.message
              : "Extended Gemini Live config rejected";
          this.onTelemetryEvent?.({
            type: "session_error",
            provider: this.provider,
            message: `Extended Live config failed on ${targetModel} (${message}); retrying with compatible Live config`,
            meta: {
              nonFatal: true,
              fallback: "compatible_live_config",
              model: targetModel,
            },
          });
          return await attemptLiveConnect(false, targetModel);
        }
      };

      let session: Session;
      try {
        session = await connectWithConfigFallback(model);
      } catch (primaryModelErr) {
        if (
          seq !== this.connectSeq ||
          this.manualDisconnect ||
          model === FALLBACK_GEMINI_LIVE_MODEL
        ) {
          throw primaryModelErr;
        }
        const message =
          primaryModelErr instanceof Error
            ? primaryModelErr.message
            : "Gemini Live model handshake rejected";
        this.onTelemetryEvent?.({
          type: "session_error",
          provider: this.provider,
          message: `Live handshake failed on ${model} (${message}); falling back to ${FALLBACK_GEMINI_LIVE_MODEL}`,
          meta: {
            nonFatal: true,
            fallback: "legacy_live_model",
            fromModel: model,
            toModel: FALLBACK_GEMINI_LIVE_MODEL,
          },
        });
        this._activeModel = FALLBACK_GEMINI_LIVE_MODEL;
        session = await connectWithConfigFallback(FALLBACK_GEMINI_LIVE_MODEL);
      }

      if (seq !== this.connectSeq || this.manualDisconnect) {
        try {
          session.close();
        } catch {
          // Ignore close failures during cancelled connect
        }
        if (seq === this.connectSeq) {
          await this.cleanupResources();
        }
        return;
      }

      this.session = session;
      this.reconnectAttempts = 0;

      this.setStatus("connected");
      const nowMs = performance.now();
      if (options.isReconnect && this.reconnectStartedAtMs !== null) {
        const recoveryMs = Math.max(0, nowMs - this.reconnectStartedAtMs);
        this.reconnectStartedAtMs = null;
        this.onTelemetryEvent?.({
          type: "reconnect_recovered",
          provider: this.provider,
          durationMs: recoveryMs,
          message: "WebSocket session reconnected",
          meta: { includeHistoryFallback: Boolean(options.includeHistoryFallback) },
        });
      } else if (this.connectStartedAtMs !== null) {
        const connectMs = Math.max(0, nowMs - this.connectStartedAtMs);
        this.connectStartedAtMs = null;
        this.onTelemetryEvent?.({
          type: "session_connected",
          provider: this.provider,
          durationMs: connectMs,
          message: "Gemini Live connected",
        });
      }

      if (!this._isMuted) {
        void this.ensureMicrophoneStarted(seq).catch((micErr) => {
          if (seq !== this.connectSeq || this.manualDisconnect) return;
          this._isMuted = true;
          this.onMicrophoneStatusChange?.("unavailable");
          const message =
            micErr instanceof Error
              ? micErr.message
              : "Microphone permission unavailable.";
          this.onTelemetryEvent?.({
            type: "session_error",
            provider: this.provider,
            message: `Microphone unavailable (keeping Gemini Live connected for audio playback and text): ${message}`,
            meta: { nonFatal: true, source: "microphone" },
          });
        });
      }
    } catch (err) {
      if (options.isReconnect && this.resumptionHandle) {
        // Resumption handle may have expired; clear it so next attempt falls back to history recap
        this.resumptionHandle = null;
      }
      const error =
        err instanceof Error
          ? err
          : new Error("Failed to connect to Gemini Live.");
      if (options.isReconnect && seq === this.connectSeq && !this.manualDisconnect) {
        if (this.reconnectAttempts < RECONNECT_DELAYS_MS.length) {
          this.scheduleReconnect(seq, undefined, error.message);
          return;
        }
      }
      if (this.reconnectStartedAtMs !== null) {
        const failedAfterMs = Math.max(0, performance.now() - this.reconnectStartedAtMs);
        this.reconnectStartedAtMs = null;
        this.onTelemetryEvent?.({
          type: "reconnect_failed",
          provider: this.provider,
          durationMs: failedAfterMs,
          message: error.message,
        });
      }
      if (seq === this.connectSeq) {
        await this.cleanupResources();
        this.setStatus("error");
        this.onError?.(error);
        this.onTelemetryEvent?.({
          type: "session_error",
          provider: this.provider,
          message: error.message,
        });
      }
      throw error;
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private scheduleReconnect(
    seq: number,
    code?: number,
    reason?: string
  ): void {
    if (
      this.reconnectTimer !== null ||
      seq !== this.connectSeq ||
      this.manualDisconnect ||
      !this.lastConfig
    ) {
      return;
    }

    this.clearRejectedTurnSuppression();
    this.suppressInterruptedTurnAudio = false;
    this.serverModelTurnActive = false;
    this.turnInFlight = false;
    this.hasValidClinicianTurn = false;
    this.turnHasModelOutput = false;
    this.serverTurnInterrupted = false;
    this.pendingUserTranscriptId = null;
    this.pendingUserTranscriptText = "";
    this.pendingUserTranscriptEmitted = false;
    this.pendingAssistantTranscriptId = null;
    this.pendingAssistantTranscriptText = "";

    const attempt = this.reconnectAttempts;
    const delayMs = RECONNECT_DELAYS_MS[attempt] ?? 3000;
    this.reconnectAttempts = attempt + 1;
    if (this.reconnectStartedAtMs === null) {
      this.reconnectStartedAtMs = performance.now();
    }
    this.onTelemetryEvent?.({
      type: "reconnect_start",
      provider: this.provider,
      message: reason ?? "Unexpected WebSocket closure",
      meta: {
        attempt: attempt + 1,
        delayMs,
        code: code ?? null,
      },
    });
    this.setStatus("reconnecting");

    if (this.session) {
      const s = this.session;
      this.session = null;
      try {
        s.close();
      } catch {
        // Ignore already-closed WebSocket
      }
    }

    const config = this.lastConfig;
    const includeHistoryFallback = !this.resumptionHandle;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (seq !== this.connectSeq || this.manualDisconnect) return;
      void this.establishSession(seq, config, {
        isReconnect: true,
        includeHistoryFallback,
      }).catch((err) => {
        if (seq !== this.connectSeq || this.manualDisconnect) return;
        const message =
          err instanceof Error
            ? err.message
            : reason || `Reconnect failed (${code ?? "unknown"})`;
        this.onError?.(new Error(message));
      });
    }, delayMs);
  }

  async disconnect(): Promise<void> {
    this.connectSeq++;
    this.manualDisconnect = true;
    this.clearReconnectTimer();
    this.reconnectStartedAtMs = null;
    await this.cleanupResources();
    this.setStatus("disconnected");
    this.onTelemetryEvent?.({
      type: "session_disconnected",
      provider: this.provider,
      message: "Manual disconnect",
    });
  }

  async sendText(text: string): Promise<void> {
    const trimmed = text.trim();
    if (!trimmed) return;

    this.audioPlayer?.resumePlayback();

    if (
      (this._status === "connecting" || this._status === "reconnecting") &&
      this.pendingConnectPromise
    ) {
      let timer: ReturnType<typeof setTimeout> | null = null;
      try {
        await Promise.race([
          this.pendingConnectPromise.catch(() => {}),
          new Promise<void>((resolve) => {
            timer = setTimeout(resolve, SEND_TEXT_READY_TIMEOUT_MS);
          }),
        ]);
      } finally {
        if (timer !== null) {
          clearTimeout(timer);
        }
      }
    }

    if (!this.setupCompleteReceived && this.setupCompletePromise) {
      await this.waitForSetupComplete(SETUP_COMPLETE_TIMEOUT_MS);
    }

    if (!this.session || this._status !== "connected") {
      throw new Error("Gemini Live session is not connected.");
    }

    const interruptStartMs = performance.now();
    this.audioPlayer?.interrupt();
    if (this.serverModelTurnActive) {
      this.suppressInterruptedTurnAudio = true;
    }
    this.onTelemetryEvent?.({
      type: "barge_in",
      provider: this.provider,
      durationMs: Math.max(0, performance.now() - interruptStartMs),
      message: "Client text turn interrupted audio playback",
      meta: { source: "client_send_text" },
    });

    // If open mic is actively streaming PCM audio, close the current realtime audio
    // segment first and briefly quiet ambient frames so VAD doesn't swallow sendClientContent.
    if (!this._isMuted && this.micCapture) {
      this.suppressMicUntilMs = performance.now() + TEXT_TURN_MIC_QUIET_MS;
      try {
        this.session.sendRealtimeInput({ audioStreamEnd: true });
      } catch {
        // Ignore transient send errors while closing
      }
    }

    this.flushPendingUserTranscript();
    this.flushPendingAssistantTranscript();
    this.clearRejectedTurnSuppression();
    this.hasValidClinicianTurn = true;
    this.turnHasModelOutput = false;
    this.serverTurnInterrupted = false;
    this.emotionEmittedThisTurn = null;
    this.turnInFlight = false;
    this.pushHistoryTurn("student", trimmed);

    this.onTranscript?.({
      id: crypto.randomUUID(),
      speaker: "student",
      text: trimmed,
      isFinal: true,
      timestamp: Date.now(),
      source: "text",
    });

    const nowMs = performance.now();
    this.pendingLatencyStartMs = nowMs;
    this.pendingTurnStartMs = nowMs;
    this.ttfaRecordedForTurn = false;
    this.turnInFlight = true;

    this.session.sendClientContent({
      turns: [{ role: "user", parts: [{ text: trimmed }] }],
      turnComplete: true,
    });
  }

  async sendSystemNudge(prompt: string): Promise<void> {
    const trimmed = prompt.trim();
    if (!trimmed || !this.session || this._status !== "connected") {
      return;
    }
    this.clearRejectedTurnSuppression();
    this.hasValidClinicianTurn = true;
    this.turnHasModelOutput = false;
    this.serverTurnInterrupted = false;
    this.emotionEmittedThisTurn = null;
    const nowMs = performance.now();
    this.pendingLatencyStartMs = nowMs;
    this.pendingTurnStartMs = nowMs;
    this.ttfaRecordedForTurn = false;
    this.onTelemetryEvent?.({
      type: "silence_nudge",
      provider: this.provider,
      message: "System silence nudge sent",
    });
    this.session.sendClientContent({
      turns: [{ role: "user", parts: [{ text: trimmed }] }],
      turnComplete: true,
    });
  }

  setMuted(muted: boolean): void {
    const wasMuted = this._isMuted;
    this._isMuted = muted;

    if (isMobileBrowser()) {
      if (muted) {
        if (this.micCapture) {
          const mic = this.micCapture;
          this.micCapture = null;
          void mic.stop().catch(() => {});
        } else {
          restorePlaybackAudioSession();
        }
      } else {
        activatePlayAndRecordAudioSession();
        if (this._status === "connected" && !this.micCapture) {
          const seq = this.connectSeq;
          void this.ensureMicrophoneStarted(seq).catch((err) => {
            if (seq !== this.connectSeq) return;
            this._isMuted = true;
            restorePlaybackAudioSession();
            this.onMicrophoneStatusChange?.("unavailable");
            const error =
              err instanceof Error
                ? err
                : new Error("Failed to start microphone capture.");
            this.onTelemetryEvent?.({
              type: "session_error",
              provider: this.provider,
              message: `Microphone unavailable: ${error.message}`,
              meta: { nonFatal: true, source: "microphone" },
            });
          });
        }
      }
    } else {
      this.micCapture?.setMuted(muted);

      if (
        !muted &&
        this._status === "connected" &&
        !this.micCapture
      ) {
        const seq = this.connectSeq;
        void this.ensureMicrophoneStarted(seq).catch((err) => {
          if (seq !== this.connectSeq) return;
          this._isMuted = true;
          this.onMicrophoneStatusChange?.("unavailable");
          const error =
            err instanceof Error
              ? err
              : new Error("Failed to start microphone capture.");
          this.onTelemetryEvent?.({
            type: "session_error",
            provider: this.provider,
            message: `Microphone unavailable: ${error.message}`,
            meta: { nonFatal: true, source: "microphone" },
          });
        });
      }
    }

    if (!wasMuted && muted && this._status === "connected" && this.session) {
      const nowMs = performance.now();
      this.pendingLatencyStartMs = nowMs;
      this.pendingTurnStartMs = nowMs;
      this.ttfaRecordedForTurn = false;
      try {
        this.session.sendRealtimeInput({ audioStreamEnd: true });
      } catch {
        // Ignore if socket is already closing
      }
    }
  }

  setOutputMuted(muted: boolean): void {
    this._isOutputMuted = muted;
    this.audioPlayer?.setMuted(muted);
    if (!muted) {
      this.audioPlayer?.resumePlayback();
    }
  }

  resumeOutputAudio(): void {
    this.audioPlayer?.resumePlayback();
  }

  private async ensureMicrophoneStarted(seq: number): Promise<void> {
    if (this.micCapture) {
      this.micCapture.setMuted(this._isMuted);
      return;
    }

    const mic = new MicrophoneCapture({
      initialMuted: this._isMuted,
      noiseProfile: this.lastConfig?.noiseProfile,
      echoGuard: this.lastConfig?.echoGuard,
      gateBleedDuringPlayback:
        this.lastConfig?.gateBleedDuringPlayback ??
        Boolean(this.lastConfig?.echoGuard),
      isPatientSpeaking: () =>
        (this.lastConfig?.isPatientSpeaking?.() ?? false) ||
        (this.audioPlayer?.isPlaying ?? false),
      onBargeIn: () => {
        if (seq !== this.connectSeq || this._isMuted) return;
        this.handleLocalBargeIn();
      },
      onChunk: (_pcm16, base64) => {
        if (
          seq !== this.connectSeq ||
          !this.session ||
          this._isMuted ||
          !this.setupCompleteReceived
        ) {
          return;
        }
        if (performance.now() < this.suppressMicUntilMs) {
          return;
        }
        try {
          this.session.sendRealtimeInput({
            audio: {
              data: base64,
              mimeType: `audio/pcm;rate=${TARGET_INPUT_SAMPLE_RATE}`,
            },
          });
        } catch {
          // Ignore transient send errors while closing
        }
      },
      onError: (err) => {
        this.onError?.(err);
      },
    });

    this.micCapture = mic;
    this.onMicrophoneStatusChange?.("requesting");
    try {
      await mic.start();
    } catch (err) {
      if (this.micCapture === mic) {
        this.micCapture = null;
      }
      await mic.stop().catch(() => {});
      throw err;
    }

    if (seq !== this.connectSeq || this.manualDisconnect) {
      if (this.micCapture === mic) {
        this.micCapture = null;
      }
      await mic.stop().catch(() => {});
      return;
    }

    mic.setMuted(this._isMuted);
    this.onMicrophoneStatusChange?.("ready");
  }

  interruptPlayback(source = "manual_barge_in"): void {
    this.triggerBargeIn(source);
  }

  private handleLocalBargeIn(): void {
    this.triggerBargeIn("local_vad_barge_in");
  }

  private triggerBargeIn(source: string): void {
    this.suppressMicUntilMs = 0;
    const wasPlaying = this.audioPlayer?.isPlaying ?? false;
    const hadActiveTurn =
      this.serverModelTurnActive || this.turnInFlight || wasPlaying;

    const interruptStartMs = performance.now();
    this.audioPlayer?.interrupt();

    if (!hadActiveTurn) {
      return;
    }

    if (this.serverModelTurnActive) {
      this.suppressInterruptedTurnAudio = true;
    }

    // Note: automaticActivityDetection is enabled in liveConfig, so Gemini Live
    // rejects explicit realtimeInput.activityStart frames (WebSocket 1007).
    // Instead, we immediately stop local playback, suppress stale in-flight
    // chunks until serverContent.interrupted / turnComplete, and stream live
    // mic audio straight into server-side VAD for instant server interruption.
    this.onTelemetryEvent?.({
      type: "barge_in",
      provider: this.provider,
      durationMs: Math.max(0, performance.now() - interruptStartMs),
      message:
        source === "spacebar_ptt"
          ? "Spacebar PTT barge-in halted playback"
          : "Local VAD barge-in halted playback",
      meta: { source },
    });
    this.flushPendingAssistantTranscript();
    this.emotionEmittedThisTurn = null;
    this.turnInFlight = false;
    this.pendingLatencyStartMs = null;
    this.pendingTurnStartMs = null;
    this.ttfaRecordedForTurn = false;
  }

  private handleServerMessage(seq: number, message: LiveServerMessage): void {
    if (message.setupComplete) {
      this.markSetupComplete();
    }

    if (message.toolCallCancellation) {
      this.emotionEmittedThisTurn = null;
      this.turnInFlight = false;
    }

    if (message.sessionResumptionUpdate) {
      const { resumable, newHandle } = message.sessionResumptionUpdate;
      if (resumable && newHandle) {
        this.resumptionHandle = newHandle;
      }
    }

    if (message.goAway && this.lastConfig && !this.manualDisconnect) {
      this.scheduleReconnect(seq, undefined, "Server requested GoAway");
      return;
    }

    const serverContent = message.serverContent;

    if (serverContent) {
      this.markSetupComplete();

      const wasInterrupted = Boolean(serverContent.interrupted);
      const isTurnComplete = Boolean(serverContent.turnComplete);

      if (wasInterrupted) {
        const interruptStartMs = performance.now();
        const hadModelOutputBeforeInterrupt = this.turnHasModelOutput;
        this.audioPlayer?.interrupt();
        if (this.pendingUserTranscriptId) {
          this.flushPendingUserTranscript();
        }
        this.suppressInterruptedTurnAudio = false;
        this.clearRejectedTurnSuppression();
        this.serverModelTurnActive = false;
        this.turnHasModelOutput = false;
        this.serverTurnInterrupted = true;
        if (hadModelOutputBeforeInterrupt && !this.pendingUserTranscriptEmitted) {
          this.hasValidClinicianTurn = false;
        }
        this.onTelemetryEvent?.({
          type: "barge_in",
          provider: this.provider,
          durationMs: Math.max(0, performance.now() - interruptStartMs),
          message: "Server barge-in interrupted playback",
          meta: { source: "server_interrupted" },
        });
        this.emotionEmittedThisTurn = null;
        this.turnInFlight = false;
        this.pendingLatencyStartMs = null;
        this.pendingTurnStartMs = null;
        this.ttfaRecordedForTurn = false;
      }

      if (serverContent.inputTranscription) {
        const chunk = serverContent.inputTranscription.text ?? "";
        const finished = Boolean(serverContent.inputTranscription.finished);

        if (chunk.length > 0) {
          if (!this.pendingUserTranscriptId) {
            this.pendingUserTranscriptId = crypto.randomUUID();
            this.pendingUserTranscriptText = chunk;
            this.pendingUserTranscriptEmitted = false;
          } else {
            this.pendingUserTranscriptText += chunk;
          }
          const nowMs = performance.now();
          this.pendingLatencyStartMs = nowMs;
          this.pendingTurnStartMs = nowMs;
          this.ttfaRecordedForTurn = false;
        }

        const trimmedInput = this.pendingUserTranscriptText.trim();
        const filteredInput = filterUserTranscript(trimmedInput);
        if (
          this.pendingUserTranscriptId &&
          filteredInput.accepted &&
          !isPlaceholderTranscriptText(filteredInput.text)
        ) {
          this.clearRejectedTurnSuppression();
          this.serverTurnInterrupted = false;
          if (finished) {
            this.hasValidClinicianTurn = true;
            this.pushHistoryTurn("student", filteredInput.text);
          }
          this.pendingUserTranscriptEmitted = true;
          this.onTranscript?.({
            id: this.pendingUserTranscriptId,
            speaker: "student",
            text: filteredInput.text,
            isFinal: finished,
            timestamp: Date.now(),
            source: "voice",
          });
        } else if (
          this.pendingUserTranscriptId &&
          !filteredInput.accepted &&
          this.pendingUserTranscriptEmitted
        ) {
          this.pendingUserTranscriptEmitted = false;
          this.onTranscriptRetract?.({
            id: this.pendingUserTranscriptId,
            speaker: "student",
            reason: filteredInput.reason ?? "filtered",
          });
        }

        if (finished) {
          if (!filteredInput.accepted) {
            if (trimmedInput.length > 0 && !this.hasValidClinicianTurn) {
              this.activateRejectedTurnSuppression();
              this.audioPlayer?.interrupt();
              this.discardPendingAssistantTurn();
            }
            this.onTelemetryEvent?.({
              type: "vad_false_trigger",
              provider: this.provider,
              message: trimmedInput || "(empty)",
              meta: { reason: filteredInput.reason ?? "filtered" },
            });
          }
          this.pendingUserTranscriptId = null;
          this.pendingUserTranscriptText = "";
          this.pendingUserTranscriptEmitted = false;
        }
      }

      if (serverContent.outputTranscription) {
        const rejectedSuppressed = this.isRejectedTurnSuppressed();
        const dropStaleOutput =
          (this.suppressInterruptedTurnAudio || rejectedSuppressed) &&
          !wasInterrupted &&
          !isTurnComplete;

        if (!dropStaleOutput && !rejectedSuppressed) {
          this.recordFirstOutputLatency();
          if (!wasInterrupted && !isTurnComplete) {
            this.serverModelTurnActive = true;
          }

          const chunk = serverContent.outputTranscription.text ?? "";
          const finished = Boolean(serverContent.outputTranscription.finished);

          if (
            chunk.length > 0 &&
            (this.pendingAssistantTranscriptText.length > 0 ||
              !isPlaceholderTranscriptText(chunk))
          ) {
            if (!this.pendingAssistantTranscriptId) {
              this.pendingAssistantTranscriptId = crypto.randomUUID();
              this.pendingAssistantTranscriptText = chunk;
            } else {
              this.pendingAssistantTranscriptText += chunk;
            }
          }

          const sanitizedOutput = sanitizePatientOutput(
            this.pendingAssistantTranscriptText.trim()
          );
          if (
            this.pendingAssistantTranscriptId &&
            !isPlaceholderTranscriptText(sanitizedOutput)
          ) {
            this.turnHasModelOutput = true;
            this.serverTurnInterrupted = false;
            if (finished) {
              this.pushHistoryTurn("patient", sanitizedOutput);
            }
            this.onTranscript?.({
              id: this.pendingAssistantTranscriptId,
              speaker: "patient",
              text: sanitizedOutput,
              isFinal: finished,
              timestamp: Date.now(),
              source: "voice",
            });
          }

          if (finished) {
            this.pendingAssistantTranscriptId = null;
            this.pendingAssistantTranscriptText = "";
          }
        }
      }

      if (wasInterrupted) {
        this.flushPendingAssistantTranscript();
      }

      const parts = serverContent.modelTurn?.parts;
      if (
        parts &&
        parts.length > 0 &&
        !wasInterrupted &&
        !this.suppressInterruptedTurnAudio
      ) {
        for (const part of parts) {
          if (
            part.inlineData?.data &&
            part.inlineData.mimeType?.startsWith("audio/")
          ) {
            if (this.isRejectedTurnSuppressed()) {
              continue;
            }
            this.turnHasModelOutput = true;
            this.serverTurnInterrupted = false;
            if (!isTurnComplete) {
              this.serverModelTurnActive = true;
            }
            this.recordFirstOutputLatency();
            if (this.pendingTurnStartMs !== null && !this.ttfaRecordedForTurn) {
              this.ttfaRecordedForTurn = true;
              this.onTelemetryEvent?.({
                type: "ttfa",
                provider: this.provider,
                durationMs: Math.max(
                  0,
                  performance.now() - this.pendingTurnStartMs
                ),
                message: "First audio chunk received",
              });
            }
            const chunkSampleRate = parsePcmSampleRate(part.inlineData.mimeType);
            this.audioPlayer?.enqueueBase64Pcm16(
              part.inlineData.data,
              chunkSampleRate
            );
          }
        }
      }

      if (isTurnComplete) {
        const wasSuppressedInterrupted = this.suppressInterruptedTurnAudio;
        const wasServerInterruptedTurn = this.serverTurnInterrupted;
        const wasRejected = this.isRejectedTurnSuppressed();
        this.suppressInterruptedTurnAudio = false;
        this.serverTurnInterrupted = false;
        this.serverModelTurnActive = false;
        this.flushPendingUserTranscript();
        if (wasRejected) {
          this.discardPendingAssistantTurn();
          this.clearRejectedTurnSuppression();
        } else {
          this.flushPendingAssistantTranscript();
        }
        const hadValidClinicianTurn = this.hasValidClinicianTurn;
        const hadModelOutput = this.turnHasModelOutput;
        const isEmptyTurn =
          !wasInterrupted &&
          !wasSuppressedInterrupted &&
          !wasServerInterruptedTurn &&
          !wasRejected &&
          !hadModelOutput &&
          hadValidClinicianTurn;

        if (isEmptyTurn) {
          const durationMs =
            this.pendingTurnStartMs !== null
              ? Math.max(0, performance.now() - this.pendingTurnStartMs)
              : 0;
          this.onTelemetryEvent?.({
            type: "turn_latency",
            provider: this.provider,
            durationMs,
            message: "Model turn complete without audio or text",
            meta: {
              emptyTurn: true,
              reason: "turn_complete_without_output",
            },
          });
          this.pendingTurnStartMs = null;
          this.pendingLatencyStartMs = null;
          this.ttfaRecordedForTurn = false;
        } else if (this.pendingTurnStartMs !== null) {
          this.onTelemetryEvent?.({
            type: "turn_latency",
            provider: this.provider,
            durationMs: Math.max(0, performance.now() - this.pendingTurnStartMs),
            message: "Model turn complete",
          });
          this.pendingTurnStartMs = null;
          this.ttfaRecordedForTurn = false;
        }
        this.turnHasModelOutput = false;
        if (!wasSuppressedInterrupted && hadModelOutput) {
          this.hasValidClinicianTurn = false;
        }
        this.emotionEmittedThisTurn = null;
        this.turnInFlight = false;
      }
    }

    const functionCalls = message.toolCall?.functionCalls;
    if (functionCalls && functionCalls.length > 0 && this.session) {
      const toolStartMs = performance.now();
      let emotionCallMeta:
        | { emotion: string; deduplicated: boolean }
        | undefined;
      const functionResponses: FunctionResponse[] = [];

      for (const call of functionCalls) {
        if (call.name === SET_EMOTION_TOOL_NAME) {
          const rawEmotion = call.args?.emotion;
          const rawReason = call.args?.reason;
          const reason =
            typeof rawReason === "string" && rawReason.trim().length > 0
              ? rawReason.trim()
              : undefined;

          if (isVoiceEmotion(rawEmotion)) {
            const isDuplicate =
              this.emotionEmittedThisTurn !== null ||
              this.isRejectedTurnSuppressed();
            if (!isDuplicate) {
              this.emotionEmittedThisTurn = rawEmotion;
              this.onEmotion?.({
                emotion: rawEmotion,
                reason,
                timestamp: Date.now(),
              });
            }
            emotionCallMeta = { emotion: rawEmotion, deduplicated: isDuplicate };
            functionResponses.push({
              id: call.id,
              name: call.name,
              scheduling: FunctionResponseScheduling.SILENT,
              response: { ok: true, emotion: rawEmotion, deduplicated: isDuplicate },
            });
          } else {
            functionResponses.push({
              id: call.id,
              name: call.name,
              scheduling: FunctionResponseScheduling.SILENT,
              response: {
                ok: false,
                error: `Unsupported emotion '${String(rawEmotion)}'`,
              },
            });
          }
        } else {
          functionResponses.push({
            id: call.id,
            name: call.name,
            scheduling: FunctionResponseScheduling.SILENT,
            response: {
              ok: false,
              error: `Unknown function '${call.name ?? "unnamed"}'`,
            },
          });
        }
      }

      try {
        this.session.sendToolResponse({ functionResponses });
        if (emotionCallMeta) {
          this.onTelemetryEvent?.({
            type: "emotion_tool",
            provider: this.provider,
            durationMs: Math.max(0, performance.now() - toolStartMs),
            message: `set_emotion(${emotionCallMeta.emotion})`,
            meta: emotionCallMeta,
          });
        }
      } catch {
        // Ignore send failures if socket closed concurrently
      } finally {
        this.turnInFlight = false;
      }
    }
  }

  private recordFirstOutputLatency(): void {
    if (this.pendingLatencyStartMs === null) return;
    const latency = Math.max(
      0,
      Math.round(performance.now() - this.pendingLatencyStartMs)
    );
    this.pendingLatencyStartMs = null;
    this._lastTurnLatencyMs = latency;
    this.onLatency?.(latency);
  }

  private pushHistoryTurn(speaker: "student" | "patient", text: string): void {
    this.historyTurns.push({ speaker, text });
    if (this.historyTurns.length > MAX_HISTORY_TURNS) {
      this.historyTurns.splice(0, this.historyTurns.length - MAX_HISTORY_TURNS);
    }
  }

  private flushPendingUserTranscript(): void {
    if (!this.pendingUserTranscriptId) return;
    const rawText = this.pendingUserTranscriptText.trim();
    const id = this.pendingUserTranscriptId;
    const wasEmitted = this.pendingUserTranscriptEmitted;
    this.pendingUserTranscriptId = null;
    this.pendingUserTranscriptText = "";
    this.pendingUserTranscriptEmitted = false;

    const filtered = filterUserTranscript(rawText);
    if (filtered.accepted && !isPlaceholderTranscriptText(filtered.text)) {
      this.clearRejectedTurnSuppression();
      this.hasValidClinicianTurn = true;
      this.serverTurnInterrupted = false;
      this.pushHistoryTurn("student", filtered.text);
      this.onTranscript?.({
        id,
        speaker: "student",
        text: filtered.text,
        isFinal: true,
        timestamp: Date.now(),
        source: "voice",
      });
    } else {
      if (wasEmitted) {
        this.onTranscriptRetract?.({
          id,
          speaker: "student",
          reason: filtered.reason ?? "filtered",
        });
      }
      if (rawText.length > 0) {
        if (!this.hasValidClinicianTurn) {
          this.activateRejectedTurnSuppression();
          this.audioPlayer?.interrupt();
          this.discardPendingAssistantTurn();
        }
        this.onTelemetryEvent?.({
          type: "vad_false_trigger",
          provider: this.provider,
          message: rawText,
          meta: { reason: filtered.reason ?? "filtered" },
        });
      }
    }
  }

  private discardPendingAssistantTurn(): void {
    const id = this.pendingAssistantTranscriptId;
    this.pendingAssistantTranscriptId = null;
    this.pendingAssistantTranscriptText = "";
    if (id) {
      this.onTranscriptRetract?.({
        id,
        speaker: "patient",
        reason: "rejected_user_turn",
      });
    }
  }

  private flushPendingAssistantTranscript(): void {
    if (!this.pendingAssistantTranscriptId) return;
    const text = sanitizePatientOutput(
      this.pendingAssistantTranscriptText.trim()
    );
    const id = this.pendingAssistantTranscriptId;
    this.pendingAssistantTranscriptId = null;
    this.pendingAssistantTranscriptText = "";

    if (!isPlaceholderTranscriptText(text)) {
      this.pushHistoryTurn("patient", text);
      this.onTranscript?.({
        id,
        speaker: "patient",
        text,
        isFinal: true,
        timestamp: Date.now(),
        source: "voice",
      });
    }
  }

  private async cleanupResources(): Promise<void> {
    this.markSetupComplete();
    this.setupCompletePromise = null;
    this.flushPendingUserTranscript();
    this.flushPendingAssistantTranscript();
    this.pendingLatencyStartMs = null;
    this.pendingTurnStartMs = null;
    this.ttfaRecordedForTurn = false;
    this.turnInFlight = false;
    this.suppressMicUntilMs = 0;
    this.serverModelTurnActive = false;
    this.suppressInterruptedTurnAudio = false;
    this.clearRejectedTurnSuppression();
    this.hasValidClinicianTurn = false;
    this.turnHasModelOutput = false;
    this.serverTurnInterrupted = false;
    this.pendingUserTranscriptEmitted = false;

    if (this.session) {
      const s = this.session;
      this.session = null;
      try {
        s.close();
      } catch {
        // Ignore already-closed WebSocket
      }
    }

    if (this.micCapture) {
      const mic = this.micCapture;
      this.micCapture = null;
      await mic.stop();
    }

    if (this.audioPlayer) {
      const player = this.audioPlayer;
      this.audioPlayer = null;
      await player.dispose();
    }

    if (isMobileBrowser()) {
      restorePlaybackAudioSession();
    }

    this.onAudioAmplitude?.(0);
    this.onAudioBands?.(ZERO_AUDIO_BANDS);
  }
}
