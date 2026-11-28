import type { DeepReadonly, Emotion, PatientCaseV1, Sex } from "../patient-case/types";
import { buildConversationPrompt } from "./conversation-prompt";
import { EMOTION_TO_VOICE } from "./emotion-map";
import {
  emotionPresentation,
  selectAvatar,
  selectVoice,
  type AvatarSelection,
  type EmotionPresentation,
  type SpeakerAttributes,
  type VoiceSelection,
} from "./presentation";
import type { ClinicalPatientMeta, ClinicalPatientPayloadWithSpeaker, ClinicalSpeakerMeta, SpeakerVoiceProfile } from "./session-contract";

export { EMOTION_TO_VOICE };

/**
 * B3.3: PatientCaseV1 + personality -> the teammate's ClinicalPatientPayload,
 * plus the proposed speakerMeta extension. Deterministic, offline, no LLM call.
 *
 * patientMeta always describes the patient (name, age, sex), also in a
 * caregiver interview, because the UI shows who the case is about.
 * speakerMeta describes whoever is heard and seen: the patient in a
 * self-interview, the caregiver otherwise. Every lossy or omitted value is
 * listed in `compatibility`. Nothing is silently coerced.
 *
 * Student-facing metadata contains only what the student brief already shows:
 * no diagnosis, assessment, learning objectives, case title or medical facts.
 */

type Case = PatientCaseV1 | DeepReadonly<PatientCaseV1>;

/**
 * Generic history-taking topics for coaching hints. They are the same for
 * every case, so they cannot reveal a case's facts or diagnosis.
 */
export const GENERIC_OPEN_TOPICS = [
  "presenting complaint",
  "symptom history",
  "associated symptoms",
  "past medical and surgical history",
  "medication",
  "allergies",
  "family history",
  "social history and lifestyle",
] as const;

const SEX_TO_CONTRACT: Record<Sex, ClinicalPatientMeta["sex"] | undefined> = {
  female: "female",
  male: "male",
  // "non-binary" is a gender identity, not intersex: mapping to it would be incorrect.
  intersex: undefined,
  unspecified: undefined,
};

export interface CompatibilityNote {
  field: string;
  value: string;
  action: "mapped" | "omitted" | "approximate" | "unsupported" | "needs_integration";
  reason: string;
}

/** How the speaker is presented: resolved for both providers, the avatar and the emotion. Not part of the payload. */
export interface PresentationConfig {
  voice: VoiceSelection;
  avatar: AvatarSelection;
  emotion: EmotionPresentation;
}

export interface SessionPayloadResult {
  payload: ClinicalPatientPayloadWithSpeaker;
  personalityId: string;
  presentation: PresentationConfig;
  compatibility: CompatibilityNote[];
}

export interface SessionPayloadOptions {
  personalityId?: string;
}

