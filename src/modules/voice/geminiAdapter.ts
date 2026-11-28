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
} from "./audioIO";
import {
  DEFAULT_GEMINI_LIVE_MODEL,
  SET_EMOTION_TOOL_DESCRIPTION,
  SET_EMOTION_TOOL_NAME,
  VOICE_EMOTIONS,
  enrichSystemPromptWithEmotionTool,
  enrichSystemPromptWithHistory,
  isVoiceEmotion,
  resolveGeminiVoiceName,
  type VoiceAdapter,
  type VoiceAdapterCallbacks,
  type VoiceConnectConfig,
  type VoiceHistoryTurn,
  type VoiceStatus,
} from "./types";

interface GeminiTokenResponse {
  token: string;
  model?: string;
}

const MAX_HISTORY_TURNS = 20;
const RECONNECT_DELAYS_MS = [500, 1500, 3000] as const;
const NOISY_HALL_SILENCE_MS = 950;

export class GeminiLiveAdapter implements VoiceAdapter {
  readonly provider = "gemini" as const;

  onTranscript?: VoiceAdapterCallbacks["onTranscript"];
  onEmotion?: VoiceAdapterCallbacks["onEmotion"];
  onAudioAmplitude?: VoiceAdapterCallbacks["onAudioAmplitude"];
  onAudioBands?: VoiceAdapterCallbacks["onAudioBands"];
  onLatency?: VoiceAdapterCallbacks["onLatency"];
  onStatusChange?: VoiceAdapterCallbacks["onStatusChange"];
  onError?: VoiceAdapterCallbacks["onError"];

  private _status: VoiceStatus = "idle";
  private _isMuted = false;
  private _lastTurnLatencyMs: number | null = null;

  private session: Session | null = null;
  private micCapture: MicrophoneCapture | null = null;
  private audioPlayer: PcmAudioPlayer | null = null;

  private connectSeq = 0;
  private manualDisconnect = false;
  private pendingLatencyStartMs: number | null = null;

  private lastConfig: VoiceConnectConfig | null = null;
  private resumptionHandle: string | null = null;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private historyTurns: VoiceHistoryTurn[] = [];
  private emotionEmittedThisTurn: string | null = null;

  private pendingUserTranscriptId: string | null = null;
  private pendingUserTranscriptText = "";
  private pendingAssistantTranscriptId: string | null = null;
  private pendingAssistantTranscriptText = "";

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

  get lastTurnLatencyMs(): number | null {
    return this._lastTurnLatencyMs;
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
    this.resumptionHandle = null;
    this.reconnectAttempts = 0;
    this.historyTurns = config.historyTurns
      ? config.historyTurns.slice(-MAX_HISTORY_TURNS)
      : [];
    this.emotionEmittedThisTurn = null;
    this.pendingLatencyStartMs = null;
    this._lastTurnLatencyMs = null;
    if (typeof config.initialMuted === "boolean") {
      this._isMuted = config.initialMuted;
    }

    this.setStatus("connecting");
    await this.establishSession(seq, config, { isReconnect: false });
  }

