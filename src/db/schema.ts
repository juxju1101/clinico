import {
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { ChatBubbleItem } from "@/components/ui/ChatTranscript";
import type {
  ChatSessionStatus,
  SessionEvaluationStatus,
  SessionPerformanceMetrics,
} from "@/lib/chat-sessions";
import type { LoadedProductionCase } from "@/lib/patient-engine-server";
import type { PatientCaseV1 } from "@/modules/patient-case/types";
import type {
  DoctorWrapUp,
  SessionEvaluationResult,
} from "@/lib/session-evaluation";
import type { EmotionState } from "@/types/patient";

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

export interface ConsultationSessionMetadata {
  patientCase?: LoadedProductionCase;
  revealedFactIds?: string[];
  factsTotalCount?: number;
  criticalFactsTotalCount?: number;
  revealedCriticalFactsCount?: number;
  avgLatencyMs?: number;
  evaluationSummary?: string;
  strengths?: string[];
  improvements?: string[];
  missedCriticalFacts?: string[];
}

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  username: text("username").notNull(),
  usernameNormalized: text("username_normalized").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  bio: text("bio"),
  semester: integer("semester"),
  university: text("university"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const authSessions = pgTable(
  "auth_sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index("auth_sessions_user_id_idx").on(table.userId)]
);

export const consultationSessions = pgTable(
  "consultation_sessions",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    id: text("id").notNull(),
    roleId: text("role_id").notNull(),
    roleName: text("role_name").notNull(),
    patientName: text("patient_name").notNull(),
    patientMeta: text("patient_meta").notNull(),
    difficulty: integer("difficulty").notNull(),
    status: text("status").$type<ChatSessionStatus>().notNull(),
    elapsedSeconds: integer("elapsed_seconds").notNull().default(0),
    startedAt: text("started_at"),
    completedAt: text("completed_at"),
    emotion: text("emotion").$type<EmotionState>().notNull().default("neutral"),
    caseKey: text("case_key"),
    caseId: text("case_id"),
    personalityId: text("personality_id"),
    overallScore: integer("overall_score"),
    evaluationStatus: text("evaluation_status").$type<SessionEvaluationStatus>(),
    messages: jsonb("messages").$type<ChatBubbleItem[]>().default([]).notNull(),
    metrics: jsonb("metrics").$type<SessionPerformanceMetrics | null>(),
    doctorWrapUp: jsonb("doctor_wrap_up").$type<DoctorWrapUp | null>(),
    evaluation: jsonb("evaluation").$type<SessionEvaluationResult | null>(),
    metadata: jsonb("metadata").$type<ConsultationSessionMetadata | null>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.id] }),
    index("consultation_sessions_user_updated_idx").on(
      table.userId,
      table.updatedAt
    ),
  ]
);

export const sharedPatients = pgTable(
  "shared_patients",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    token: text("token").notNull().unique(),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdByUsername: text("created_by_username"),
    contentHash: text("content_hash").notNull().unique(),
    specialty: text("specialty").notNull(),
    difficulty: text("difficulty").notNull(),
    personalityId: text("personality_id").notNull(),
    patientName: text("patient_name").notNull(),
    patientAge: integer("patient_age"),
    patientSex: text("patient_sex"),
    chiefComplaint: text("chief_complaint").notNull(),
    loadedCase: jsonb("loaded_case").$type<LoadedProductionCase>().notNull(),
    patientCaseV1: jsonb("patient_case_v1").$type<PatientCaseV1 | null>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("shared_patients_created_by_user_idx").on(table.createdByUserId),
  ]
);

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;
export type AuthSessionRow = typeof authSessions.$inferSelect;
export type ConsultationSessionRow = typeof consultationSessions.$inferSelect;
export type NewConsultationSessionRow = typeof consultationSessions.$inferInsert;
export type SharedPatientRow = typeof sharedPatients.$inferSelect;
export type NewSharedPatientRow = typeof sharedPatients.$inferInsert;
