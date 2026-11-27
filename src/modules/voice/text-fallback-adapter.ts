import type {
  VoiceAdapter,
  VoiceAdapterConfig,
  VoiceConnectionState,
} from "./types";

/**
 * Text chat fallback adapter when WebRTC / microphone is unavailable.
 * Emits the exact same TRANSCRIPT_UPDATE events as the Realtime WebRTC adapter.
 */
export class TextFallbackAdapter implements VoiceAdapter {
  readonly mode = "text" as const;
  private _state: VoiceConnectionState = "idle";
  private readonly config: VoiceAdapterConfig;

  constructor(config: VoiceAdapterConfig) {
    this.config = config;
  }

  get state(): VoiceConnectionState {
    return this._state;
  }

  async connect(): Promise<void> {
    this._state = "connected";
  }

  async disconnect(): Promise<void> {
    this._state = "disconnected";
  }

  async sendTextMessage(text: string): Promise<void> {
    this.config.eventBus.emit({
      type: "TRANSCRIPT_UPDATE",
      sessionId: this.config.sessionId,
      timestamp: Date.now(),
      payload: {
        id: crypto.randomUUID(),
        speaker: "student",
        text,
        isFinal: true,
        source: "text",
      },
    });

    // TODO: Call /api/chat with sessionId + systemPrompt and emit patient response.
  }
}
