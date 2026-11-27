import type {
  VoiceAdapter,
  VoiceAdapterConfig,
  VoiceConnectionState,
} from "./types";

/**
 * OpenAI Realtime WebRTC adapter.
 * Connects via ephemeral client token minted by a server route so OPENAI_API_KEY
 * never leaves the server.
 */
export class OpenAIRealtimeWebRTCAdapter implements VoiceAdapter {
  readonly mode = "webrtc" as const;
  private _state: VoiceConnectionState = "idle";
  private readonly config: VoiceAdapterConfig;

  constructor(config: VoiceAdapterConfig) {
    this.config = config;
  }

  get state(): VoiceConnectionState {
    return this._state;
  }

  async connect(): Promise<void> {
    this._state = "connecting";
    // TODO: Fetch ephemeral token from /api/realtime/session, create RTCPeerConnection,
    // attach microphone MediaStream, and wire data channel events to config.eventBus.
    void this.config;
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
        source: "voice",
      },
    });
  }

  setMuted(muted: boolean): void {
    void muted;
  }
}
