import type { DeepReadonly, Emotion, PatientCaseV1, Personality } from "../patient-case/types";
import { buildConversationPrompt } from "./conversation-prompt";
import type { ClinicalPatientMeta, ClinicalPatientPayload, VoiceEmotion } from "./session-contract";

/**
 * B3.3: PatientCaseV1 + personality -> the teammate's ClinicalPatientPayload.
 * Deterministic, offline, no LLM call.
 *
 * The payload conforms exactly to the existing contract. Information the
 * contract cannot carry (who actually speaks in a caregiver interview, the
 * speaker's voice description) is returned beside it in `speaker`, for voice
 * and avatar selection in B4.1. Every value that is mapped or left out because
 * the contract has no equivalent is listed in `compatibility`. Nothing is
 * silently coerced.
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

/** Our emotions that have an equivalent VoiceEmotion. Others are left out, with a note. */
const EMOTION_MAP: Partial<Record<Emotion, { to: VoiceEmotion; exact: boolean }>> = {
  anxious: { to: "anxious", exact: true },
  defensive: { to: "defensive", exact: true },
  in_pain: { to: "in_pain", exact: true },
  relieved: { to: "relieved", exact: true },
  // The contract's "calm" is its resting state; our "neutral" is ours.
  neutral: { to: "calm", exact: false },
};

const SEX_MAP: Record<PatientCaseV1["profile"]["sex"], ClinicalPatientMeta["sex"] | undefined> = {
  female: "female",
  male: "male",
  intersex: undefined,
  unspecified: undefined,
};

export interface CompatibilityNote {
  field: string;
  value: string;
  action: "mapped" | "omitted";
  reason: string;
}

/** Who is heard and seen in the session. Kept for voice and avatar selection (B4.1). */
export interface SpeakerInfo {
  isPatient: boolean;
  relationship: string;
  name?: string;
  age?: number;
  /** Not present in the case schema for a caregiver. */
  sex?: PatientCaseV1["profile"]["sex"];
  emotionalBaseline: Emotion;
  /** The case's provider-neutral voice description; absent for a caregiver (the schema has none). */
  voice?: Personality["voice"];
}

export interface SessionPayloadResult {
  payload: ClinicalPatientPayload;
  personalityId: string;
  speaker: SpeakerInfo;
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
  const speakerEmotion: Emotion = interviewee ? interviewee.behaviour.emotionalBaseline : personality.behaviour.emotionalBaseline;

  const meta: ClinicalPatientMeta = {
    id: doc.metadata.id,
    name: doc.profile.name,
    department: doc.metadata.specialty ? `${doc.metadata.department}: ${doc.metadata.specialty}` : doc.metadata.department,
    setting: doc.studentBrief.setting,
    // The referral reason is already student-facing. A chief-complaint fact may be guarded
    // or worded in the patient's voice, so it is not used here.
    chiefComplaint: doc.studentBrief.referralReason,
  };

  if (interviewee) {
    // patientMeta also drives the avatar body and age. In a caregiver interview the
    // caregiver is heard and seen, so the patient's age and sex would present the
    // wrong person. They are left out rather than set to something misleading.
    notes.push(
      { field: "patientMeta.age", value: String(doc.profile.age), action: "omitted", reason: `caregiver interview: the ${interviewee.relationship} speaks, so the patient's age would drive the wrong avatar; see speaker` },
      { field: "patientMeta.sex", value: doc.profile.sex, action: "omitted", reason: `caregiver interview: the ${interviewee.relationship} speaks, so the patient's sex would drive the wrong avatar; see speaker` }
    );
  } else {
    meta.age = doc.profile.age;
    const sex = SEX_MAP[doc.profile.sex];
    if (sex) meta.sex = sex;
    else notes.push({ field: "patientMeta.sex", value: doc.profile.sex, action: "omitted", reason: "the contract has no equivalent; note that the avatar defaults a missing sex to \"F\"" });
  }

  const emotion = EMOTION_MAP[speakerEmotion];
  if (emotion) {
    meta.baselineEmotion = emotion.to;
    if (!emotion.exact) notes.push({ field: "patientMeta.baselineEmotion", value: speakerEmotion, action: "mapped", reason: `mapped to "${emotion.to}", the contract's resting state` });
  } else {
    notes.push({ field: "patientMeta.baselineEmotion", value: speakerEmotion, action: "omitted", reason: "the contract's VoiceEmotion has no equivalent (calm, anxious, defensive, in_pain, relieved)" });
  }

  notes.push(
    { field: "patientMeta.voiceName", value: "-", action: "omitted", reason: "voice selection is B4.1" },
    { field: "patientMeta.avatarUrl", value: "-", action: "omitted", reason: "avatar selection is B4.1" }
  );

  const speaker: SpeakerInfo = interviewee
    ? {
        isPatient: false,
        relationship: interviewee.relationship,
        ...(interviewee.name ? { name: interviewee.name } : {}),
        ...(interviewee.age !== undefined ? { age: interviewee.age } : {}),
        emotionalBaseline: speakerEmotion,
      }
    : {
        isPatient: true,
        relationship: "self",
        name: doc.profile.name,
        age: doc.profile.age,
        sex: doc.profile.sex,
        emotionalBaseline: speakerEmotion,
        voice: structuredClone(personality.voice) as Personality["voice"],
      };
  if (interviewee) {
    notes.push({ field: "speaker.sex / speaker.voice", value: "-", action: "omitted", reason: "the case schema has no sex or voice for an interviewee; needed before B4.1 can pick a caregiver voice and avatar" });
  }

  return {
    payload: {
      systemPrompt: buildConversationPrompt(doc, { personalityId }),
      difficultyLevel: doc.difficulty,
      patientMeta: meta,
      openTopics: [...GENERIC_OPEN_TOPICS],
      caseId: doc.metadata.id,
    },
    personalityId,
    speaker,
    compatibility: notes,
  };
}