export function toSessionPayload(doc: Case, options: SessionPayloadOptions = {}): SessionPayloadResult {
  const personalityId = options.personalityId ?? doc.defaultPersonalityId;
  const personality = doc.personalities.find((p) => p.id === personalityId);
  if (!personality) throw new Error(`No personality with id "${personalityId}" in case ${doc.metadata.id}`);

  const notes: CompatibilityNote[] = [];
  const interviewee = doc.interviewee && doc.interviewee.relationship !== "self" ? doc.interviewee : undefined;

  const mapSex = (field: string, sex: Sex) => {
    const mapped = SEX_TO_CONTRACT[sex];
    if (!mapped) notes.push({ field, value: sex, action: "omitted", reason: 'the contract has no equivalent; note that the avatar defaults a missing sex to "F"' });
    return mapped;
  };

  // Who is heard and seen.
  let speaker: { relationship: ClinicalSpeakerMeta["relationship"]; name?: string; age: number; sex: Sex; emotion: Emotion; voice: SpeakerAttributes["voice"] };
  if (interviewee) {
    // The B1 schema requires these for a non-self interviewee; a validated case always has them.
    if (interviewee.age === undefined || interviewee.sex === undefined || interviewee.voice === undefined) {
      throw new Error(`Case ${doc.metadata.id}: the ${interviewee.relationship} needs age, sex and voice (validate the case first)`);
    }
    speaker = {
      relationship: interviewee.relationship,
      ...(interviewee.name ? { name: interviewee.name } : {}),
      age: interviewee.age,
      sex: interviewee.sex,
      emotion: interviewee.behaviour.emotionalBaseline,
      voice: interviewee.voice,
    };
  } else {
    speaker = {
      relationship: "self",
      name: doc.profile.name,
      age: doc.profile.age,
      sex: doc.profile.sex,
      emotion: personality.behaviour.emotionalBaseline,
      voice: personality.voice,
    };
  }

  const emotion = EMOTION_TO_VOICE[speaker.emotion];
  if (!emotion.exact) {
    notes.push({ field: "baselineEmotion", value: speaker.emotion, action: "mapped", reason: `mapped to "${emotion.to}": ${emotion.reason}; original kept in speakerMeta.emotionalBaseline` });
  }

  // The patient, for the UI. Always their own age and sex.
  const meta: ClinicalPatientMeta = {
    id: doc.metadata.id,
    name: doc.profile.name,
    age: doc.profile.age,
    department: doc.metadata.specialty ? `${doc.metadata.department}: ${doc.metadata.specialty}` : doc.metadata.department,
    setting: doc.studentBrief.setting,
    // The referral reason is already student-facing. A chief-complaint fact may be guarded
    // or worded in the patient's voice, so it is not used here.
    chiefComplaint: doc.studentBrief.referralReason,
    // The session uses this as the initial voice/avatar emotion, so it is the speaker's.
    baselineEmotion: emotion.to,
  };
  const patientSex = mapSex("patientMeta.sex", doc.profile.sex);
  if (patientSex) meta.sex = patientSex;

  const speakerMeta: ClinicalSpeakerMeta = {
    relationship: speaker.relationship,
    ...(speaker.name ? { name: speaker.name } : {}),
    age: speaker.age,
    baselineEmotion: emotion.to,
    emotionalBaseline: speaker.emotion,
    voiceProfile: structuredClone(speaker.voice) as SpeakerVoiceProfile,
  };
  const speakerSex = interviewee ? mapSex("speakerMeta.sex", speaker.sex) : patientSex;
  if (speakerSex) speakerMeta.sex = speakerSex;

  if (interviewee) {
    notes.push({
      field: "patientMeta.age / patientMeta.sex",
      value: `${doc.profile.age} / ${doc.profile.sex}`,
      action: "needs_integration",
      reason: `caregiver interview: the current session hook also uses patientMeta for the avatar, so it would present the patient instead of the ${interviewee.relationship} until it reads speakerMeta`,
    });
  }

  // Voice and avatar are both resolved from the same speaker, never from the patient in a caregiver interview.
  const voice = selectVoice(speaker);
  const avatar = selectAvatar(speaker);
  // voiceName/avatarUrl are presentation fields; patientMeta carries the same values so
  // today's session hook (which reads patientMeta) already uses the speaker's voice.
  speakerMeta.voiceName = voice.voiceName;
  meta.voiceName = voice.voiceName;
  if (voice.fit === "approximate") {
    notes.push({ field: "voiceName", value: `${voice.gemini}/${voice.openai}`, action: "approximate", reason: voice.notes.slice(0, -1).join("; ") });
  }
  if (avatar.supported) {
    speakerMeta.avatarUrl = avatar.avatarUrl;
    meta.avatarUrl = avatar.avatarUrl;
  } else {
    notes.push({ field: "avatarUrl", value: "-", action: "unsupported", reason: avatar.reason });
  }

  return {
    payload: {
      systemPrompt: buildConversationPrompt(doc, { personalityId, voiceSession: true }),
      difficultyLevel: doc.difficulty,
      patientMeta: meta,
      speakerMeta,
      openTopics: [...GENERIC_OPEN_TOPICS],
      caseId: doc.metadata.id,
    },
    personalityId,
    presentation: { voice, avatar, emotion: emotionPresentation(speaker.emotion, emotion.to) },
    compatibility: notes,
  };
}
