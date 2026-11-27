import {
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export type Department = "ER" | "GP" | "CARDIOLOGY";

export type SessionStatus = "in_progress" | "passed" | "repeat";

export type MedicalFactCategory =
  | "chief_complaint"
  | "hpi"
  | "pmh"
  | "medications"
  | "allergies"
  | "social_history"
  | "family_history"
  | "ros"
  | "red_flag";

export interface MedicalTruthFact {
  id: string;
  category: MedicalFactCategory;
  label: string;
  /** Strictly lay-language description as the patient would say it */
  layDescription: string;
  /** Strict selective disclosure trigger for the patient persona */
  disclosureTrigger: string;
  isCritical: boolean;
  points: number;
}

export interface MedicalTruth {
  chiefComplaint: string;
  setting: string;
  vitals: {
    bp: string;
    hr: number;
    rr: number;
    tempC: number;
    spo2: number;
  };
  facts: MedicalTruthFact[];
  clinicalPearls: string[];
}

export interface CasePersona {
  name: string;
  age: number;
  sex: "male" | "female" | "non-binary";
  occupation: string;
  archetype: string;
  personalityTraits: string[];
  communicationStyle: string;
  baselineEmotion: string;
  openingLine: string;
  voice: string;
  systemPromptDirectives: string;
}

export interface TranscriptTurn {
  speaker: "student" | "patient" | "system";
  text: string;
  timestamp?: number;
}

export interface RevealedFactRecord {
  factId: string;
  label: string;
  category: string;
  evidenceQuote?: string;
}

export interface SkillDimensionBreakdown {
  dimension:
    | "rapport_empathy"
    | "history_completeness"
    | "question_structure"
    | "red_flag_recognition"
    | "next_step_management";
  label: string;
  score: number;
  notes: string;
}

export interface NextStepAssessment {
  suggestedByStudent: boolean;
  usedRawDiagnosisInsteadOfPlan: boolean;
  studentActionSummary: string;
  expectedNextStep: string;
  feedback: string;
}

export interface SessionFeedback {
  overallScore: number;
  status: "passed" | "repeat";
  summary: string;
  nextStepAssessment: NextStepAssessment;
  skillBreakdown: SkillDimensionBreakdown[];
  revealedFacts: string[];
  missedCriticalFacts: string[];
  strengths: string[];
  improvements: string[];
}

export const cases = pgTable("cases", {
  id: text("id").primaryKey(),
  department: text("department").$type<Department>().notNull(),
  difficulty: integer("difficulty").notNull(),
  recommendedDurationSec: integer("recommended_duration_sec").notNull(),
  diagnosis: text("diagnosis").notNull(),
  expectedNextStep: text("expected_next_step").notNull(),
  medicalTruth: jsonb("medical_truth").$type<MedicalTruth>().notNull(),
  persona: jsonb("persona").$type<CasePersona>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const sessions = pgTable("sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  caseId: text("case_id")
    .notNull()
    .references(() => cases.id, { onDelete: "cascade" }),
  guestName: text("guest_name").notNull(),
  status: text("status")
    .$type<SessionStatus>()
    .notNull()
    .default("in_progress"),
  score: integer("score"),
  durationSec: integer("duration_sec"),
  transcript: jsonb("transcript").$type<TranscriptTurn[]>().default([]).notNull(),
  revealedFacts: jsonb("revealed_facts")
    .$type<RevealedFactRecord[]>()
    .default([])
    .notNull(),
  feedback: jsonb("feedback").$type<SessionFeedback | null>(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export type CaseRow = typeof cases.$inferSelect;
export type NewCaseRow = typeof cases.$inferInsert;
export type SessionRow = typeof sessions.$inferSelect;
export type NewSessionRow = typeof sessions.$inferInsert;
