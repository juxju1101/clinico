/**
 * TypeScript types for patient case schema v1.0.0.
 *
 * The JSON Schema at schemas/patient-case/patient-case.v1.schema.json is the
 * source of truth. These types mirror it by hand; tests/patient-case/schema.test.ts
 * fails if the enum constants below drift from the JSON Schema.
 */

export const SCHEMA_VERSION = "1.0.0" as const;

export const CREATION_SOURCES = ["predefined", "teacher", "student"] as const;
export const DEPARTMENTS = ["ER", "GP", "specialist"] as const;
export const REVIEW_STATUSES = [
  "illustrative",
  "pending_review",
  "approved",
] as const;
export const EMOTIONS = [
  "neutral",
  "anxious",
  "in_pain",
  "defensive",
  "cooperative",
  "confused",
  "relieved",
  "distressed",
] as const;
/**
 * Advisory suggestions only. The schema accepts any free-form tag for
 * personality types and reaction triggers, and no code may branch on them.
 */
export const WELL_KNOWN_PERSONALITY_TYPES = [
  "anxious",
  "chatty",
  "downplaying",
  "exaggerating",
  "reserved",
  "distrustful",
  "confused",
  "stoic",
] as const;
export const WELL_KNOWN_REACTION_TRIGGERS = [
  "direct_question",
  "hard_question",
  "empathy_shown",
  "reassurance_given",
  "dismissive_remark",
  "jargon_used",
  "silence",
  "rushed",
] as const;
export const FACT_CATEGORIES = [
  "chief_complaint",
  "symptom",
  "onset",
  "severity",
  "timing",
  "aggravating_factor",
  "relieving_factor",
  "associated_symptom",
  "past_medical_history",
  "surgical_history",
  "medication",
  "allergy",
  "family_history",
  "social_history",
  "lifestyle",
  "review_of_systems",
] as const;
export const DISCLOSURE_STRATEGIES = [
  "volunteer",
  "when_asked",
  "when_pressed",
  "explicit_only",
] as const;
export const AWARENESS = ["knows", "unknown_to_patient"] as const;
export const FINDINGS = ["present", "absent"] as const;
export const LEARNING_AREAS = [
  "information_gathering",
  "communication",
  "clinical_reasoning",
] as const;
export const URGENCIES = ["immediate", "urgent", "routine"] as const;
export const AUDIBLE_CUES = [
  "sighing",
  "breathlessness",
  "voice_tremor",
  "coughing",
  "hesitation",
  "laughter",
  "sniffling",
  "tearfulness",
] as const;

export type ReviewStatus = (typeof REVIEW_STATUSES)[number];
export type Emotion = (typeof EMOTIONS)[number];
/** Free-form tag. See WELL_KNOWN_PERSONALITY_TYPES for suggestions. */
export type PersonalityType = string;
/** Free-form tag. See WELL_KNOWN_REACTION_TRIGGERS for suggestions. */
export type ReactionTrigger = string;

/** Deep read-only view, used for loaded cases that must not change. */
export type DeepReadonly<T> = T extends (infer U)[]
  ? readonly DeepReadonly<U>[]
  : T extends object
    ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
    : T;

/** Provenance for cases produced from student preferences. Data only. */
export const AGE_GROUPS = [
  "infant",
  "child",
  "adolescent",
  "adult",
  "older_adult",
] as const;
export const INTERVIEWEE_RELATIONSHIPS = [
  "self",
  "parent",
  "caregiver",
  "guardian",
  "spouse_partner",
  "sibling",
  "other",
] as const;
export const INTERVIEWEE_KNOWLEDGE = ["direct", "observed", "unknown"] as const;

export type AgeGroup = (typeof AGE_GROUPS)[number];
export type IntervieweeRelationship = (typeof INTERVIEWEE_RELATIONSHIPS)[number];
export type IntervieweeKnowledge = (typeof INTERVIEWEE_KNOWLEDGE)[number];

/** The inputs a student or teacher gave the generator, kept as provenance. */
export interface GenerationRequestRecord {
  mode?: "student" | "teacher";
  department?: (typeof DEPARTMENTS)[number];
  difficulty?: number;
  ageGroup?: AgeGroup;
  age?: number;
  sex?: RequestableSex;
  personalityType?: PersonalityType;
  behaviours?: string[];
  condition?: string;
  symptoms?: string[];
  history?: string[];
  learningObjectives?: string[];
  intervieweeRelationship?: IntervieweeRelationship;
  additionalInstructions?: string;
}

export interface PatientCaseGeneration {
  requested?: GenerationRequestRecord;
  generator?: string;
  generatedAt?: string;
  seed?: string;
}
export type FactCategory = (typeof FACT_CATEGORIES)[number];
export type DisclosureStrategy = (typeof DISCLOSURE_STRATEGIES)[number];

