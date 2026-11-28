import {
  OpenAIRealtimeWebRTC,
  RealtimeAgent,
  RealtimeSession,
  tool,
  type RealtimeItem,
  type RealtimeMessageItem,
} from "@openai/agents/realtime";
import { z } from "zod";
import {
  MediaStreamAmplitudeMonitor,
  ZERO_AUDIO_BANDS,
  acquirePreferredMicrophoneStream,
} from "./audioIO";
import { sanitizePatientOutput } from "./outputSanitizer";
import { filterUserTranscript } from "./transcriptFilter";
import {
  SET_EMOTION_TOOL_DESCRIPTION,
  SET_EMOTION_TOOL_NAME,
  VOICE_EMOTIONS,
  enrichSystemPromptWithEmotionTool,
  enrichSystemPromptWithHistory,
  isVoiceEmotion,
  resolveOpenAIVoiceName,
  type VoiceAdapter,
  type VoiceAdapterCallbacks,
  type VoiceConnectConfig,
  type VoiceHistoryTurn,
  type VoiceStatus,
} from "./types";

const OPENAI_GA_REALTIME_MODEL = "gpt-realtime-2.1";
const MAX_HISTORY_TURNS = 20;
const RECONNECT_DELAYS_MS = [500, 1500, 3000] as const;

interface OpenAITokenResponse {
  clientSecret: string;
  model?: string;
}

interface EmittedTranscriptState {
  id: string;
  text: string;
  isFinal: boolean;
  source: "voice" | "text";
}

interface PendingTextMessage {
  id: string;
  text: string;
}

function extractMessageText(item: RealtimeMessageItem): {
  text: string;
  hasInputText: boolean;
} {
  const parts: string[] = [];
  let hasInputText = false;

  for (const part of item.content) {
    if (part.type === "input_text") {
      hasInputText = true;
      if (part.text) parts.push(part.text);
    } else if (part.type === "output_text") {
      if (part.text) parts.push(part.text);
    } else if (part.type === "input_audio" || part.type === "output_audio") {
      if (part.transcript) parts.push(part.transcript);
    }
  }

  return {
    text: parts.join(" ").trim(),
    hasInputText,
  };
}

function normalizeSessionError(err: unknown): Error {
  if (err instanceof Error) return err;
  if (err && typeof err === "object") {
    const record = err as Record<string, unknown>;
    if (record.error) return normalizeSessionError(record.error);
    if (typeof record.message === "string" && record.message.trim()) {
      return new Error(record.message);
    }
  }
  if (typeof err === "string" && err.trim()) {
    return new Error(err);
  }
  return new Error("OpenAI Realtime session error.");
}

export class OpenAIRealtimeAdapter implements VoiceAdapter {
  readonly provider = "openai" as const;

  onTranscript?: VoiceAdapterCallbacks["onTranscript"];
  onEmotion?: VoiceAdapterCallbacks["onEmotion"];
  onAudioAmplitude?: VoiceAdapterCallbacks["onAudioAmplitude"];
  onAudioBands?: VoiceAdapterCallbacks["onAudioBands"];
  onLatency?: VoiceAdapterCallbacks["onLatency"];
  onTelemetryEvent?: VoiceAdapterCallbacks["onTelemetryEvent"];
  onStatusChange?: VoiceAdapterCallbacks["onStatusChange"];
  onError?: VoiceAdapterCallbacks["onError"];

  private _status: VoiceStatus = "idle";
  private _isMuted = false;
  private _isOutputMuted = false;
  private _activeVoice = "alloy";
  private _lastTurnLatencyMs: number | null = null;

  private session: RealtimeSession | null = null;
  private transport: OpenAIRealtimeWebRTC | null = null;
  private localStream: MediaStream | null = null;
  private remoteAudioEl: HTMLAudioElement | null = null;
  private amplitudeMonitor: MediaStreamAmplitudeMonitor | null = null;

