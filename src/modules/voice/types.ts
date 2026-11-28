import type { EmotionState } from "@/types/patient";
import type { AudioVisemeBands } from "./audioIO";
import type {
  AcousticEchoGuard,
  NoiseCalibrationProfile,
} from "./noiseCalibration";
import type { VoiceTelemetryEvent } from "./telemetry";
import { STRICT_PATIENT_VOICE_DIRECTIVES } from "./outputSanitizer";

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

export type VoiceAgeBracket = "young" | "adult" | "mature";
export type VoiceAffectTag = "Calm" | "Anxious";

export const VOICE_CHARACTER_FIT_TAGS = [
  "Female · Young",
  "Female · Adult",
  "Female · Mature",
  "Male · Young",
  "Male · Adult",
  "Male · Mature",
  "Parent / Caregiver",
  "Calm",
  "Anxious",
] as const;

export type VoiceCharacterFitTag = (typeof VOICE_CHARACTER_FIT_TAGS)[number];

export interface VoiceSpeakerPersona {
  sex?: string;
  age?: number;
  ageBracket?: VoiceAgeBracket;
  isCaregiver?: boolean;
  caregiver?: boolean;
  proxy?: boolean;
  timbre?: string;
  affect?: string;
}

export interface VoiceConnectConfig {
  systemPrompt: string;
  voiceName?: string;
  /** Optional speaker persona used for deterministic voice resolution */
  persona?: VoiceSpeakerPersona;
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

export interface VoiceTranscriptRetractEvent {
  id: string;
  speaker: "student" | "patient";
  reason?: string;
}

export interface VoiceEmotionEvent {
  emotion: VoiceEmotion;
  reason?: string;
  timestamp: number;
}

export type MicrophoneStatus = "requesting" | "ready" | "unavailable";

export interface VoiceAdapterCallbacks {
  onTranscript?: (event: VoiceTranscriptEvent) => void;
  onTranscriptRetract?: (event: VoiceTranscriptRetractEvent) => void;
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
  onMicrophoneStatusChange?: (status: MicrophoneStatus) => void;
  onError?: (error: Error) => void;
}

export interface VoiceAdapter extends VoiceAdapterCallbacks {
  readonly provider: VoiceProvider;
  readonly status: VoiceStatus;
  readonly isMuted: boolean;
  readonly lastTurnLatencyMs: number | null;
  readonly activeVoice?: string;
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
  /** Mute or unmute patient audio output playback */
  setOutputMuted?(muted: boolean): void;
  /** Resume suspended audio output playback on a user gesture */
  resumeOutputAudio?(): void;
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

export function enrichSystemPromptWithVoiceDirectives(
  systemPrompt: string
): string {
  const trimmed = systemPrompt.trim();
  if (trimmed.includes("Strict language rule:")) {
    return trimmed;
  }

  return [trimmed, "", STRICT_PATIENT_VOICE_DIRECTIVES].join("\n");
}

export function enrichSystemPromptWithEmotionTool(systemPrompt: string): string {
  const withDirectives = enrichSystemPromptWithVoiceDirectives(systemPrompt);
  if (withDirectives.includes(SET_EMOTION_TOOL_NAME)) {
    return withDirectives;
  }

  return [
    withDirectives,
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
  "Aoede",
  "Callirrhoe",
  "Charon",
  "Enceladus",
  "Fenrir",
  "Kore",
  "Leda",
  "Orus",
  "Puck",
  "Zephyr",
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
  /** Verified age brackets supported by this voice (young <35, adult 35-59, mature 60+) */
  ageBrackets: readonly VoiceAgeBracket[];
  /** Whether this voice is verified for parent / caregiver / proxy roles */
  supportsCaregiver: boolean;
  /** Verified affect tags (Calm / Anxious) */
  affects: readonly VoiceAffectTag[];
  /** Exact verified character-fit tags for UI & auditing */
  characterFitTags: readonly VoiceCharacterFitTag[];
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
 * Curated, high-clarity Gemini Live voice roster (10 approved voices) with
 * verified clinical character-fit metadata (age/gender/caregiver/affect).
 * Persona-to-voice resolution picks strictly from this catalog.
 */
export const CURATED_GEMINI_VOICES: readonly CuratedGeminiVoice[] = [
  {
    name: "Aoede",
    gender: "female",
    ageArchetype: "adult",
    ageBrackets: ["adult", "mature"],
    supportsCaregiver: true,
    affects: ["Calm"],
    characterFitTags: [
      "Female · Adult",
      "Female · Mature",
      "Parent / Caregiver",
      "Calm",
    ],
    affectArchetype: "calm, warm, conversational",
    clinicalFit: "Female · Adult, Female · Mature, Parent / Caregiver, Calm",
    clarity: "high",
    openaiFallback: "shimmer",
  },
  {
    name: "Callirrhoe",
    gender: "female",
    ageArchetype: "adult",
    ageBrackets: ["adult"],
    supportsCaregiver: true,
    affects: ["Anxious"],
    characterFitTags: ["Female · Adult", "Parent / Caregiver", "Anxious"],
    affectArchetype: "anxious, earnest, concerned",
    clinicalFit: "Female · Adult, Parent / Caregiver, Anxious",
    clarity: "high",
    openaiFallback: "coral",
  },
  {
    name: "Charon",
    gender: "male",
    ageArchetype: "adult",
    ageBrackets: ["young", "adult"],
    supportsCaregiver: false,
    affects: [],
    characterFitTags: ["Male · Young", "Male · Adult"],
    affectArchetype: "steady, measured, grounded",
    clinicalFit: "Male · Young, Male · Adult",
    clarity: "high",
    openaiFallback: "echo",
  },
  {
    name: "Enceladus",
    gender: "male",
    ageArchetype: "mature_adult",
    ageBrackets: ["adult", "mature"],
    supportsCaregiver: true,
    affects: ["Calm"],
    characterFitTags: [
      "Male · Adult",
      "Male · Mature",
      "Parent / Caregiver",
      "Calm",
    ],
    affectArchetype: "calm, deep, reassuring",
    clinicalFit: "Male · Adult, Male · Mature, Parent / Caregiver, Calm",
    clarity: "high",
    openaiFallback: "echo",
  },
  {
    name: "Fenrir",
    gender: "male",
    ageArchetype: "adult",
    ageBrackets: ["young", "adult"],
    supportsCaregiver: true,
    affects: ["Calm", "Anxious"],
    characterFitTags: [
      "Male · Young",
      "Male · Adult",
      "Parent / Caregiver",
      "Calm",
      "Anxious",
    ],
    affectArchetype: "versatile, calm to anxious, expressive",
    clinicalFit:
      "Male · Young, Male · Adult, Parent / Caregiver, Calm, Anxious",
    clarity: "high",
    openaiFallback: "ash",
  },
  {
    name: "Kore",
    gender: "female",
    ageArchetype: "adult",
    ageBrackets: ["young", "adult"],
    supportsCaregiver: true,
    affects: ["Calm"],
    characterFitTags: [
      "Female · Young",
      "Female · Adult",
      "Parent / Caregiver",
      "Calm",
    ],
    affectArchetype: "calm, composed, grounded",
    clinicalFit: "Female · Young, Female · Adult, Parent / Caregiver, Calm",
    clarity: "high",
    openaiFallback: "alloy",
  },
  {
    name: "Leda",
    gender: "female",
    ageArchetype: "youthful_adult",
    ageBrackets: ["young"],
    supportsCaregiver: true,
    affects: ["Calm"],
    characterFitTags: ["Female · Young", "Parent / Caregiver", "Calm"],
    affectArchetype: "calm, youthful, gentle",
    clinicalFit: "Female · Young, Parent / Caregiver, Calm",
    clarity: "high",
    openaiFallback: "sage",
  },
  {
    name: "Orus",
    gender: "male",
    ageArchetype: "youthful_adult",
    ageBrackets: ["young"],
    supportsCaregiver: false,
    affects: [],
    characterFitTags: ["Male · Young"],
    affectArchetype: "firm, direct, matter-of-fact",
    clinicalFit: "Male · Young",
    clarity: "high",
    openaiFallback: "ballad",
  },
  {
    name: "Puck",
    gender: "male",
    ageArchetype: "youthful_adult",
    ageBrackets: ["young"],
    supportsCaregiver: false,
    affects: ["Calm"],
    characterFitTags: ["Male · Young", "Calm"],
    affectArchetype: "calm, youthful, conversational",
    clinicalFit: "Male · Young, Calm",
    clarity: "high",
    openaiFallback: "verse",
  },
  {
    name: "Zephyr",
    gender: "female",
    ageArchetype: "adult",
    ageBrackets: ["adult"],
    supportsCaregiver: true,
    affects: ["Calm"],
    characterFitTags: ["Female · Adult", "Parent / Caregiver", "Calm"],
    affectArchetype: "calm, bright, articulate",
    clinicalFit: "Female · Adult, Parent / Caregiver, Calm",
    clarity: "high",
    openaiFallback: "coral",
  },
] as const;

const CURATED_VOICE_BY_LOWER = new Map<string, CuratedGeminiVoice>(
  CURATED_GEMINI_VOICES.map((voice) => [voice.name.toLowerCase(), voice])
);

const DEFAULT_CURATED_VOICE: CuratedGeminiVoice =
  CURATED_GEMINI_VOICES.find((voice) => voice.name === "Kore") ??
  CURATED_GEMINI_VOICES[0];

export function isCuratedGeminiVoiceName(
  voiceName?: string
): voiceName is CuratedGeminiVoiceName {
  const normalized = voiceName?.trim().toLowerCase();
  return Boolean(normalized && CURATED_VOICE_BY_LOWER.has(normalized));
}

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
  aoede: "shimmer",
  callirrhoe: "coral",
  charon: "echo",
  enceladus: "echo",
  fenrir: "ash",
  kore: "alloy",
  leda: "sage",
  orus: "ballad",
  puck: "verse",
  zephyr: "coral",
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

export function getVoiceAgeBracket(age?: number): VoiceAgeBracket | undefined {
  if (typeof age !== "number" || !Number.isFinite(age)) {
    return undefined;
  }
  if (age < 35) return "young";
  if (age < 60) return "adult";
  return "mature";
}

function normalizeVoiceAffect(
  affect?: string,
  timbre?: string
): VoiceAffectTag | undefined {
  const text = `${affect ?? ""} ${timbre ?? ""}`.trim().toLowerCase();
  if (!text) return undefined;
  if (
    text.includes("anxious") ||
    text.includes("worried") ||
    text.includes("nervous") ||
    text.includes("panic") ||
    text.includes("distress") ||
    text.includes("agitat") ||
    text.includes("urgent") ||
    text.includes("pain") ||
    text.includes("fear")
  ) {
    return "Anxious";
  }
  if (
    text.includes("calm") ||
    text.includes("stoic") ||
    text.includes("composed") ||
    text.includes("steady") ||
    text.includes("relaxed") ||
    text.includes("neutral") ||
    text.includes("flat")
  ) {
    return "Calm";
  }
  return undefined;
}

export function resolveCuratedVoiceForPersona(
  persona?: VoiceSpeakerPersona,
  devOverride?: string
): CuratedGeminiVoice {
  if (devOverride?.trim()) {
    return getCuratedGeminiVoice(undefined, devOverride);
  }

  const sex = persona?.sex?.trim().toLowerCase();
  const gender: "female" | "male" =
    sex === "male" || sex === "m" ? "male" : "female";
  const ageBracket = persona?.ageBracket ?? getVoiceAgeBracket(persona?.age);
  const isCaregiver = Boolean(
    persona?.isCaregiver ?? persona?.caregiver ?? persona?.proxy
  );
  const affectTag = normalizeVoiceAffect(persona?.affect, persona?.timbre);

  const candidates = CURATED_GEMINI_VOICES.filter((v) => v.gender === gender);
  if (candidates.length === 0) {
    return DEFAULT_CURATED_VOICE;
  }

  let bestVoice = candidates[0];
  let bestScore = -1;

  for (const candidate of candidates) {
    let score = 0;

    if (ageBracket) {
      if (candidate.ageBrackets.includes(ageBracket)) {
        score += 8;
      } else if (
        ageBracket === "mature" &&
        candidate.ageBrackets.includes("adult")
      ) {
        score += 2;
      } else if (
        ageBracket === "young" &&
        candidate.ageBrackets.includes("adult")
      ) {
        score += 1;
      }
    }

    if (affectTag && candidate.affects.includes(affectTag)) {
      score += 6;
    }

    if (isCaregiver && candidate.supportsCaregiver) {
      score += 4;
    }

    if (score > bestScore) {
      bestScore = score;
      bestVoice = candidate;
    }
  }

  return bestVoice;
}

export function resolveOpenAIVoiceName(voiceName?: string): string {
  const normalized = voiceName?.trim().toLowerCase();
  if (!normalized) return "alloy";

  const direct = OPENAI_VOICE_BY_LOWER.get(normalized);
  if (direct) return direct;

  return GEMINI_TO_OPENAI_VOICE[normalized] ?? "alloy";
}
