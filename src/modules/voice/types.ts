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
  model: string;
  curatedVoices: readonly CuratedGeminiVoice[];
  activeVoice: CuratedGeminiVoice;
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

export type CuratedGeminiVoiceName = (typeof GEMINI_VOICE_NAMES)[number];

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

export type OpenAIVoiceName = (typeof OPENAI_VOICE_NAMES)[number];

export interface CuratedGeminiVoice {
  name: CuratedGeminiVoiceName;
  /** Perceived gender presentation for clinical persona matching */
  gender: "female" | "male";
  /** Age archetype best suited for this voice */
  ageArchetype: "youthful_adult" | "adult" | "mature_adult";
  /** Vocal timbre & affect archetype for clinical interviews */
  affectArchetype: string;
  /** Concise clinical character-fit summary */
  clinicalFit: string;
  /** Clarity tier from Gemini Live voice evaluation */
  clarity: "high";
  /** Corresponding OpenAI Realtime fallback voice */
  openaiFallback: OpenAIVoiceName;
}

/**
 * Curated, high-clarity Gemini Live voice roster with explicit clinical
 * character-fit metadata (age/gender/affect archetypes). Persona-to-voice
 * resolution picks strictly from this catalog.
 */
export const CURATED_GEMINI_VOICES: readonly CuratedGeminiVoice[] = [
  {
    name: "Aoede",
    gender: "female",
    ageArchetype: "adult",
    affectArchetype: "warm, conversational, open",
    clinicalFit: "Adult female — cooperative, anxious, or conversational primary care",
    clarity: "high",
    openaiFallback: "shimmer",
  },
  {
    name: "Kore",
    gender: "female",
    ageArchetype: "mature_adult",
    affectArchetype: "firm, composed, grounded",
    clinicalFit: "Adult/mature female — guarded, stoic, or composed specialist consult",
    clarity: "high",
    openaiFallback: "alloy",
  },
  {
    name: "Zephyr",
    gender: "female",
    ageArchetype: "adult",
    affectArchetype: "bright, articulate, expressive",
    clinicalFit: "Young/adult female — anxious, alert, or high-energy acute presentation",
    clarity: "high",
    openaiFallback: "coral",
  },
  {
    name: "Leda",
    gender: "female",
    ageArchetype: "youthful_adult",
    affectArchetype: "youthful, gentle, tentative",
    clinicalFit: "Adolescent/young adult female — shy, hesitant, or sensitive history",
    clarity: "high",
    openaiFallback: "sage",
  },
  {
    name: "Charon",
    gender: "male",
    ageArchetype: "mature_adult",
    affectArchetype: "deep, steady, measured",
    clinicalFit: "Mature/older male — stoic, chest-pain/ER, or low-affect chronic case",
    clarity: "high",
    openaiFallback: "echo",
  },
  {
    name: "Orus",
    gender: "male",
    ageArchetype: "adult",
    affectArchetype: "firm, direct, matter-of-fact",
    clinicalFit: "Adult male — defensive, skeptical, or terse occupational history",
    clarity: "high",
    openaiFallback: "ballad",
  },
  {
    name: "Fenrir",
    gender: "male",
    ageArchetype: "adult",
    affectArchetype: "intense, excitable, urgent",
    clinicalFit: "Adult male — distressed, agitated, or acute pain/panic presentation",
    clarity: "high",
    openaiFallback: "ash",
  },
  {
    name: "Puck",
    gender: "male",
    ageArchetype: "youthful_adult",
    affectArchetype: "upbeat, youthful, brisk",
    clinicalFit: "Adolescent/young adult male — casual, minimize-symptoms, or sports injury",
    clarity: "high",
    openaiFallback: "verse",
  },
] as const;

const CURATED_VOICE_BY_LOWER = new Map<string, CuratedGeminiVoice>(
  CURATED_GEMINI_VOICES.map((voice) => [voice.name.toLowerCase(), voice])
);