  private connectSeq = 0;
  private manualDisconnect = false;
  private pendingLatencyStartMs: number | null = null;
  private pendingTurnStartMs: number | null = null;
  private ttfaRecordedForTurn = false;
  private connectStartedAtMs: number | null = null;
  private reconnectStartedAtMs: number | null = null;
  private isResponseActive = false;

  private lastConfig: VoiceConnectConfig | null = null;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private historyTurns: VoiceHistoryTurn[] = [];
  private emotionEmittedThisTurn: string | null = null;

  private emittedTranscripts = new Map<string, EmittedTranscriptState>();
  private pendingTextMessages: PendingTextMessage[] = [];
  private pendingSystemNudges: string[] = [];

  constructor(callbacks?: VoiceAdapterCallbacks) {
    if (callbacks) {
      this.onTranscript = callbacks.onTranscript;
      this.onEmotion = callbacks.onEmotion;
      this.onAudioAmplitude = callbacks.onAudioAmplitude;
      this.onAudioBands = callbacks.onAudioBands;
      this.onLatency = callbacks.onLatency;
      this.onTelemetryEvent = callbacks.onTelemetryEvent;
      this.onStatusChange = callbacks.onStatusChange;
      this.onError = callbacks.onError;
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
    this.reconnectAttempts = 0;
    this.historyTurns = config.historyTurns
      ? config.historyTurns.slice(-MAX_HISTORY_TURNS)
      : [];
    this.emotionEmittedThisTurn = null;
    this.pendingLatencyStartMs = null;
    this.pendingTurnStartMs = null;
    this.ttfaRecordedForTurn = false;
    this.connectStartedAtMs = performance.now();
    this.reconnectStartedAtMs = null;
    this._lastTurnLatencyMs = null;
    this.isResponseActive = false;
    this.onTelemetryEvent?.({
      type: "session_connect_start",
      provider: this.provider,
      message: "Starting OpenAI Realtime session",
    });

    if (typeof config.initialMuted === "boolean") {
      this._isMuted = config.initialMuted;
    }

    this.setStatus("connecting");
    await this.establishSession(seq, config, { isReconnect: false });
  }

  private async establishSession(
    seq: number,
    config: VoiceConnectConfig,
    options: { isReconnect: boolean }
  ): Promise<void> {
    try {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia ||
        typeof RTCPeerConnection === "undefined"
      ) {
        throw new Error(
          "WebRTC microphone audio is not supported in this browser."
        );
      }

      let enrichedPrompt = enrichSystemPromptWithEmotionTool(
        config.systemPrompt
      );
      if (this.historyTurns.length > 0) {
        enrichedPrompt = enrichSystemPromptWithHistory(
          enrichedPrompt,
          this.historyTurns
        );
      }
      const resolvedVoice = resolveOpenAIVoiceName(config.voiceName);
      this._activeVoice = resolvedVoice;

      const tokenRes = await fetch("/api/voice/openai-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: OPENAI_GA_REALTIME_MODEL,
        }),
      });

      const tokenJson = (await tokenRes.json().catch(() => ({}))) as Partial<
        OpenAITokenResponse & { error?: string }
      >;

      if (!tokenRes.ok || !tokenJson.clientSecret) {
        throw new Error(
          tokenJson.error ??
            `Failed to fetch OpenAI Realtime session token (HTTP ${tokenRes.status}).`
        );
      }

      if (seq !== this.connectSeq) return;
      if (this.manualDisconnect) {
        await this.cleanupResources();
        return;
      }

      const localStream = await acquirePreferredMicrophoneStream();

      if (seq !== this.connectSeq) {
        for (const track of localStream.getTracks()) track.stop();
        return;
      }
      if (this.manualDisconnect) {
        for (const track of localStream.getTracks()) track.stop();
        await this.cleanupResources();
        return;
      }

      this.localStream = localStream;
      this.applyTrackMuteState();

      if (!this.remoteAudioEl && typeof document !== "undefined") {
        const audioEl = document.createElement("audio");
        audioEl.autoplay = true;
        audioEl.muted = this._isOutputMuted;
        audioEl.setAttribute("playsinline", "true");
        this.remoteAudioEl = audioEl;
      }

      const setEmotionTool = tool({
        name: SET_EMOTION_TOOL_NAME,
        description: SET_EMOTION_TOOL_DESCRIPTION,
        parameters: z.object({
          emotion: z.enum(VOICE_EMOTIONS).describe("Patient emotional state"),
          reason: z
            .string()
            .nullable()
            .optional()
            .describe("Brief reason for the emotional shift"),
        }),
        execute: async ({ emotion, reason }) => {
          const normalizedReason =
            typeof reason === "string" && reason.trim().length > 0
              ? reason.trim()
              : undefined;

          if (isVoiceEmotion(emotion)) {
            const isDuplicate = this.emotionEmittedThisTurn !== null;
            if (!isDuplicate) {
              this.emotionEmittedThisTurn = emotion;
              this.onEmotion?.({
                emotion,
                reason: normalizedReason,
                timestamp: Date.now(),
              });
              this.onTelemetryEvent?.({
                type: "emotion_tool",
                provider: this.provider,
                message: `Emotion updated to ${emotion}`,
                meta: { emotion, reason: normalizedReason ?? null },
              });
            }
            return JSON.stringify({
              ok: true,
              emotion,
              deduplicated: isDuplicate,
            });
          }

          return JSON.stringify({
            ok: false,
            error: `Unsupported emotion '${String(emotion)}'`,
          });
        },
      });

      const agent = new RealtimeAgent({
        name: "patient",
        instructions: enrichedPrompt,
        voice: resolvedVoice,
        tools: [setEmotionTool],
      });

      const transport = new OpenAIRealtimeWebRTC({
        audioElement: this.remoteAudioEl ?? undefined,
        mediaStream: localStream,
        changePeerConnection: (pc) => {
          pc.addEventListener("track", (event) => {
            if (seq !== this.connectSeq) return;
            const remoteStream =
              event.streams[0] ?? new MediaStream([event.track]);

            if (this.amplitudeMonitor) {
              void this.amplitudeMonitor.stop();
            }
            this.amplitudeMonitor = new MediaStreamAmplitudeMonitor(
              remoteStream,
              (amp) => {
                this.onAudioAmplitude?.(amp);
              },
              (bands) => {
                this.onAudioBands?.(bands);
              }
            );
          });
          return pc;
        },
      });
      this.transport = transport;

      const model = tokenJson.model?.trim() || OPENAI_GA_REALTIME_MODEL;

      const vadThreshold = config.noiseProfile
        ? Math.min(0.92, Math.max(0.55, Number((0.65 + config.noiseProfile.vadThresholdRms * 1.5).toFixed(2))))
        : 0.75;
      const vadSilenceMs = config.noiseProfile
        ? Math.min(1900, Math.max(1500, Math.round(config.noiseProfile.vadHoldTimeMs * 4.2)))
        : 1650;

      const session = new RealtimeSession(agent, {
        transport,
        model,
        config: {
          outputModalities: ["audio"],
          audio: {
            input: {
              transcription: {
                model: "whisper-1",
                language: "en",
              },
              turnDetection: {
                type: "server_vad",
                threshold: vadThreshold,
                prefixPaddingMs: 300,
                silenceDurationMs: vadSilenceMs,
                createResponse: true,
                interruptResponse: true,
              },
            },
            output: {
              voice: resolvedVoice,
            },
          },
        },
      });
      this.session = session;

      this.wireSessionEvents(session, transport, seq);

      await session.connect({
        apiKey: tokenJson.clientSecret,
        model,
      });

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

      this.reconnectAttempts = 0;
      session.mute(this._isMuted);
      this.setStatus("connected");
      const nowMs = performance.now();
      if (options.isReconnect && this.reconnectStartedAtMs !== null) {
        const recoveryMs = Math.max(0, nowMs - this.reconnectStartedAtMs);
        this.reconnectStartedAtMs = null;
        this.onTelemetryEvent?.({
          type: "reconnect_recovered",
          provider: this.provider,
          durationMs: recoveryMs,
          message: "OpenAI Realtime session reconnected",
        });
      } else if (this.connectStartedAtMs !== null) {
        const connectMs = Math.max(0, nowMs - this.connectStartedAtMs);
        this.connectStartedAtMs = null;
        this.onTelemetryEvent?.({
          type: "session_connected",
          provider: this.provider,
          durationMs: connectMs,
          message: "OpenAI Realtime connected",
        });
      }
    } catch (err) {
      const error =
        err instanceof Error
          ? err
          : new Error("Failed to connect to OpenAI Realtime.");
      if (
        options.isReconnect &&
        seq === this.connectSeq &&
        !this.manualDisconnect &&
        this.reconnectAttempts < RECONNECT_DELAYS_MS.length
      ) {
        this.scheduleReconnect(seq, error.message);
        return;
      }
      if (this.reconnectStartedAtMs !== null) {
        const failedAfterMs = Math.max(
          0,
          performance.now() - this.reconnectStartedAtMs
        );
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

  private scheduleReconnect(seq: number, reason?: string): void {
    if (
      this.reconnectTimer !== null ||
      seq !== this.connectSeq ||
      this.manualDisconnect ||
      !this.lastConfig
    ) {
      return;
    }

    const attempt = this.reconnectAttempts;
    const delayMs = RECONNECT_DELAYS_MS[attempt] ?? 3000;
    this.reconnectAttempts = attempt + 1;
    if (this.reconnectStartedAtMs === null) {
      this.reconnectStartedAtMs = performance.now();
    }
    this.onTelemetryEvent?.({
      type: "reconnect_start",
      provider: this.provider,
      message: reason ?? "Unexpected WebRTC disconnect",
      meta: { attempt: attempt + 1, delayMs },
    });
    this.setStatus("reconnecting");

    const config = this.lastConfig;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (seq !== this.connectSeq || this.manualDisconnect) return;
      void this.cleanupResources()
        .then(() => {
          if (seq !== this.connectSeq || this.manualDisconnect) return;
          return this.establishSession(seq, config, { isReconnect: true });
        })
        .catch((err) => {
          if (seq !== this.connectSeq || this.manualDisconnect) return;
          const message =
            err instanceof Error
              ? err.message
              : reason || "OpenAI Realtime reconnect failed";
          this.onError?.(new Error(message));
        });
    }, delayMs);
  }

  private wireSessionEvents(
    session: RealtimeSession,
    transport: OpenAIRealtimeWebRTC,
    seq: number
  ): void {
    session.on("agent_start", () => {
      if (seq !== this.connectSeq) return;
      this.isResponseActive = true;
      this.recordFirstOutputLatency();
    });

    session.on("agent_end", () => {
      if (seq !== this.connectSeq) return;
      this.isResponseActive = false;
      this.emotionEmittedThisTurn = null;
    });

    session.on("audio_start", () => {
      if (seq !== this.connectSeq) return;
      this.recordFirstOutputLatency();
      if (!this.ttfaRecordedForTurn && this.pendingTurnStartMs !== null) {
        this.ttfaRecordedForTurn = true;
        this.onTelemetryEvent?.({
          type: "ttfa",
          provider: this.provider,
          durationMs: Math.max(0, performance.now() - this.pendingTurnStartMs),
          message: "First OpenAI Realtime audio frame",
        });
      }
    });

    session.on("history_updated", (history) => {
      if (seq !== this.connectSeq) return;
      this.handleHistoryUpdated(history);
    });

    session.on("transport_event", (event) => {
      if (seq !== this.connectSeq) return;
      if (event.type === "input_audio_buffer.speech_started") {
        if (this.isResponseActive) {
          this.onTelemetryEvent?.({
            type: "barge_in",
            provider: this.provider,
            durationMs: 0,
            message: "Student speech interrupted OpenAI Realtime playback",
            meta: { source: "server_vad" },
          });
        }
        this.pendingLatencyStartMs = null;
        this.pendingTurnStartMs = null;
        this.ttfaRecordedForTurn = false;
        this.emotionEmittedThisTurn = null;
      } else if (event.type === "input_audio_buffer.speech_stopped") {
        const nowMs = performance.now();
        this.pendingLatencyStartMs = nowMs;
        this.pendingTurnStartMs = nowMs;
        this.ttfaRecordedForTurn = false;
      }
    });

    session.on("error", (sessionError) => {
      if (seq !== this.connectSeq || this.manualDisconnect) return;
      const err = normalizeSessionError(sessionError);
      this.onError?.(err);
      this.onTelemetryEvent?.({
        type: "session_error",
        provider: this.provider,
        message: err.message,
      });
    });

    transport.on("disconnected", () => {
      if (seq !== this.connectSeq || this.manualDisconnect) return;
      if (
        this.lastConfig &&
        this.reconnectAttempts < RECONNECT_DELAYS_MS.length
      ) {
        this.scheduleReconnect(seq, "OpenAI Realtime connection dropped");
        return;
      }
      void this.cleanupResources().then(() => {
        if (seq === this.connectSeq) {
          this.setStatus("disconnected");
        }
      });
    });
  }

  private handleHistoryUpdated(history: RealtimeItem[]): void {
    for (const item of history) {
      if (item.type !== "message") continue;
      if (item.role !== "user" && item.role !== "assistant") continue;

      const { text: rawText, hasInputText } = extractMessageText(item);
      if (!rawText) continue;

      const speaker = item.role === "user" ? "student" : "patient";
      const isFinal = item.status === "completed";

      let text = rawText;
      if (speaker === "student" && !hasInputText) {
        const filtered = filterUserTranscript(rawText);
        if (!filtered.accepted) {
          if (isFinal) {
            this.onTelemetryEvent?.({
              type: "vad_false_trigger",
              provider: this.provider,
              message: rawText,
              meta: { reason: filtered.reason ?? "filtered" },
            });
          }
          continue;
        }
        text = filtered.text;
      } else if (speaker === "patient") {
        text = sanitizePatientOutput(rawText);
        if (!text) continue;
      }

      if (speaker === "patient") {
        this.recordFirstOutputLatency();
      }

      const previous = this.emittedTranscripts.get(item.itemId);
      if (
        previous &&
        previous.text === text &&
        previous.isFinal === isFinal
      ) {
        continue;
      }

      let id = previous?.id;
      let source: "voice" | "text" = previous?.source ?? "voice";

      if (!id && speaker === "student" && hasInputText) {
        const nudgeIdx = this.pendingSystemNudges.findIndex(
          (nudge) => nudge === text
        );
        if (nudgeIdx !== -1) {
          this.pendingSystemNudges.splice(nudgeIdx, 1);
          this.emittedTranscripts.set(item.itemId, {
            id: `nudge-${item.itemId}`,
            text,
            isFinal,
            source: "text",
          });
          continue;
        }

        const pendingIdx = this.pendingTextMessages.findIndex(
          (pending) => pending.text === text
        );
        if (pendingIdx !== -1) {
          const [matched] = this.pendingTextMessages.splice(pendingIdx, 1);
          id = matched.id;
          source = "text";
        }
      }

      if (previous?.id.startsWith("nudge-")) {
        continue;
      }

      const resolvedId = id ?? crypto.randomUUID();
      this.emittedTranscripts.set(item.itemId, {
        id: resolvedId,
        text,
        isFinal,
        source,
      });

      if (isFinal && !previous?.isFinal && source !== "text") {
        this.pushHistoryTurn(speaker, text);
      }

      this.onTranscript?.({
        id: resolvedId,
        speaker,
        text,
        isFinal,
        timestamp: Date.now(),
        source,
      });
    }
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

    if (this._status !== "connected" || !this.session) {
      throw new Error("OpenAI Realtime session is not connected.");
    }

    if (this.isResponseActive) {
      const interruptStartMs = performance.now();
      this.session.interrupt();
      this.onTelemetryEvent?.({
        type: "barge_in",
        provider: this.provider,
        durationMs: Math.max(0, performance.now() - interruptStartMs),
        message: "Client text turn interrupted audio playback",
        meta: { source: "client_send_text" },
      });
    }

    this.emotionEmittedThisTurn = null;
    this.pushHistoryTurn("student", trimmed);

    const id = crypto.randomUUID();
    this.pendingTextMessages.push({ id, text: trimmed });

    this.onTranscript?.({
      id,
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
    this.session.sendMessage(trimmed);
  }

  async sendSystemNudge(prompt: string): Promise<void> {
    const trimmed = prompt.trim();
    if (!trimmed || !this.session || this._status !== "connected") {
      return;
    }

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
    this.pendingSystemNudges.push(trimmed);
    this.session.sendMessage(trimmed);
  }

  setMuted(muted: boolean): void {
    const wasMuted = this._isMuted;
    this._isMuted = muted;
    this.applyTrackMuteState();
    this.session?.mute(muted);

    if (
      !wasMuted &&
      muted &&
      this._status === "connected" &&
      this.pendingLatencyStartMs === null
    ) {
      const nowMs = performance.now();
      this.pendingLatencyStartMs = nowMs;
      this.pendingTurnStartMs = nowMs;
      this.ttfaRecordedForTurn = false;
    }
  }

  setOutputMuted(muted: boolean): void {
    this._isOutputMuted = muted;
    if (this.remoteAudioEl) {
      this.remoteAudioEl.muted = muted;
    }
  }

  resumeOutputAudio(): void {
    if (this.remoteAudioEl && this.remoteAudioEl.paused && !this._isOutputMuted) {
      void this.remoteAudioEl.play().catch(() => {});
    }
  }

  private applyTrackMuteState(): void {
    if (!this.localStream) return;
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = !this._isMuted;
    }
  }

  private pushHistoryTurn(speaker: "student" | "patient", text: string): void {
    this.historyTurns.push({ speaker, text });
    if (this.historyTurns.length > MAX_HISTORY_TURNS) {
      this.historyTurns.splice(0, this.historyTurns.length - MAX_HISTORY_TURNS);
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
    this.onTelemetryEvent?.({
      type: "turn_latency",
      provider: this.provider,
      durationMs: latency,
      message: "First OpenAI Realtime response output",
    });
  }

  private async cleanupResources(): Promise<void> {
    this.pendingLatencyStartMs = null;
    this.isResponseActive = false;
    this.emittedTranscripts.clear();
    this.pendingTextMessages = [];
    this.pendingSystemNudges = [];

    if (this.amplitudeMonitor) {
      const monitor = this.amplitudeMonitor;
      this.amplitudeMonitor = null;
      await monitor.stop();
    }

    if (this.session) {
      const session = this.session;
      this.session = null;
      try {
        session.close();
      } catch {
        // Ignore already-closed session
      }
    }

    if (this.transport) {
      const transport = this.transport;
      this.transport = null;
      try {
        transport.close();
      } catch {
        // Ignore already-closed transport
      }
    }

    if (this.remoteAudioEl) {
      this.remoteAudioEl.pause();
      this.remoteAudioEl.srcObject = null;
      this.remoteAudioEl = null;
    }

    if (this.localStream) {
      const stream = this.localStream;
      this.localStream = null;
      for (const track of stream.getTracks()) {
        track.stop();
      }
    }

    this.onAudioAmplitude?.(0);
    this.onAudioBands?.(ZERO_AUDIO_BANDS);
  }
}