export interface PatientCaseMetadata {
  id: string;
  title: string;
  creationSource: (typeof CREATION_SOURCES)[number];
  department: (typeof DEPARTMENTS)[number];
  specialty?: string;
  createdAt: string;
  createdBy?: string;
  revision: number;
  medicalReview: {
    status: ReviewStatus;
    reviewedBy?: string;
    reviewedAt?: string;
  };
  generation?: PatientCaseGeneration;
}

export const SEXES = ["female", "male", "intersex", "unspecified"] as const;
export type Sex = (typeof SEXES)[number];
/** Sexes a generation request may ask for. A generated case never uses "unspecified". */
export const REQUESTABLE_SEXES = ["female", "male", "intersex"] as const;
export type RequestableSex = (typeof REQUESTABLE_SEXES)[number];

export interface PatientProfile {
  name: string;
  age: number;
  sex: Sex;
  occupation: string;
  personalBackground: string;
  preferredLanguage: string;
}

export interface StudentBrief {
  setting: string;
  referralReason: string;
  priorHistory?: string[];
  vitals?: {
    bp?: string;
    hr?: number;
    rr?: number;
    tempC?: number;
    spo2?: number;
  };
}

export interface LearningObjective {
  id: string;
  area: (typeof LEARNING_AREAS)[number];
  skill: string;
  description: string;
}

export interface DisclosureRule {
  strategy: DisclosureStrategy;
  topics?: string[];
  /** Required when strategy is `when_pressed`; forbidden otherwise. */
  minProbes?: number;
  afterFactIds?: string[];
  minTrust?: number;
  requiresEmpathy?: boolean;
  note?: string;
}

export interface MedicalFact {
  id: string;
  category: FactCategory;
  topics: string[];
  groundTruth: {
    finding: (typeof FINDINGS)[number];
    description: string;
    value?: string | number | boolean;
    unit?: string;
  };
  awareness: (typeof AWARENESS)[number];
  layPhrasing: {
    /** Required when awareness is `knows`. For absent facts, the denial. */
    answer?: string;
    /** Required when awareness is `unknown_to_patient`. */
    unknownAnswer?: string;
  };
  disclosure: DisclosureRule;
  /** Required when the interviewee is not the patient. */
  intervieweeKnowledge?: IntervieweeKnowledge;
  reviewStatus: ReviewStatus;
}

export interface ClinicalAssessment {
  expectedDiagnosis: string;
  differentialDiagnoses: string[];
  correctNextStep: {
    description: string;
    urgency: (typeof URGENCIES)[number];
  };
  essentialFactIds: string[];
  redFlags: { factId: string; rationale: string }[];
  clinicalPearls?: string[];
  reviewStatus: ReviewStatus;
}

export interface MedicalGroundTruth {
  facts: MedicalFact[];
  clinicalAssessment: ClinicalAssessment;
}

export interface Personality {
  id: string;
  type: PersonalityType;
  label: string;
  openingLine: string;
  behaviour: {
    speakingStyle: {
      verbosity: "terse" | "moderate" | "verbose";
      register: "plain" | "colloquial" | "formal";
      description?: string;
    };
    emotionalBaseline: Emotion;
    disclosureWillingness: "guarded" | "neutral" | "forthcoming";
    typicalReactions: {
      trigger: ReactionTrigger;
      emotion: Emotion;
      description: string;
    }[];
  };
  disclosureOverrides?: { factId: string; disclosure: DisclosureRule }[];
  voice: {
    profile: {
      timbre: "low" | "medium" | "high";
      speakingRate: number;
      locale: string;
      ageImpression: VoiceAgeImpression;
    };
    emotionalExpression: {
      intensity: number;
      audibleCues?: (typeof AUDIBLE_CUES)[number][];
    };
  };
}

/** Communication behaviour: shared by personalities and interviewees. */
export type Behaviour = Personality["behaviour"];

export const VOICE_AGE_IMPRESSIONS = ["child", "adolescent", "young_adult", "adult", "middle_aged", "older_adult"] as const;
export type VoiceAgeImpression = (typeof VOICE_AGE_IMPRESSIONS)[number];
/** Provider-neutral voice description: shared by personalities and interviewees. */
export type VoiceProfile = Personality["voice"];

export interface PatientCaseV1 {
  $schema?: string;
  schemaVersion: typeof SCHEMA_VERSION;
  metadata: PatientCaseMetadata;
  profile: PatientProfile;
  /** 1 (cooperative) to 10 (highly guarded). */
  difficulty: number;
  studentBrief: StudentBrief;
  learningObjectives: LearningObjective[];
  /** Omitted means the patient describes their own symptoms. */
  interviewee?: Interviewee;
  medical: MedicalGroundTruth;
  personalities: Personality[];
  defaultPersonalityId: string;
  extensions?: Record<string, unknown>;
}

/**
 * The person answering when that is not the patient. For any relationship
 * other than "self", age, sex and voice are required (schema if/then).
 */
export interface Interviewee {
  relationship: IntervieweeRelationship;
  name?: string;
  age?: number;
  sex?: Sex;
  behaviour: Behaviour;
  voice?: VoiceProfile;
  note?: string;
}
