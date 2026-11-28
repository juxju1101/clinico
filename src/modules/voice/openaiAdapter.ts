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
import {
  SET_EMOTION_TOOL_DESCRIPTION,
  SET_EMOTION_TOOL_NAME,
  VOICE_EMOTIONS,
  enrichSystemPromptWithEmotionTool,
  isVoiceEmotion,
  resolveOpenAIVoiceName,
  type VoiceAdapter,
  type VoiceAdapterCallbacks,
  type VoiceConnectConfig,
  type VoiceStatus,
} from "./types";

const OPENAI_GA_REALTIME_MODEL = "gpt-realtime-2.1";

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
  onStatusChange?: VoiceAdapterCallbacks["onStatusChange"];
  onError?: VoiceAdapterCallbacks["onError"];

  private _status: VoiceStatus = "idle";
  private _isMuted = false;

  private session: RealtimeSession | null = null;
  private transport: OpenAIRealtimeWebRTC | null = null;
  private localStream: MediaStream | null = null;
  private remoteAudioEl: HTMLAudioElement | null = null;
  private amplitudeMonitor: MediaStreamAmplitudeMonitor | null = null;

  private connectSeq = 0;
  private manualDisconnect = false;
  private pendingLatencyStartMs: number | null = null;
  private isResponseActive = false;

  private emittedTranscripts = new Map<string, EmittedTranscriptState>();
  private pendingTextMessages: PendingTextMessage[] = [];

  constructor(callbacks?: VoiceAdapterCallbacks) {
    if (callbacks) {
      this.onTranscript = callbacks.onTranscript;
      this.onEmotion = callbacks.onEmotion;
      this.onAudioAmplitude = callbacks.onAudioAmplitude;
      this.onAudioBands = callbacks.onAudioBands;
      this.onLatency = callbacks.onLatency;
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

  private setStatus(status: VoiceStatus): void {
    if (this._status === status) return;
    this._status = status;
    this.onStatusChange?.(status);
  }

  async connect(config: VoiceConnectConfig): Promise<void> {
    const seq = ++this.connectSeq;
    await this.cleanupResources();

    if (seq !== this.connectSeq) return;

    this.manualDisconnect = false;
    this.pendingLatencyStartMs = null;
    this.isResponseActive = false;

    if (typeof config.initialMuted === "boolean") {
      this._isMuted = config.initialMuted;
    }

    this.setStatus("connecting");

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

      const enrichedPrompt = enrichSystemPromptWithEmotionTool(
        config.systemPrompt
      );
      const resolvedVoice = resolveOpenAIVoiceName(config.voiceName);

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

      if (seq !== this.connectSeq || this.manualDisconnect) {
        await this.cleanupResources();
        return;
      }

      const localStream = await acquirePreferredMicrophoneStream();

      if (seq !== this.connectSeq || this.manualDisconnect) {
        for (const track of localStream.getTracks()) track.stop();
        await this.cleanupResources();
        return;
      }

      this.localStream = localStream;
      this.applyTrackMuteState();

      if (!this.remoteAudioEl && typeof document !== "undefined") {
        const audioEl = document.createElement("audio");
        audioEl.autoplay = true;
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
            this.onEmotion?.({
              emotion,
              reason: normalizedReason,
              timestamp: Date.now(),
            });
            return JSON.stringify({ ok: true, emotion });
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

      const session = new RealtimeSession(agent, {
        transport,
        model,
        config: {
          outputModalities: ["audio"],
          audio: {
            input: {
              transcription: {
                model: "whisper-1",
              },
              turnDetection: {
                type: "server_vad",
                threshold: 0.75,
                prefixPaddingMs: 300,
                silenceDurationMs: 1000,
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
        await this.cleanupResources();
        return;
      }

      session.mute(this._isMuted);
      this.setStatus("connected");
    } catch (err) {
      const error =
        err instanceof Error
          ? err
          : new Error("Failed to connect to OpenAI Realtime.");
      await this.cleanupResources();
      if (seq === this.connectSeq) {
        this.setStatus("error");
        this.onError?.(error);
      }
      throw error;
    }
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
    });

    session.on("audio_start", () => {
      if (seq !== this.connectSeq) return;
      this.recordFirstOutputLatency();
    });

    session.on("history_updated", (history) => {
      if (seq !== this.connectSeq) return;
      this.handleHistoryUpdated(history);
    });

    session.on("transport_event", (event) => {
      if (seq !== this.connectSeq) return;
      if (event.type === "input_audio_buffer.speech_started") {
        this.pendingLatencyStartMs = null;
      } else if (event.type === "input_audio_buffer.speech_stopped") {
        this.pendingLatencyStartMs = performance.now();
      }
    });

    session.on("error", (sessionError) => {
      if (seq !== this.connectSeq || this.manualDisconnect) return;
      this.onError?.(normalizeSessionError(sessionError));
    });

    transport.on("disconnected", () => {
      if (seq !== this.connectSeq || this.manualDisconnect) return;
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

      const { text, hasInputText } = extractMessageText(item);
      if (!text) continue;

      const speaker = item.role === "user" ? "student" : "patient";
      const isFinal = item.status === "completed";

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
        const pendingIdx = this.pendingTextMessages.findIndex(
          (pending) => pending.text === text
        );
        if (pendingIdx !== -1) {
          const [matched] = this.pendingTextMessages.splice(pendingIdx, 1);
          id = matched.id;
          source = "text";
        }
      }

      const resolvedId = id ?? crypto.randomUUID();
      this.emittedTranscripts.set(item.itemId, {
        id: resolvedId,
        text,
        isFinal,
        source,
      });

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
    await this.cleanupResources();
    this.setStatus("disconnected");
  }

  async sendText(text: string): Promise<void> {
    const trimmed = text.trim();
    if (!trimmed) return;

    if (this._status !== "connected" || !this.session) {
      throw new Error("OpenAI Realtime session is not connected.");
    }

    if (this.isResponseActive) {
      this.session.interrupt();
    }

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

    this.pendingLatencyStartMs = performance.now();
    this.session.sendMessage(trimmed);
  }

  setMuted(muted: boolean): void {
    this._isMuted = muted;
    this.applyTrackMuteState();
    this.session?.mute(muted);
  }

  private applyTrackMuteState(): void {
    if (!this.localStream) return;
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = !this._isMuted;
    }
  }

  private recordFirstOutputLatency(): void {
    if (this.pendingLatencyStartMs === null) return;
    const latency = Math.max(
      0,
      Math.round(performance.now() - this.pendingLatencyStartMs)
    );
    this.pendingLatencyStartMs = null;
    this.onLatency?.(latency);
  }

  private async cleanupResources(): Promise<void> {
    this.pendingLatencyStartMs = null;
    this.isResponseActive = false;
    this.emittedTranscripts.clear();
    this.pendingTextMessages = [];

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
