import { MediaStreamAmplitudeMonitor } from "./audioIO";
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

interface OpenAITokenResponse {
  clientSecret: string;
  model: string;
  voice: string;
}

interface OpenAIRealtimeEvent {
  type: string;
  item_id?: string;
  response_id?: string;
  call_id?: string;
  name?: string;
  arguments?: string;
  delta?: string;
  transcript?: string;
  text?: string;
  response?: {
    id?: string;
  };
  error?: {
    message?: string;
  };
}

interface PendingTranscriptEntry {
  id: string;
  text: string;
}

export class OpenAIRealtimeAdapter implements VoiceAdapter {
  readonly provider = "openai" as const;

  onTranscript?: VoiceAdapterCallbacks["onTranscript"];
  onEmotion?: VoiceAdapterCallbacks["onEmotion"];
  onAudioAmplitude?: VoiceAdapterCallbacks["onAudioAmplitude"];
  onLatency?: VoiceAdapterCallbacks["onLatency"];
  onStatusChange?: VoiceAdapterCallbacks["onStatusChange"];
  onError?: VoiceAdapterCallbacks["onError"];

  private _status: VoiceStatus = "idle";
  private _isMuted = false;

  private peerConnection: RTCPeerConnection | null = null;
  private dataChannel: RTCDataChannel | null = null;
  private localStream: MediaStream | null = null;
  private remoteAudioEl: HTMLAudioElement | null = null;
  private amplitudeMonitor: MediaStreamAmplitudeMonitor | null = null;

  private connectSeq = 0;
  private manualDisconnect = false;
  private pendingLatencyStartMs: number | null = null;
  private isResponseActive = false;
  private currentResponseHasOutput = false;
  private pendingToolResponseNeedsReply = false;

  private userTranscripts = new Map<string, PendingTranscriptEntry>();
  private assistantTranscripts = new Map<string, PendingTranscriptEntry>();