const DEFAULT_CURATED_VOICE: CuratedGeminiVoice = CURATED_GEMINI_VOICES[1]; // Kore

const OPENAI_TO_GEMINI_VOICE: Record<string, CuratedGeminiVoiceName> = {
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

const OPENAI_VOICE_BY_LOWER = new Map<string, string>(
  OPENAI_VOICE_NAMES.map((name) => [name.toLowerCase(), name])
);

export function resolveGeminiVoiceName(
  voiceName?: string,
  devOverride?: string
): CuratedGeminiVoiceName {
  const overrideNormalized = devOverride?.trim().toLowerCase();
  if (overrideNormalized) {
    const overrideDirect = CURATED_VOICE_BY_LOWER.get(overrideNormalized);
    if (overrideDirect) return overrideDirect.name;
    const overrideMapped = OPENAI_TO_GEMINI_VOICE[overrideNormalized];
    if (overrideMapped) return overrideMapped;
  }

  const normalized = voiceName?.trim().toLowerCase();
  if (!normalized) return DEFAULT_CURATED_VOICE.name;

  const direct = CURATED_VOICE_BY_LOWER.get(normalized);
  if (direct) return direct.name;

  return OPENAI_TO_GEMINI_VOICE[normalized] ?? DEFAULT_CURATED_VOICE.name;
}

export function getCuratedGeminiVoice(
  voiceName?: string,
  devOverride?: string
): CuratedGeminiVoice {
  const resolvedName = resolveGeminiVoiceName(voiceName, devOverride);
  return (
    CURATED_VOICE_BY_LOWER.get(resolvedName.toLowerCase()) ??
    DEFAULT_CURATED_VOICE
  );
}

export function resolveCuratedVoiceForPersona(
  persona?: {
    sex?: string;
    age?: number;
    timbre?: string;
    affect?: string;
  },
  devOverride?: string
): CuratedGeminiVoice {
  if (devOverride?.trim()) {
    return getCuratedGeminiVoice(undefined, devOverride);
  }

  const sex = persona?.sex?.toLowerCase();
  const gender: "female" | "male" = sex === "male" ? "male" : "female";
  const age = persona?.age;
  const timbre = persona?.timbre?.toLowerCase();
  const affect = persona?.affect?.toLowerCase() ?? "";

  const candidates = CURATED_GEMINI_VOICES.filter((v) => v.gender === gender);

  if (typeof age === "number" && age < 26) {
    const youthful = candidates.find((v) => v.ageArchetype === "youthful_adult");
    if (youthful) return youthful;
  }

  if (
    affect.includes("anxious") ||
    affect.includes("urgent") ||
    affect.includes("pain") ||
    timbre === "high"
  ) {
    return (
      candidates.find((v) => v.name === (gender === "male" ? "Fenrir" : "Zephyr")) ??
      candidates[0]
    );
  }

  if (
    (typeof age === "number" && age >= 55) ||
    timbre === "low" ||
    affect.includes("stoic") ||
    affect.includes("calm")
  ) {
    return (
      candidates.find((v) => v.name === (gender === "male" ? "Charon" : "Kore")) ??
      candidates[0]
    );
  }

  if (affect.includes("defensive") || affect.includes("guarded")) {
    return (
      candidates.find((v) => v.name === (gender === "male" ? "Orus" : "Kore")) ??
      candidates[0]
    );
  }

  return (
    candidates.find((v) => v.name === (gender === "male" ? "Orus" : "Aoede")) ??
    DEFAULT_CURATED_VOICE
  );
}

export function resolveOpenAIVoiceName(voiceName?: string): string {
  const normalized = voiceName?.trim().toLowerCase();
  if (!normalized) return "alloy";

  const direct = OPENAI_VOICE_BY_LOWER.get(normalized);
  if (direct) return direct;

  return GEMINI_TO_OPENAI_VOICE[normalized] ?? "alloy";
}