  private async establishSession(
    seq: number,
    config: VoiceConnectConfig,
    options: { isReconnect: boolean; includeHistoryFallback?: boolean }
  ): Promise<void> {
    let setupCompleted = false;
    let errorReportedForSession = false;

    try {
      if (!this.audioPlayer) {
        const player = new PcmAudioPlayer(
          (amplitude) => {
            this.onAudioAmplitude?.(amplitude);
          },
          (bands) => {
            this.onAudioBands?.(bands);
          }
        );
        this.audioPlayer = player;
        await player.ensureReady();
      }

      if (seq !== this.connectSeq || this.manualDisconnect) {
        await this.cleanupResources();
        return;
      }

      const tokenRes = await fetch("/api/voice/gemini-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });

      const tokenJson = (await tokenRes.json().catch(() => ({}))) as Partial<
        GeminiTokenResponse & { error?: string }
      >;

      if (!tokenRes.ok || !tokenJson.token) {
        throw new Error(
          tokenJson.error ??
            `Failed to fetch Gemini ephemeral token (HTTP ${tokenRes.status}).`
        );
      }

      const model = tokenJson.model?.trim() || DEFAULT_GEMINI_LIVE_MODEL;

      if (seq !== this.connectSeq || this.manualDisconnect) {
        await this.cleanupResources();
        return;
      }

      const ai = new GoogleGenAI({
        apiKey: tokenJson.token,
        httpOptions: { apiVersion: "v1alpha" },
      });

      const voiceName = resolveGeminiVoiceName(config.voiceName);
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

      const session = await ai.live.connect({
        model,
        config: {
          responseModalities: [Modality.AUDIO],
          systemInstruction: {
            parts: [{ text: systemPrompt }],
          },
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName,
              },
            },
          },
          realtimeInputConfig: {
            automaticActivityDetection: {
              startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_LOW,
              endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_LOW,
              silenceDurationMs: NOISY_HALL_SILENCE_MS,
            },
          },
          sessionResumption: this.resumptionHandle
            ? { handle: this.resumptionHandle }
            : {},
          inputAudioTranscription: {},
          outputAudioTranscription: {},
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
        },
        callbacks: {
          onmessage: (message) => {
            if (seq !== this.connectSeq) return;
            this.handleServerMessage(seq, message);
          },
          onerror: (event) => {
            if (seq !== this.connectSeq || this.manualDisconnect) return;
            if (!setupCompleted) return;
            errorReportedForSession = true;
            const err = new Error(
              event?.message || "Gemini Live WebSocket error."
            );
            this.onError?.(err);
          },
          onclose: (event) => {
            if (seq !== this.connectSeq || this.manualDisconnect) return;
            if (!setupCompleted) return;
            const reason = event?.reason || "Unexpected closure";
            const code = event?.code;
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
        },
      });

      setupCompleted = true;

      if (seq !== this.connectSeq || this.manualDisconnect) {
        try {
          session.close();
        } catch {
          // Ignore close failures during cancelled connect
        }
        await this.cleanupResources();
        return;
      }

      this.session = session;
      this.reconnectAttempts = 0;

      if (!this._isMuted) {
        await this.ensureMicrophoneStarted(seq);

        if (seq !== this.connectSeq || this.manualDisconnect) {
          await this.cleanupResources();
          return;
        }
      }

      this.setStatus("connected");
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
      await this.cleanupResources();
      if (seq === this.connectSeq) {
        this.setStatus("error");
        this.onError?.(error);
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

    const attempt = this.reconnectAttempts;
    const delayMs = RECONNECT_DELAYS_MS[attempt] ?? 3000;
    this.reconnectAttempts = attempt + 1;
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
    await this.cleanupResources();
    this.setStatus("disconnected");
  }

  async sendText(text: string): Promise<void> {
    const trimmed = text.trim();
    if (!trimmed) return;

    if (!this.session || this._status !== "connected") {
      throw new Error("Gemini Live session is not connected.");
    }

    this.audioPlayer?.interrupt();
    this.flushPendingUserTranscript();
    this.flushPendingAssistantTranscript();
    this.emotionEmittedThisTurn = null;
    this.pushHistoryTurn("student", trimmed);

    this.onTranscript?.({
      id: crypto.randomUUID(),
      speaker: "student",
      text: trimmed,
      isFinal: true,
      timestamp: Date.now(),
      source: "text",
    });

    this.pendingLatencyStartMs = performance.now();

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
    this.emotionEmittedThisTurn = null;
    this.session.sendClientContent({
      turns: [{ role: "user", parts: [{ text: trimmed }] }],
      turnComplete: true,
    });
  }

  setMuted(muted: boolean): void {
    const wasMuted = this._isMuted;
    this._isMuted = muted;
    this.micCapture?.setMuted(muted);

    if (
      !muted &&
      this._status === "connected" &&
      !this.micCapture
    ) {
      const seq = this.connectSeq;
      void this.ensureMicrophoneStarted(seq).catch((err) => {
        if (seq !== this.connectSeq) return;
        const error =
          err instanceof Error
            ? err
            : new Error("Failed to start microphone capture.");
        this.onError?.(error);
      });
    }

    if (!wasMuted && muted && this._status === "connected" && this.session) {
      this.pendingLatencyStartMs = performance.now();
      try {
        this.session.sendRealtimeInput({ audioStreamEnd: true });
      } catch {
        // Ignore if socket is already closing
      }
    }
  }

  private async ensureMicrophoneStarted(seq: number): Promise<void> {
    if (this.micCapture) {
      this.micCapture.setMuted(this._isMuted);
      return;
    }

    const mic = new MicrophoneCapture({
      initialMuted: this._isMuted,
      onChunk: (_pcm16, base64) => {
        if (seq !== this.connectSeq || !this.session || this._isMuted) {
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
  }

  private handleServerMessage(seq: number, message: LiveServerMessage): void {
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
      if (serverContent.interrupted) {
        this.audioPlayer?.interrupt();
        this.flushPendingAssistantTranscript();
        this.emotionEmittedThisTurn = null;
        this.pendingLatencyStartMs = null;
      }

      if (serverContent.inputTranscription) {
        const chunk = serverContent.inputTranscription.text ?? "";
        const finished = Boolean(serverContent.inputTranscription.finished);

        if (chunk.length > 0) {
          if (!this.pendingUserTranscriptId) {
            this.pendingUserTranscriptId = crypto.randomUUID();
            this.pendingUserTranscriptText = chunk;
          } else {
            this.pendingUserTranscriptText += chunk;
          }
          this.pendingLatencyStartMs = performance.now();
        }

        if (this.pendingUserTranscriptId && this.pendingUserTranscriptText) {
          this.onTranscript?.({
            id: this.pendingUserTranscriptId,
            speaker: "student",
            text: this.pendingUserTranscriptText.trim(),
            isFinal: finished,
            timestamp: Date.now(),
            source: "voice",
          });
        }

        if (finished) {
          this.pendingUserTranscriptId = null;
          this.pendingUserTranscriptText = "";
        }
      }

      if (serverContent.outputTranscription) {
        this.flushPendingUserTranscript();
        this.recordFirstOutputLatency();

        const chunk = serverContent.outputTranscription.text ?? "";
        const finished = Boolean(serverContent.outputTranscription.finished);

        if (chunk.length > 0) {
          if (!this.pendingAssistantTranscriptId) {
            this.pendingAssistantTranscriptId = crypto.randomUUID();
            this.pendingAssistantTranscriptText = chunk;
          } else {
            this.pendingAssistantTranscriptText += chunk;
          }
        }

        if (
          this.pendingAssistantTranscriptId &&
          this.pendingAssistantTranscriptText
        ) {
          this.onTranscript?.({
            id: this.pendingAssistantTranscriptId,
            speaker: "patient",
            text: this.pendingAssistantTranscriptText.trim(),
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

      const parts = serverContent.modelTurn?.parts;
      if (parts && parts.length > 0) {
        for (const part of parts) {
          if (
            part.inlineData?.data &&
            part.inlineData.mimeType?.startsWith("audio/")
          ) {
            this.flushPendingUserTranscript();
            this.recordFirstOutputLatency();
            this.audioPlayer?.enqueueBase64Pcm16(part.inlineData.data);
          }
        }
      }

      if (serverContent.turnComplete) {
        this.flushPendingUserTranscript();
        this.flushPendingAssistantTranscript();
        this.emotionEmittedThisTurn = null;
      }
    }

    const functionCalls = message.toolCall?.functionCalls;
    if (functionCalls && functionCalls.length > 0 && this.session) {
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
            const isDuplicate = this.emotionEmittedThisTurn !== null;
            if (!isDuplicate) {
              this.emotionEmittedThisTurn = rawEmotion;
              this.onEmotion?.({
                emotion: rawEmotion,
                reason,
                timestamp: Date.now(),
              });
            }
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
      } catch {
        // Ignore send failures if socket closed concurrently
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
    const text = this.pendingUserTranscriptText.trim();
    const id = this.pendingUserTranscriptId;
    this.pendingUserTranscriptId = null;
    this.pendingUserTranscriptText = "";

    if (text.length > 0) {
      this.pushHistoryTurn("student", text);
      this.onTranscript?.({
        id,
        speaker: "student",
        text,
        isFinal: true,
        timestamp: Date.now(),
        source: "voice",
      });
    }
  }

  private flushPendingAssistantTranscript(): void {
    if (!this.pendingAssistantTranscriptId) return;
    const text = this.pendingAssistantTranscriptText.trim();
    const id = this.pendingAssistantTranscriptId;
    this.pendingAssistantTranscriptId = null;
    this.pendingAssistantTranscriptText = "";

    if (text.length > 0) {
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
    this.flushPendingUserTranscript();
    this.flushPendingAssistantTranscript();
    this.pendingLatencyStartMs = null;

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

    this.onAudioAmplitude?.(0);
    this.onAudioBands?.(ZERO_AUDIO_BANDS);
  }
}
