import { BRUNETTE_CHILD_MIN_AGE, BRUNETTE_CHILD_URL, BRUNETTE_OLDER_MIN_AGE, BRUNETTE_OLDER_URL } from "../avatar/brunetteVariants";
import type { DeepReadonly, Sex, VoiceProfile } from "../patient-case/types";
import {
  DEFAULT_AVATAR_URL,
  openAIVoiceFor,
  VOICE_EMOTION_TO_AVATAR_MOOD,
  type AvatarMood,
  type GeminiVoiceName,
  type OpenAIVoiceName,
  type VoiceEmotion,
} from "./session-contract";

/**
 * B4.1: the actual speaker (patient or caregiver) -> a supported provider voice
 * and an existing avatar asset. Deterministic, offline, no LLM call.
 *
 * Only identifiers from the teammate's voice module and assets that exist on a
 * branch are used. Where nothing fits, the result says so ("approximate" or
 * unsupported) instead of presenting someone else.
 */

/** Who is heard and seen. Built from speakerMeta, never from the patient in a caregiver interview. */
export interface SpeakerAttributes {
  age: number;
  sex: Sex;
  voice: VoiceProfile | DeepReadonly<VoiceProfile>;
}

/**
 * The eight voice pairs the voice module supports. Each pair is one row of the
 * teammate's GEMINI_TO_OPENAI_VOICE, so the OpenAI fallback presents the same
 * perceived sex as the Gemini voice. Perceived sex and character come from
 * Google's voice descriptions (Bright, Upbeat, ...) and OpenAI's previews; they
 * are perceptions, not provider metadata. Verify by ear in /dev/voice.
 */
export const VOICE_CATALOG: readonly {
  gemini: GeminiVoiceName;
  perceivedSex: "female" | "male" | "neutral";
  character: string;
  role: "low" | "medium" | "high" | "youthful" | "neutral";
}[] = [
  { gemini: "Kore", perceivedSex: "female", character: "firm", role: "low" },
  { gemini: "Aoede", perceivedSex: "female", character: "breezy", role: "medium" },
  { gemini: "Zephyr", perceivedSex: "female", character: "bright", role: "high" },
  { gemini: "Leda", perceivedSex: "female", character: "youthful", role: "youthful" },
  { gemini: "Callirrhoe", perceivedSex: "female", character: "warm, expressive", role: "neutral" },
  { gemini: "Charon", perceivedSex: "male", character: "informative, deeper", role: "low" },
  { gemini: "Orus", perceivedSex: "male", character: "firm", role: "medium" },
  { gemini: "Fenrir", perceivedSex: "male", character: "excitable", role: "high" },
  { gemini: "Puck", perceivedSex: "male", character: "upbeat, youthful", role: "youthful" },
  { gemini: "Enceladus", perceivedSex: "male", character: "calm, mature", role: "neutral" },
];

/** Kore is perceived female, but its OpenAI pair alloy is OpenAI's gender-neutral voice. */
const NEUTRAL_PAIR: GeminiVoiceName = "Kore";

export interface VoiceSelection {
  /** Pass as voiceName. Gemini uses it directly; the OpenAI adapter maps it to `openai`. */
  voiceName: GeminiVoiceName;
  gemini: GeminiVoiceName;
  openai: OpenAIVoiceName;
  /** matched: sex and age band fit. approximate: the closest supported voice; see notes. */
  fit: "matched" | "approximate";
  notes: string[];
}

export function selectVoice(speaker: SpeakerAttributes): VoiceSelection {
  const notes: string[] = [];
  const { timbre, ageImpression } = speaker.voice.profile;
  const young = speaker.age < 18 || ageImpression === "child" || ageImpression === "adolescent";
  const older = speaker.age >= 65 || ageImpression === "older_adult";
  let gemini: GeminiVoiceName;

  if (speaker.sex === "female" || speaker.sex === "male") {
    const role = young ? "youthful" : timbre;
    gemini = VOICE_CATALOG.find((v) => v.perceivedSex === speaker.sex && v.role === role)!.gemini;
  } else {
    gemini = NEUTRAL_PAIR;
    notes.push(`sex "${speaker.sex}": no sex-neutral voice pair exists; using ${NEUTRAL_PAIR}/alloy (alloy is neutral, ${NEUTRAL_PAIR} is perceived female)`);
  }
  if (speaker.age < 13 || ageImpression === "child") {
    notes.push(`age ${speaker.age}: neither provider has a child voice; using the youthful adult voice ${gemini}, with child-like wording and pace from the prompt`);
  } else if (young) {
    notes.push(`age ${speaker.age}: no adolescent voice; using the youthful voice ${gemini}`);
  }
  if (older) {
    notes.push(`age ${speaker.age}: no older-adult voice; age is conveyed through the prompt (pace, wording)`);
  }
  const fit = notes.length > 0 ? "approximate" : "matched";
  notes.push("speaking rate, accent and emotional expression are not native settings in either adapter; they are carried by the prompt's voice line");

  return { voiceName: gemini, gemini, openai: openAIVoiceFor(gemini), fit, notes };
}

/**
 * Brunette and the age variants of her shared facial rig.
 */
export const AVATAR_ASSETS: readonly { url: string; body: "F" | "M"; sex: "female" | "male"; ages: [number, number]; description: string }[] = [
  { url: BRUNETTE_CHILD_URL, body: "F", sex: "female", ages: [BRUNETTE_CHILD_MIN_AGE, 17], description: "Younger Brunette" },
  { url: DEFAULT_AVATAR_URL, body: "F", sex: "female", ages: [18, BRUNETTE_OLDER_MIN_AGE - 1], description: "Adult Brunette" },
  { url: BRUNETTE_OLDER_URL, body: "F", sex: "female", ages: [BRUNETTE_OLDER_MIN_AGE, 120], description: "Older Brunette" },
];

export type AvatarSelection =
  | { supported: true; avatarUrl: string; body: "F" | "M"; description: string }
  | { supported: false; reason: string };

export function selectAvatar(speaker: Pick<SpeakerAttributes, "age" | "sex">): AvatarSelection {
  const asset = AVATAR_ASSETS.find((a) => a.sex === speaker.sex && speaker.age >= a.ages[0] && speaker.age <= a.ages[1]);
  if (asset) return { supported: true, avatarUrl: asset.url, body: asset.body, description: asset.description };

  const available = AVATAR_ASSETS.map((a) => `${a.sex} ${a.ages[0]}-${a.ages[1]}`).join(", ");
  const who = speaker.sex === "female" || speaker.sex === "male" ? `${speaker.sex}, age ${speaker.age}` : `sex "${speaker.sex}", age ${speaker.age}`;
  return {
    supported: false,
    reason: `no avatar asset for a ${who} speaker (available: ${available}); the session runs audio-only instead of showing someone else`,
  };
}

export interface EmotionPresentation {
  /** The speaker's original baseline. */
  baseline: string;
  voice: VoiceEmotion;
  avatarMood: AvatarMood;
}

export function emotionPresentation(baseline: string, voice: VoiceEmotion): EmotionPresentation {
  return { baseline, voice, avatarMood: VOICE_EMOTION_TO_AVATAR_MOOD[voice] };
}