  constructor(callbacks?: VoiceAdapterCallbacks) {
    if (callbacks) {
      this.onTranscript = callbacks.onTranscript;
      this.onEmotion = callbacks.onEmotion;
      this.onAudioAmplitude = callbacks.onAudioAmplitude;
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
    this.currentResponseHasOutput = false;
    this.pendingToolResponseNeedsReply = false;

    if (typeof config.initialMuted === "boolean") {
      this._isMuted = config.initialMuted;
    }

    this.setStatus("connecting");

    let connected = false;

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
          systemPrompt: enrichedPrompt,
          voiceName: resolvedVoice,
        }),
      });

      const tokenJson = (await tokenRes.json().catch(() => ({}))) as Partial<
        OpenAITokenResponse & {
          error?: string;
          endpointUsed?: "client_secrets" | "sessions";
        }
      >;

      if (!tokenRes.ok || !tokenJson.clientSecret || !tokenJson.model) {
        throw new Error(
          tokenJson.error ??
            `Failed to fetch OpenAI Realtime session token (HTTP ${tokenRes.status}).`
        );
      }

      if (seq !== this.connectSeq || this.manualDisconnect) {
        await this.cleanupResources();
        return;
      }

      const localStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      if (seq !== this.connectSeq || this.manualDisconnect) {
        for (const track of localStream.getTracks()) track.stop();
        await this.cleanupResources();
        return;
      }

      this.localStream = localStream;
      this.applyTrackMuteState();

      const pc = new RTCPeerConnection();
      this.peerConnection = pc;

      pc.ontrack = (event) => {
        if (seq !== this.connectSeq) return;
        const remoteStream =
          event.streams[0] ?? new MediaStream([event.track]);

        if (!this.remoteAudioEl && typeof document !== "undefined") {
          const audioEl = document.createElement("audio");
          audioEl.autoplay = true;
          audioEl.setAttribute("playsinline", "true");
          this.remoteAudioEl = audioEl;
        }

        if (this.remoteAudioEl) {
          this.remoteAudioEl.srcObject = remoteStream;
          void this.remoteAudioEl.play().catch(() => {});
        }

        if (this.amplitudeMonitor) {
          void this.amplitudeMonitor.stop();
        }
        this.amplitudeMonitor = new MediaStreamAmplitudeMonitor(
          remoteStream,
          (amp) => {
            this.onAudioAmplitude?.(amp);
          }
        );
      };

      for (const track of localStream.getTracks()) {
        pc.addTrack(track, localStream);
      }

      const dc = pc.createDataChannel("oai-events");
      this.dataChannel = dc;

      const dcOpenPromise = new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error("Timed out waiting for OpenAI DataChannel to open."));
        }, 15000);

        const cleanupWait = () => {
          clearTimeout(timeout);
        };

        dc.onopen = () => {
          cleanupWait();
          if (seq !== this.connectSeq) {
            reject(new Error("Connection superseded."));
            return;
          }

          this.sendEvent({
            type: "session.update",
            session: {
              instructions: enrichedPrompt,
              voice: tokenJson.voice ?? resolvedVoice,
              modalities: ["audio", "text"],
              input_audio_transcription: {
                model: "whisper-1",
              },
              turn_detection: {
                type: "server_vad",
                threshold: 0.75,
                prefix_padding_ms: 300,
                silence_duration_ms: 1000,
                create_response: true,
                interrupt_response: true,
              },
              tools: [
                {
                  type: "function",
                  name: SET_EMOTION_TOOL_NAME,
                  description: SET_EMOTION_TOOL_DESCRIPTION,
                  parameters: {
                    type: "object",
                    properties: {
                      emotion: {
                        type: "string",
                        enum: [...VOICE_EMOTIONS],
                        description: "Patient emotional state",
                      },
                      reason: {
                        type: "string",
                        description: "Brief reason for the emotional shift",
                      },
                    },
                    required: ["emotion"],
                    additionalProperties: false,
                  },
                },
              ],
              tool_choice: "auto",
            },
          });

          resolve();
        };

        dc.onerror = () => {
          cleanupWait();
          if (!connected) {
            reject(new Error("OpenAI DataChannel failed during connection."));
          } else if (seq === this.connectSeq && !this.manualDisconnect) {
            this.onError?.(new Error("OpenAI DataChannel error."));
          }
        };

        dc.onclose = () => {
          cleanupWait();
          if (!connected) {
            reject(new Error("OpenAI DataChannel closed before connecting."));
            return;
          }
          if (seq === this.connectSeq && !this.manualDisconnect) {
            void this.cleanupResources().then(() => {
              if (seq === this.connectSeq) {
                this.setStatus("disconnected");
              }
            });
          }
        };

        pc.onconnectionstatechange = () => {
          if (pc.connectionState === "failed") {
            cleanupWait();
            const err = new Error("OpenAI WebRTC connection failed.");
            if (!connected) {
              reject(err);
            } else if (seq === this.connectSeq && !this.manualDisconnect) {
              this.onError?.(err);
              void this.cleanupResources().then(() => {
                if (seq === this.connectSeq) {
                  this.setStatus("error");
                }
              });
            }
          } else if (
            pc.connectionState === "closed" ||
            pc.connectionState === "disconnected"
          ) {
            if (connected && seq === this.connectSeq && !this.manualDisconnect) {
              void this.cleanupResources().then(() => {
                if (seq === this.connectSeq) {
                  this.setStatus("disconnected");
                }
              });
            }
          }
        };
      });

      dc.onmessage = (event: MessageEvent<string>) => {
        if (seq !== this.connectSeq) return;
        try {
          const parsed = JSON.parse(event.data) as OpenAIRealtimeEvent;
          this.handleDataChannelEvent(parsed);
        } catch {
          // Ignore non-JSON frames
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      if (!offer.sdp) {
        throw new Error("Failed to create WebRTC SDP offer.");
      }

      const sdpUrls =
        tokenJson.endpointUsed === "sessions"
          ? [
              `https://api.openai.com/v1/realtime?model=${encodeURIComponent(tokenJson.model)}`,
            ]
          : [
              "https://api.openai.com/v1/realtime/calls",
              `https://api.openai.com/v1/realtime?model=${encodeURIComponent(tokenJson.model)}`,
            ];

      let sdpResponse: Response | null = null;
      let lastSdpErrorText = "";

      for (const sdpUrl of sdpUrls) {
        const res = await fetch(sdpUrl, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${tokenJson.clientSecret}`,
            "Content-Type": "application/sdp",
          },
          body: offer.sdp,
        });

        if (res.ok) {
          sdpResponse = res;
          break;
        }

        lastSdpErrorText = await res.text().catch(() => "");
        if (res.status !== 404 && res.status !== 400) {
          throw new Error(
            `OpenAI Realtime SDP exchange failed (HTTP ${res.status})${lastSdpErrorText ? `: ${lastSdpErrorText}` : "."}`
          );
        }
        sdpResponse = res;
      }

      if (!sdpResponse || !sdpResponse.ok) {
        const status = sdpResponse?.status ?? 502;
        throw new Error(
          `OpenAI Realtime SDP exchange failed (HTTP ${status})${lastSdpErrorText ? `: ${lastSdpErrorText}` : "."}`
        );
      }

      const answerSdp = await sdpResponse.text();
      await pc.setRemoteDescription({
        type: "answer",
        sdp: answerSdp,
      });

      await dcOpenPromise;
      connected = true;

      if (seq !== this.connectSeq || this.manualDisconnect) {
        await this.cleanupResources();
        return;
      }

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

  async disconnect(): Promise<void> {
    this.connectSeq++;
    this.manualDisconnect = true;
    await this.cleanupResources();
    this.setStatus("disconnected");
  }

  async sendText(text: string): Promise<void> {
    const trimmed = text.trim();
    if (!trimmed) return;

    if (
      this._status !== "connected" ||
      !this.dataChannel ||
      this.dataChannel.readyState !== "open"
    ) {
      throw new Error("OpenAI Realtime session is not connected.");
    }

    if (this.isResponseActive) {
      this.sendEvent({ type: "response.cancel" });
    }

    this.onTranscript?.({
      id: crypto.randomUUID(),
      speaker: "student",
      text: trimmed,
      isFinal: true,
      timestamp: Date.now(),
      source: "text",
    });

    this.pendingLatencyStartMs = performance.now();

    this.sendEvent({
      type: "conversation.item.create",
      item: {
        type: "message",
        role: "user",
        content: [{ type: "input_text", text: trimmed }],
      },
    });
    this.sendEvent({ type: "response.create" });
  }

  setMuted(muted: boolean): void {
    this._isMuted = muted;
    this.applyTrackMuteState();
  }

  private applyTrackMuteState(): void {
    if (!this.localStream) return;
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = !this._isMuted;
    }
  }

  private sendEvent(payload: Record<string, unknown>): void {
    if (!this.dataChannel || this.dataChannel.readyState !== "open") return;
    this.dataChannel.send(JSON.stringify(payload));
  }

  private handleDataChannelEvent(event: OpenAIRealtimeEvent): void {
    switch (event.type) {
      case "input_audio_buffer.speech_started": {
        this.pendingLatencyStartMs = null;
        break;
      }

      case "input_audio_buffer.speech_stopped": {
        this.pendingLatencyStartMs = performance.now();
        break;
      }

      case "conversation.item.input_audio_transcription.delta": {
        const key = event.item_id ?? "user-current";
        const delta = event.delta ?? "";
        if (!delta) break;

        const entry = this.userTranscripts.get(key) ?? {
          id: crypto.randomUUID(),
          text: "",
        };
        entry.text += delta;
        this.userTranscripts.set(key, entry);

        this.onTranscript?.({
          id: entry.id,
          speaker: "student",
          text: entry.text.trim(),
          isFinal: false,
          timestamp: Date.now(),
          source: "voice",
        });
        break;
      }

      case "conversation.item.input_audio_transcription.completed": {
        const key = event.item_id ?? "user-current";
        const existing = this.userTranscripts.get(key);
        this.userTranscripts.delete(key);

        const finalText = (event.transcript ?? existing?.text ?? "").trim();
        if (!finalText) break;

        this.onTranscript?.({
          id: existing?.id ?? crypto.randomUUID(),
          speaker: "student",
          text: finalText,
          isFinal: true,
          timestamp: Date.now(),
          source: "voice",
        });
        break;
      }

      case "conversation.item.input_audio_transcription.failed": {
        if (event.item_id) {
          this.userTranscripts.delete(event.item_id);
        }
        break;
      }

      case "response.created": {
        this.isResponseActive = true;
        this.currentResponseHasOutput = false;
        this.pendingToolResponseNeedsReply = false;
        break;
      }

      case "output_audio_buffer.started":
      case "response.audio.delta": {
        this.currentResponseHasOutput = true;
        this.recordFirstOutputLatency();
        break;
      }

      case "response.audio_transcript.delta":
      case "response.text.delta": {
        this.currentResponseHasOutput = true;
        this.recordFirstOutputLatency();

        const key = event.item_id ?? event.response_id ?? "assistant-current";
        const delta = event.delta ?? "";
        if (!delta) break;

        const entry = this.assistantTranscripts.get(key) ?? {
          id: crypto.randomUUID(),
          text: "",
        };
        entry.text += delta;
        this.assistantTranscripts.set(key, entry);

        this.onTranscript?.({
          id: entry.id,
          speaker: "patient",
          text: entry.text.trim(),
          isFinal: false,
          timestamp: Date.now(),
          source: "voice",
        });
        break;
      }

      case "response.audio_transcript.done":
      case "response.text.done": {
        this.currentResponseHasOutput = true;
        const key = event.item_id ?? event.response_id ?? "assistant-current";
        const existing = this.assistantTranscripts.get(key);
        this.assistantTranscripts.delete(key);

        const finalText = (
          event.transcript ??
          event.text ??
          existing?.text ??
          ""
        ).trim();
        if (!finalText) break;

        this.onTranscript?.({
          id: existing?.id ?? crypto.randomUUID(),
          speaker: "patient",
          text: finalText,
          isFinal: true,
          timestamp: Date.now(),
          source: "voice",
        });
        break;
      }

      case "response.function_call_arguments.done": {
        const callId = event.call_id;
        const fnName = event.name;
        if (!callId) break;

        let parsedArgs: Record<string, unknown> = {};
        try {
          parsedArgs = event.arguments
            ? (JSON.parse(event.arguments) as Record<string, unknown>)
            : {};
        } catch {
          parsedArgs = {};
        }

        let toolOutput: Record<string, unknown>;

        if (fnName === SET_EMOTION_TOOL_NAME) {
          const rawEmotion = parsedArgs.emotion;
          const rawReason = parsedArgs.reason;
          const reason =
            typeof rawReason === "string" && rawReason.trim().length > 0
              ? rawReason.trim()
              : undefined;

          if (isVoiceEmotion(rawEmotion)) {
            this.onEmotion?.({
              emotion: rawEmotion,
              reason,
              timestamp: Date.now(),
            });
            toolOutput = { ok: true, emotion: rawEmotion };
          } else {
            toolOutput = {
              ok: false,
              error: `Unsupported emotion '${String(rawEmotion)}'`,
            };
          }
        } else {
          toolOutput = {
            ok: false,
            error: `Unknown function '${fnName ?? "unnamed"}'`,
          };
        }

        this.sendEvent({
          type: "conversation.item.create",
          item: {
            type: "function_call_output",
            call_id: callId,
            output: JSON.stringify(toolOutput),
          },
        });

        this.pendingToolResponseNeedsReply = true;
        if (!this.isResponseActive) {
          this.pendingToolResponseNeedsReply = false;
          this.sendEvent({ type: "response.create" });
        }
        break;
      }

      case "response.done": {
        this.isResponseActive = false;

        if (this.pendingToolResponseNeedsReply && !this.currentResponseHasOutput) {
          this.pendingToolResponseNeedsReply = false;
          this.sendEvent({ type: "response.create" });
        } else {
          this.pendingToolResponseNeedsReply = false;
        }
        break;
      }

      case "error": {
        const message =
          event.error?.message ?? "OpenAI Realtime session error.";
        this.onError?.(new Error(message));
        break;
      }

      default:
        break;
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
    this.currentResponseHasOutput = false;
    this.pendingToolResponseNeedsReply = false;
    this.userTranscripts.clear();
    this.assistantTranscripts.clear();

    if (this.amplitudeMonitor) {
      const monitor = this.amplitudeMonitor;
      this.amplitudeMonitor = null;
      await monitor.stop();
    }

    if (this.remoteAudioEl) {
      this.remoteAudioEl.pause();
      this.remoteAudioEl.srcObject = null;
      this.remoteAudioEl = null;
    }

    if (this.dataChannel) {
      const dc = this.dataChannel;
      this.dataChannel = null;
      dc.onopen = null;
      dc.onmessage = null;
      dc.onerror = null;
      dc.onclose = null;
      try {
        dc.close();
      } catch {
        // Ignore already-closed DataChannel
      }
    }

    if (this.localStream) {
      const stream = this.localStream;
      this.localStream = null;
      for (const track of stream.getTracks()) {
        track.stop();
      }
    }

    if (this.peerConnection) {
      const pc = this.peerConnection;
      this.peerConnection = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      try {
        pc.close();
      } catch {
        // Ignore already-closed PeerConnection
      }
    }

    this.onAudioAmplitude?.(0);
  }
}
