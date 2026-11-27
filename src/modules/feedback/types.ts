import type { FactCategory, PatientCase } from "@/types/patient";

export interface SkillDimensionScore {
  dimension:
    | "rapport_empathy"
    | "history_completeness"
    | "question_structure"
    | "red_flag_recognition"
    | "communication_clarity";
  label: string;
  score: number; // 0..100
  notes: string;
}

export interface ExtractedHistorySection {
  category: FactCategory;
  revealedFacts: string[];
  missedCriticalFacts: string[];
}

export interface FeedbackReport {
  sessionId: string;
  caseId: string;
  overallScore: number; // 0..100
  summary: string;
  skillMatrix: SkillDimensionScore[];
  extractedHistory: ExtractedHistorySection[];
  strengths: string[];
  improvements: string[];
}

export interface GraderInput {
  sessionId: string;
  patientCase: PatientCase;
  revealedFactIds: string[];
  transcript: Array<{
    speaker: "student" | "patient" | "system";
    text: string;
  }>;
}
