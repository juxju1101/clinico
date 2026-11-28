/**
 * MIRROR of the teammate's session contract. Not a competing interface.
 *
 * Source: origin/night/clinical-session-adapter, src/modules/session/types.ts
 * and src/modules/voice/types.ts (VOICE_EMOTIONS). Re-checked at c5f3049: the
 * types are unchanged since bb6c271; only docs/INTEGRATION_CONTRACT.md was added.
 * The session module is not on this branch yet, so the types are copied
 * verbatim. After the merge (B4.2), replace the mirrored part with:
 *
 *   export type { ClinicalPatientMeta, ClinicalPatientPayload } from "@/modules/session";
 *   export { VOICE_EMOTIONS, type VoiceEmotion } from "@/modules/voice";
 */

export const VOICE_EMOTIONS = ["calm", "anxious", "defensive", "in_pain", "relieved"] as const;
export type VoiceEmotion = (typeof VOICE_EMOTIONS)[number];

export interface ClinicalPatientMeta {
  id?: string;
  name: string;
  age?: number;
  sex?: "M" | "F" | "non-binary" | "male" | "female";
  department?: string;
  setting?: string;
  chiefComplaint?: string;
  voiceName?: string;
  avatarUrl?: string;
  baselineEmotion?: VoiceEmotion;
}

export interface ClinicalPatientPayload {
  /** Compiled system prompt driving the simulated patient persona. */
  systemPrompt: string;
  /** Optional 1-10 difficulty level (1 = cooperative, 10 = guarded/evasive). */
  difficultyLevel?: number;
  /** Display & presentation metadata for header, sidebar, and avatar rig. */
  patientMeta?: ClinicalPatientMeta;
  /** Optional list of uncovered clinical history topics for coaching hints. */
  openTopics?: string[];
  /** Optional opaque case identifier for voice session correlation. */
  caseId?: string;
}

/* ------------------------------------------------------------------------ *
 * PROPOSED EXTENSION. Not in the teammate's contract yet.
 * See docs/session-payload.md for the required teammate changes.
 *
 * Additive and optional: a payload with speakerMeta is still a valid
 * ClinicalPatientPayload, and the current session hook ignores the field.
 * patientMeta = who the case is about (UI header, sidebar).
 * speakerMeta = who is heard and seen (voice, avatar). In a self-interview
 * both describe the patient; in a caregiver interview they differ.
 * ------------------------------------------------------------------------ */

/** Same 8 values as EmotionState in src/types/patient.ts (and the case schema's emotion). */
export type CaseEmotion = "neutral" | "anxious" | "in_pain" | "defensive" | "cooperative" | "confused" | "relieved" | "distressed";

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

export interface ClinicalSpeakerMeta {
  /** "self" when the patient speaks; otherwise who they are to the patient. */
  relationship: "self" | "parent" | "caregiver" | "guardian" | "spouse_partner" | "sibling" | "other";
  name?: string;
  age: number;
  /** Same type as ClinicalPatientMeta.sex, so resolveAvatarBody() accepts it. Omitted when there is no equivalent. */
  sex?: ClinicalPatientMeta["sex"];
  /** The speaker's baseline mapped to the voice contract (see EMOTION_TO_VOICE). */
  baselineEmotion: VoiceEmotion;
  /** The speaker's original baseline, unmapped. */
  emotionalBaseline: CaseEmotion;
  voiceProfile: SpeakerVoiceProfile;
  /** Concrete provider voice and avatar: chosen in B4.1, not here. */
  voiceName?: string;
  avatarUrl?: string;
}

export interface ClinicalPatientPayloadWithSpeaker extends ClinicalPatientPayload {
  speakerMeta: ClinicalSpeakerMeta;
}

/* ------------------------------------------------------------------------ *
 * MIRROR of teammate presentation constants (B4.1). Read-only copies.
 *
 * Voice names: origin/night/clinical-session-adapter src/modules/voice/types.ts
 * (GEMINI_VOICE_NAMES, OPENAI_VOICE_NAMES, GEMINI_TO_OPENAI_VOICE). They are
 * module-private there, so they cannot be imported even after the merge until
 * the voice module exports them. The adapters resolve ONE voiceName for both
 * providers: a Gemini name is used directly by Gemini Live and translated with
 * GEMINI_TO_OPENAI_VOICE for the OpenAI Realtime fallback.
 *
 * Avatar: the only asset on any branch is public/avatars/brunette.glb (Ready
 * Player Me), always loaded with body "F" (avatar-lab, SessionAvatar,
 * session/adapters.ts DEFAULT_AVATAR_URL). resolveAvatarBody() returns "F" for
 * anything that is not "M"/"male".
 *
 * Avatar moods: session/adapters.ts mapVoiceEmotionToAvatar().
 * ------------------------------------------------------------------------ */

export const GEMINI_VOICE_NAMES = ["Kore", "Fenrir", "Orus", "Zephyr", "Charon", "Leda", "Aoede", "Puck"] as const;
export type GeminiVoiceName = (typeof GEMINI_VOICE_NAMES)[number];
export const OPENAI_VOICE_NAMES = ["alloy", "ash", "ballad", "coral", "echo", "sage", "shimmer", "verse"] as const;
export type OpenAIVoiceName = (typeof OPENAI_VOICE_NAMES)[number];
export const GEMINI_TO_OPENAI_VOICE: Record<GeminiVoiceName, OpenAIVoiceName> = {
  Kore: "alloy",
  Fenrir: "ash",
  Orus: "ballad",
  Zephyr: "coral",
  Charon: "echo",
  Leda: "sage",
  Aoede: "shimmer",
  Puck: "verse",
};

export const DEFAULT_AVATAR_URL = "/avatars/brunette.glb";

export type AvatarMood = "neutral" | "happy" | "sad" | "angry" | "fear" | "disgust" | "pain" | "anxious" | "tired";
export const VOICE_EMOTION_TO_AVATAR_MOOD: Record<VoiceEmotion, AvatarMood> = {
  calm: "neutral",
  anxious: "anxious",
  defensive: "angry",
  in_pain: "pain",
  relieved: "happy",
};
