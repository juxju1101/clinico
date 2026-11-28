/**
 * MIRROR of the teammate's session contract. Not a competing interface.
 *
 * Source: origin/night/clinical-session-adapter, src/modules/session/types.ts
 * (commit bb6c271, blob 77fce3b) and src/modules/voice/types.ts (VOICE_EMOTIONS).
 * The session module is not on this branch yet, so the types are copied
 * verbatim. After the merge, replace this file with:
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
