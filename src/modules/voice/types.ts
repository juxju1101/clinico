import type { VipEventBus } from "@/types/events";

export type VoiceTransportMode = "webrtc" | "text";

export type VoiceConnectionState =
  | "idle"
  | "connecting"
  | "connected"
  | "disconnected"
  | "error";

export interface VoiceAdapterConfig {
  sessionId: string;
  eventBus: VipEventBus;
  systemPrompt: string;
  voiceId?: string;
}

export interface VoiceAdapter {
  readonly mode: VoiceTransportMode;
  readonly state: VoiceConnectionState;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  sendTextMessage(text: string): Promise<void>;
  setMuted?(muted: boolean): void;
}
