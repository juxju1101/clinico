import type { EmotionState } from "@/types/patient";
import type { AudioVisemeBands } from "./audioIO";
import type {
  AcousticEchoGuard,
  NoiseCalibrationProfile,
} from "./noiseCalibration";
import type { VoiceTelemetryEvent } from "./telemetry";

export type VoiceProvider = "gemini" | "openai";
export type VoiceProviderPreference = VoiceProvider | "auto";

export const DEFAULT_GEMINI_LIVE_MODEL = "gemini-3.8-live";
export const DEFAULT_OPENAI_REALTIME_MODEL =
  "gpt-4o-realtime-preview-2024-12-17";

export type VoiceStatus =
  | "idle"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "disconnected"
  | "error";

export const VOICE_EMOTIONS = [
  "calm",
  "anxious",
  "defensive",
  "in_pain",
  "relieved",
] as const;

export type VoiceEmotion = (typeof VOICE_EMOTIONS)[number];

export interface VoiceHistoryTurn {
  speaker: "student" | "patient";
  text: string;
}

export interface VoiceConnectConfig {
  systemPrompt: string;
  voiceName?: string;
  caseId?: string;
  initialMuted?: boolean;
  /** Prior conversation turns to preserve context across reconnects or provider failovers */
  historyTurns?: VoiceHistoryTurn[];
  /** Optional calibrated room noise profile for adaptive VAD and echo gating */
  noiseProfile?: NoiseCalibrationProfile;
  /** Optional AcousticEchoGuard instance for speaker-bleed suppression during playback */
  echoGuard?: AcousticEchoGuard;
  /** When true, drop mic frames rejected by echoGuard while patient audio is playing */
  gateBleedDuringPlayback?: boolean;
  /** Live predicate reporting whether patient audio is currently playing */
  isPatientSpeaking?: () => boolean;
}

export interface VoiceTranscriptEvent {
  id: string;
  speaker: "student" | "patient";
  text: string;
  isFinal: boolean;
  timestamp: number;
  source: "voice" | "text";
}

export interface VoiceEmotionEvent {
  emotion: VoiceEmotion;
  reason?: string;
  timestamp: number;
}

export interface VoiceAdapterCallbacks {
  onTranscript?: (event: VoiceTranscriptEvent) => void;
  onEmotion?: (event: VoiceEmotionEvent) => void;
  /** 0..1 RMS audio amplitude for real-time avatar lip-sync */
  onAudioAmplitude?: (amplitude: number) => void;
  /** Smoothed 3-band speech spectrum + RMS for multi-viseme lip-sync */
  onAudioBands?: (bands: AudioVisemeBands) => void;
  /** Round-trip response latency in milliseconds */
  onLatency?: (latencyMs: number) => void;
  /** Structured telemetry events for diagnostics and benchmarking */
  onTelemetryEvent?: (
    event: Omit<VoiceTelemetryEvent, "id" | "timestamp"> & {
      id?: string;
      timestamp?: number;
    }
  ) => void;
  onStatusChange?: (status: VoiceStatus) => void;
  onError?: (error: Error) => void;
}

export interface VoiceAdapter extends VoiceAdapterCallbacks {
  readonly provider: VoiceProvider;
  readonly status: VoiceStatus;
  readonly isMuted: boolean;
  readonly lastTurnLatencyMs: number | null;
  connect(config: VoiceConnectConfig): Promise<void>;
  disconnect(): Promise<void>;
  /** Chat fallback inside the active voice session */
  sendText(text: string): Promise<void>;
  /** Optional internal prompt nudge that does not emit a student transcript */
  sendSystemNudge?(prompt: string): Promise<void>;
  /** Immediately interrupt active audio playback (e.g., Spacebar PTT barge-in) */
  interruptPlayback?(source?: string): void;
  /** Push-to-Talk gate for noisy rooms */
  setMuted(muted: boolean): void;
}

const PLACEHOLDER_TRANSCRIPT_RE = /^[.\u2026\s]+$/;

/**
 * Returns true when transcript text is empty, whitespace-only, or consists
 * solely of ellipsis/dot placeholders (e.g. "..." or "…") that must never be
 * stored in the transcript buffer or committed as a finalized turn.
 */
export function isPlaceholderTranscriptText(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.length === 0 || PLACEHOLDER_TRANSCRIPT_RE.test(trimmed);
}

