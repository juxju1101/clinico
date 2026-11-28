import type { AvatarGesture, AvatarMood } from "@/modules/avatar/types";
import type { VoiceEmotion } from "@/modules/voice";
import type { AvatarMode, ClinicalPatientMeta, ClinicalPatientPayload } from "./types";

export const DEFAULT_CLINICAL_CATEGORIES = [
  "Chief Complaint & Onset",
  "Symptom Character & Radiation",
  "Associated Red-Flag Symptoms",
  "Past Medical History",
  "Medications & Allergies",
  "Social & Family History",
] as const;

export const DEFAULT_AVATAR_URL = "/avatars/brunette.glb";

const GESTURE_BY_VOICE_EMOTION: Partial<Record<VoiceEmotion, AvatarGesture>> = {
  in_pain: "wince",
  anxious: "look_away",
  defensive: "shake_head",
  relieved: "sigh",
};

/**
 * Clamps any incoming difficulty score into the 1..10 range (defaulting to 5).
 */
export function normalizeDifficultyLevel(level?: number): number {
  if (typeof level !== "number" || !Number.isFinite(level)) {
    return 5;
  }
  return Math.min(10, Math.max(1, Math.round(level)));
}

/**
 * Maps a 1..10 difficulty score onto a 0.35..1.0 facial expression intensity scalar.
 */
export function difficultyToIntensity(level?: number): number {
  const normalized = normalizeDifficultyLevel(level);
  return Number((0.35 + ((normalized - 1) / 9) * 0.65).toFixed(2));
}

/**
 * Maps patient sex metadata onto TalkingHead's binary rig body selector.
 */
export function resolveAvatarBody(sex?: ClinicalPatientMeta["sex"]): "M" | "F" {
  if (sex === "M" || sex === "male") {
    return "M";
  }
  return "F";
}

/**
 * Who the avatar presents. With `speakerMeta`, the speaker is described
 * completely: sex, age and avatar are used as given and never filled in from
 * the patient (in a caregiver interview that would present the patient). No
 * `avatarUrl` then means no avatar asset fits the speaker, so the session runs
 * audio-only instead of showing someone else. Payloads without `speakerMeta`
 * keep the previous behaviour (patientMeta, then DEFAULT_AVATAR_URL).
 */
export function resolveSpeakerPresentation(payload: ClinicalPatientPayload | null | undefined): {
  sex?: ClinicalPatientMeta["sex"];
  age?: number;
  avatarUrl?: string;
  avatarMode: AvatarMode;
} {
  const speaker = payload?.speakerMeta;
  const sex = speaker ? speaker.sex : payload?.patientMeta?.sex;
  const age = speaker ? speaker.age : payload?.patientMeta?.age;
  const avatarUrl = speaker
    ? speaker.avatarUrl
    : (payload?.patientMeta?.avatarUrl ?? DEFAULT_AVATAR_URL);
  return { sex, age, avatarUrl, avatarMode: avatarUrl ? "avatar" : "audio_only" };
}

/**
 * Maps a VoiceEmotion + optional difficulty level to an AvatarMood, intensity, and micro-gesture.
 */
export function mapVoiceEmotionToAvatar(
  emotion: VoiceEmotion,
  difficultyLevel?: number
): {
  mood: AvatarMood;
  intensity: number;
  gesture?: AvatarGesture;
} {
  const difficultyScalar = difficultyToIntensity(difficultyLevel);
  const gesture = GESTURE_BY_VOICE_EMOTION[emotion];

  switch (emotion) {
    case "calm":
      return { mood: "neutral", intensity: 0.4 };
    case "anxious":
      return {
        mood: "anxious",
        intensity: Math.min(1, 0.55 + difficultyScalar * 0.35),
        gesture,
      };
    case "defensive":
      return {
        mood: "angry",
        intensity: Math.min(1, 0.35 + difficultyScalar * 0.4),
        gesture,
      };
    case "in_pain":
      return {
        mood: "pain",
        intensity: Math.min(1, 0.65 + difficultyScalar * 0.35),
        gesture,
      };
    case "relieved":
      return { mood: "happy", intensity: 0.7, gesture };
  }
}

export function formatSessionDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}
