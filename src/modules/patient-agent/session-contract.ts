/**
 * The patient engine's view of the session contract (B4.2).
 *
 * Everything the session, voice and avatar modules define is IMPORTED from them;
 * nothing is copied. Only modules without runtime dependencies are imported
 * (`voice/types`, `session/adapters`, type-only `session/types`), so this file
 * also works in node scripts and tests, not just in the browser bundle.
 *
 * What remains here is the patient engine's narrower speaker description: the
 * teammate's ClinicalSpeakerMeta has every field optional; ours guarantees the
 * fields a generated case always provides (age, emotion, voice profile).
 */
import type { IntervieweeRelationship } from "../patient-case/types";
import type { EmotionState } from "@/types/patient";
import type { AvatarMood } from "@/modules/avatar/types";
import { DEFAULT_AVATAR_URL, mapVoiceEmotionToAvatar } from "@/modules/session/adapters";
import type { ClinicalPatientMeta, ClinicalPatientPayload, ClinicalSpeakerMeta } from "@/modules/session/types";
import {
  GEMINI_TO_OPENAI_VOICE,
  GEMINI_VOICE_NAMES,
  OPENAI_VOICE_NAMES,
  VOICE_EMOTIONS,
  resolveOpenAIVoiceName,
  type VoiceEmotion,
} from "@/modules/voice/types";

export type { AvatarMood, ClinicalPatientMeta, ClinicalPatientPayload, ClinicalSpeakerMeta, VoiceEmotion };
export { DEFAULT_AVATAR_URL, GEMINI_TO_OPENAI_VOICE, GEMINI_VOICE_NAMES, OPENAI_VOICE_NAMES, VOICE_EMOTIONS };

export type GeminiVoiceName = (typeof GEMINI_VOICE_NAMES)[number];
export type OpenAIVoiceName = (typeof OPENAI_VOICE_NAMES)[number];

/** The OpenAI Realtime voice the teammate's adapter uses for a Gemini voice name (its own pairing table). */
export function openAIVoiceFor(gemini: GeminiVoiceName): OpenAIVoiceName {
  return resolveOpenAIVoiceName(gemini) as OpenAIVoiceName;
}

/** Avatar mood per voice emotion, read from the session module's own mapping. */
export const VOICE_EMOTION_TO_AVATAR_MOOD = Object.fromEntries(
  VOICE_EMOTIONS.map((emotion) => [emotion, mapVoiceEmotionToAvatar(emotion).mood])
) as Record<VoiceEmotion, AvatarMood>;

/** The 8 case emotions (same as EmotionState in src/types/patient.ts). */
export type CaseEmotion = EmotionState;

/** Provider-neutral voice description. The same structure as the case schema's voice. */
export interface SpeakerVoiceProfile {
  profile: {
    timbre: "low" | "medium" | "high";
    /** 0.5 to 1.5, 1 = ordinary. */
    speakingRate: number;
    locale: string;
    ageImpression: "child" | "adolescent" | "young_adult" | "adult" | "middle_aged" | "older_adult";
  };
  emotionalExpression: {
    /** 0 to 1. */
    intensity: number;
    audibleCues?: string[];
  };
}

/**
 * Who is heard and seen. Assignable to the session's ClinicalSpeakerMeta.
 * patientMeta = who the case is about (UI header, sidebar).
 * speakerMeta = who is heard and seen (voice, avatar). Same person in a
 * self-interview, different in a caregiver interview.
 */
export interface PatientSpeakerMeta extends ClinicalSpeakerMeta {
  /** "self" when the patient speaks; otherwise who they are to the patient. */
  relationship: "self" | Exclude<IntervieweeRelationship, "self">;
  age: number;
  /** Omitted when the contract has no equivalent (intersex, unspecified). */
  sex?: ClinicalPatientMeta["sex"];
  /** The speaker's baseline mapped to the voice contract (see EMOTION_TO_VOICE). */
  baselineEmotion: VoiceEmotion;
  /** The speaker's original baseline, unmapped. */
  emotionalBaseline: CaseEmotion;
  voiceProfile: SpeakerVoiceProfile;
  /** Gemini voice name; the OpenAI adapter maps it to its pair. */
  voiceName: string;
  /** Omitted when no avatar asset fits the speaker: the session then runs audio-only. */
  avatarUrl?: string;
}

export interface ClinicalPatientPayloadWithSpeaker extends ClinicalPatientPayload {
  speakerMeta: PatientSpeakerMeta;
}