export interface VoiceConfigResponse {
  provider: VoiceProvider;
  availableProviders: {
    gemini: boolean;
    openai: boolean;
  };
  configured: boolean;
}

export const SET_EMOTION_TOOL_NAME = "set_emotion";

export const SET_EMOTION_TOOL_DESCRIPTION =
  "Update the simulated patient's visible emotional state whenever their feelings shift during the consultation.";

const VOICE_EMOTION_SET = new Set<string>(VOICE_EMOTIONS);

export function isVoiceEmotion(value: unknown): value is VoiceEmotion {
  return typeof value === "string" && VOICE_EMOTION_SET.has(value);
}

/**
 * Maps the voice tool emotion enum onto AvatarViewport's EmotionState.
 */
export function voiceEmotionToAvatarEmotion(emotion: VoiceEmotion): EmotionState {
  if (emotion === "calm") {
    return "neutral";
  }
  return emotion;
}

export function enrichSystemPromptWithEmotionTool(systemPrompt: string): string {
  const trimmed = systemPrompt.trim();
  if (trimmed.includes(SET_EMOTION_TOOL_NAME)) {
    return trimmed;
  }

  return [
    trimmed,
    "",
    `Emotional expression tool: whenever your emotional state shifts during the conversation, call the \`${SET_EMOTION_TOOL_NAME}\` function at most once per turn with one of (${VOICE_EMOTIONS.join(", ")}) and a brief reason, then continue speaking in character naturally.`,
  ].join("\n");
}

export function enrichSystemPromptWithHistory(
  systemPrompt: string,
  historyTurns?: readonly VoiceHistoryTurn[]
): string {
  if (!historyTurns || historyTurns.length === 0) {
    return systemPrompt;
  }

  const recap = historyTurns
    .map((t) => ({
      speaker: t.speaker,
      text: t.text.trim(),
    }))
    .filter((t) => t.text.length > 0)
    .map(
      (t) =>
        `${t.speaker === "student" ? "Clinician" : "Patient"}: ${t.text}`
    )
    .join("\n");

  if (!recap) {
    return systemPrompt;
  }

  return `${systemPrompt}\n\n[Resumed consultation context — continue naturally without repeating yourself]\n${recap}`;
}

export const GEMINI_VOICE_NAMES = [
  "Kore",
  "Fenrir",
  "Orus",
  "Zephyr",
  "Charon",
  "Leda",
  "Aoede",
  "Puck",
] as const;

export const OPENAI_VOICE_NAMES = [
  "alloy",
  "ash",
  "ballad",
  "coral",
  "echo",
  "sage",
  "shimmer",
  "verse",
] as const;

const OPENAI_TO_GEMINI_VOICE: Record<string, string> = {
  alloy: "Kore",
  ash: "Fenrir",
  ballad: "Orus",
  coral: "Zephyr",
  echo: "Charon",
  sage: "Leda",
  shimmer: "Aoede",
  verse: "Puck",
};

export const GEMINI_TO_OPENAI_VOICE: Record<string, string> = {
  kore: "alloy",
  fenrir: "ash",
  orus: "ballad",
  zephyr: "coral",
  charon: "echo",
  leda: "sage",
  aoede: "shimmer",
  puck: "verse",
};

const GEMINI_VOICE_BY_LOWER = new Map<string, string>(
  GEMINI_VOICE_NAMES.map((name) => [name.toLowerCase(), name])
);

const OPENAI_VOICE_BY_LOWER = new Map<string, string>(
  OPENAI_VOICE_NAMES.map((name) => [name.toLowerCase(), name])
);

export function resolveGeminiVoiceName(voiceName?: string): string {
  const normalized = voiceName?.trim().toLowerCase();
  if (!normalized) return "Kore";

  const direct = GEMINI_VOICE_BY_LOWER.get(normalized);
  if (direct) return direct;

  return OPENAI_TO_GEMINI_VOICE[normalized] ?? "Kore";
}

export function resolveOpenAIVoiceName(voiceName?: string): string {
  const normalized = voiceName?.trim().toLowerCase();
  if (!normalized) return "alloy";

  const direct = OPENAI_VOICE_BY_LOWER.get(normalized);
  if (direct) return direct;

  return GEMINI_TO_OPENAI_VOICE[normalized] ?? "alloy";
}
