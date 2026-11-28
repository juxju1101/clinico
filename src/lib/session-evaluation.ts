import { z } from "zod";
import {
  extractDiscoveredFactsFromTranscript,
  type DiscoveryFactCandidate,
} from "@/lib/fact-discovery";
import { createGeminiClient } from "@/modules/llm/gemini";
import { createDeepSeekClient } from "@/modules/llm/deepseek";
import type { LlmRequest } from "@/modules/llm/types";
import type { DeepReadonly, PatientCaseV1 } from "@/modules/patient-case/types";
import type { LoadedProductionCase } from "@/lib/patient-engine-server";
import type { FactItem } from "@/types/patient";

export const EVALUATOR_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
  "deepseek-flash",
  "heuristic-fallback",
] as const;

export type EvaluatorModel = (typeof EVALUATOR_MODELS)[number];

export const EVALUATION_SKILL_DOMAINS = [
  "historyTaking",
  "redFlagScreening",
  "clinicalReasoning",
  "communication",
  "emotionalIntelligence",
  "clinicalWrapUp",
] as const;

export type EvaluationDomain = (typeof EVALUATION_SKILL_DOMAINS)[number];

export const DISPOSITION_ACTIONS = [
  "discharge_home",
  "refer_specialist",
  "prescribe_medication",
  "order_diagnostics",
  "emergency_inpatient",
] as const;

export type DispositionAction = (typeof DISPOSITION_ACTIONS)[number];

export const DISPOSITION_ACTION_LABELS: Record<DispositionAction, string> = {
  discharge_home: "Send home / Reassure",
  refer_specialist: "Refer to specialist",
  prescribe_medication: "Prescribe medication",
  order_diagnostics: "Order labs / imaging",
  emergency_inpatient: "Urgent / Inpatient care",
};

export function formatDispositionAction(action?: string): string {
  if (!action) return "Not specified";
  if (action in DISPOSITION_ACTION_LABELS) {
    return DISPOSITION_ACTION_LABELS[action as DispositionAction];
  }
  return action.replace(/_/g, " ");
}

export const DoctorWrapUpSchema = z.object({
  findingsKeywords: z.array(z.string()).default([]),
  suspectedDiagnosis: z.string().default(""),
  dispositionAction: z.string().default(""),
  dispositionNotes: z.string().default(""),
});

export type DoctorWrapUp = z.infer<typeof DoctorWrapUpSchema>;

export const PrematureClosureSchema = z.object({
  wasPremature: z.boolean(),
  severity: z.enum(["none", "mild", "critical"]),
  explanation: z.string().min(1),
});

export type PrematureClosure = z.infer<typeof PrematureClosureSchema>;

export const WrapUpEvaluationSchema = z.object({
  diagnosisScore: z.number().min(0).max(100),
  diagnosisFeedback: z.string().min(1),
  dispositionScore: z.number().min(0).max(100),
  dispositionFeedback: z.string().min(1),
  prematureClosure: PrematureClosureSchema,
});

export type WrapUpEvaluation = z.infer<typeof WrapUpEvaluationSchema>;

export const EmotionalIntelligenceSchema = z.object({
  score: z.number().min(0).max(100),
  empathyAndValidation: z.number().min(0).max(100),
  activeListeningAndPacing: z.number().min(0).max(100),
  patientCenteredLanguage: z.number().min(0).max(100),
  highlights: z.array(z.string().min(1)),
  growthAreas: z.array(z.string().min(1)),
});

export type EmotionalIntelligence = z.infer<typeof EmotionalIntelligenceSchema>;

export const SkillDemonstratedSchema = z.object({
  skill: z.string().min(1),
  evidence: z.string().min(1),
  domain: z.string().min(1).optional(),
});

export type SkillDemonstrated = z.infer<typeof SkillDemonstratedSchema>;

export const SkillToWorkOnSchema = z.object({
  skill: z.string().min(1),
  recommendation: z.string().min(1),
  priority: z.enum(["high", "medium", "low"]).optional(),
  domain: z.string().min(1).optional(),
});

export type SkillToWorkOn = z.infer<typeof SkillToWorkOnSchema>;

export const FactCoverageItemSchema = z.object({
  id: z.string().min(1).optional(),
  label: z.string().min(1),
  isRedFlag: z.boolean().optional(),
});

export type FactCoverageItem = z.infer<typeof FactCoverageItemSchema>;

export const FactCoverageSchema = z.object({
  elicited: z.array(FactCoverageItemSchema),
  missed: z.array(FactCoverageItemSchema),
  redFlagsElicited: z.number().int().min(0),
  redFlagsTotal: z.number().int().min(0),
});

export type FactCoverage = z.infer<typeof FactCoverageSchema>;

export const DomainScoresSchema = z.object({
  historyTaking: z.number().min(0).max(100),
  redFlagScreening: z.number().min(0).max(100),
  clinicalReasoning: z.number().min(0).max(100),
  communication: z.number().min(0).max(100),
});

export type DomainScores = z.infer<typeof DomainScoresSchema>;

export const SessionEvaluationResultSchema = z.object({
  overallScore: z.number().min(0).max(100),
  domainScores: DomainScoresSchema,
  summary: z.string().min(1),
  skillsDemonstrated: z.array(SkillDemonstratedSchema),
  skillsToWorkOn: z.array(SkillToWorkOnSchema),
  factCoverage: FactCoverageSchema,
  wrapUpEvaluation: WrapUpEvaluationSchema.optional(),
  emotionalIntelligence: EmotionalIntelligenceSchema.optional(),
  evaluatorModel: z.enum(EVALUATOR_MODELS),
  evaluatedAt: z.string().min(1),
});

export type SessionEvaluationResult = z.infer<
  typeof SessionEvaluationResultSchema
>;

/** Internal schema for raw LLM output before attaching evaluatorModel/evaluatedAt. */
const LlmEvaluationPayloadSchema = z.object({
  overallScore: z.number().min(0).max(100),
  domainScores: DomainScoresSchema,
  summary: z.string().min(12),
  skillsDemonstrated: z.array(SkillDemonstratedSchema),
  skillsToWorkOn: z.array(SkillToWorkOnSchema),
  factCoverage: FactCoverageSchema,
  wrapUpEvaluation: WrapUpEvaluationSchema.optional(),
  emotionalIntelligence: EmotionalIntelligenceSchema.optional(),
  confidence: z.number().min(0).max(1).optional(),
});

export interface TranscriptTurnInput {
  speaker: "doctor" | "student" | "patient";
  text: string;
}

export interface SessionEvaluationInput {
  transcript: TranscriptTurnInput[];
  /** Full PatientCaseV1 ground truth when available (server/tests). */
  patientCaseV1?: DeepReadonly<PatientCaseV1>;
  /** LoadedProductionCase when available from client/server session. */
  loadedCase?: LoadedProductionCase;
  /** Optional personality ID for PatientCaseV1 EQ evaluation. */
  personalityId?: string;
  /** Optional fallback metadata for preset/custom consultations without a full case. */
  roleName?: string;
  patientName?: string;
  chiefComplaint?: string;
  difficulty?: number;
  elapsedSeconds?: number;
  facts?: FactItem[];
  revealedFactIds?: string[];
  /** Optional structured clinical wrap-up submitted by the clinician before ending. */
  doctorWrapUp?: DoctorWrapUp;
}

export interface ModelInvocationSpec {
  id: Exclude<EvaluatorModel, "heuristic-fallback">;
  provider: "gemini" | "deepseek";
  model: string;
  thinking: "none" | "low";
  request: LlmRequest;
  timeoutMs: number;
}

export interface EvaluateSessionOptions {
  /** Injectable model runner for deterministic testing of the 4-tier cascade. */
  callModel?: (spec: ModelInvocationSpec) => Promise<string>;
  /** Per-tier timeout in milliseconds (default 15_000). */
  timeoutMs?: number;
  /** Optional environment map for API keys (defaults to process.env). */
  env?: Record<string, string | undefined>;
  /** Optional custom fetch implementation for LLM HTTP clients. */
  fetchImpl?: typeof fetch;
  /** Optional clock for deterministic timestamps. */
  now?: () => Date;
}

export const EVALUATION_MODEL_TIERS: readonly {
  id: Exclude<EvaluatorModel, "heuristic-fallback">;
  provider: "gemini" | "deepseek";
  model: string;
  thinking: "none" | "low";
}[] = [
  {
    id: "gemini-3.5-flash-lite",
    provider: "gemini",
    model: "gemini-3.5-flash-lite",
    thinking: "low",
  },
  {
    id: "gemini-3.8-flash",
    provider: "gemini",
    model: "gemini-3.8-flash",
    thinking: "low",
  },
  {
    id: "deepseek-flash",
    provider: "deepseek",
    model: "deepseek-flash",
    thinking: "none",
  },
] as const;

const DEFAULT_EVAL_TIMEOUT_MS = 15_000;

const EVALUATION_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  required: [
    "overallScore",
    "domainScores",
    "summary",
    "skillsDemonstrated",
    "skillsToWorkOn",
    "factCoverage",
    "wrapUpEvaluation",
    "emotionalIntelligence",
  ],
  properties: {
    overallScore: { type: "number", minimum: 0, maximum: 100 },
    domainScores: {
      type: "object",
      required: [
        "historyTaking",
        "redFlagScreening",
        "clinicalReasoning",
        "communication",
      ],
      properties: {
        historyTaking: { type: "number", minimum: 0, maximum: 100 },
        redFlagScreening: { type: "number", minimum: 0, maximum: 100 },
        clinicalReasoning: { type: "number", minimum: 0, maximum: 100 },
        communication: { type: "number", minimum: 0, maximum: 100 },
      },
    },
    summary: { type: "string" },
    confidence: { type: "number", minimum: 0, maximum: 1 },
    skillsDemonstrated: {
      type: "array",
      items: {
        type: "object",
        required: ["skill", "evidence"],
        properties: {
          skill: { type: "string" },
          evidence: { type: "string" },
          domain: { type: "string" },
        },
      },
    },
    skillsToWorkOn: {
      type: "array",
      items: {
        type: "object",
        required: ["skill", "recommendation"],
        properties: {
          skill: { type: "string" },
          recommendation: { type: "string" },
          priority: { type: "string", enum: ["high", "medium", "low"] },
          domain: { type: "string" },
        },
      },
    },
    factCoverage: {
      type: "object",
      required: ["elicited", "missed", "redFlagsElicited", "redFlagsTotal"],
      properties: {
        elicited: {
          type: "array",
          items: {
            type: "object",
            required: ["label"],
            properties: {
              id: { type: "string" },
              label: { type: "string" },
              isRedFlag: { type: "boolean" },
            },
          },
        },
        missed: {
          type: "array",
          items: {
            type: "object",
            required: ["label"],
            properties: {
              id: { type: "string" },
              label: { type: "string" },
              isRedFlag: { type: "boolean" },
            },
          },
        },
        redFlagsElicited: { type: "integer", minimum: 0 },
        redFlagsTotal: { type: "integer", minimum: 0 },
      },
    },
    wrapUpEvaluation: {
      type: "object",
      required: [
        "diagnosisScore",
        "diagnosisFeedback",
        "dispositionScore",
        "dispositionFeedback",
        "prematureClosure",
      ],
      properties: {
        diagnosisScore: { type: "number", minimum: 0, maximum: 100 },
        diagnosisFeedback: { type: "string" },
        dispositionScore: { type: "number", minimum: 0, maximum: 100 },
        dispositionFeedback: { type: "string" },
        prematureClosure: {
          type: "object",
          required: ["wasPremature", "severity", "explanation"],
          properties: {
            wasPremature: { type: "boolean" },
            severity: { type: "string", enum: ["none", "mild", "critical"] },
            explanation: { type: "string" },
          },
        },
      },
    },
    emotionalIntelligence: {
      type: "object",
      required: [
        "score",
        "empathyAndValidation",
        "activeListeningAndPacing",
        "patientCenteredLanguage",
        "highlights",
        "growthAreas",
      ],
      properties: {
        score: { type: "number", minimum: 0, maximum: 100 },
        empathyAndValidation: { type: "number", minimum: 0, maximum: 100 },
        activeListeningAndPacing: { type: "number", minimum: 0, maximum: 100 },
        patientCenteredLanguage: { type: "number", minimum: 0, maximum: 100 },
        highlights: { type: "array", items: { type: "string" } },
        growthAreas: { type: "array", items: { type: "string" } },
      },
    },
  },
};

interface NormalizedFact {
  id: string;
  label: string;
  category: string;
  isRedFlag: boolean;
  isCritical: boolean;
  keywords: string[];
  layAnswer?: string;
  rationale?: string;
  finding?: "present" | "absent";
  topics?: string[];
  tags?: string[];
  awareness?: "knows" | "unknown_to_patient";
}

interface NormalizedCaseContext {
  patientName: string;
  roleName: string;
  department?: string;
  chiefComplaint: string;
  difficulty: number;
  expectedDiagnosis?: string;
  differentialDiagnoses: string[];
  correctNextStep?: string;
  nextStepUrgency?: "immediate" | "urgent" | "routine" | "elective";
  personalitySummary?: string;
  facts: NormalizedFact[];
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "have",
  "has",
  "had",
  "been",
  "were",
  "are",
  "was",
  "but",
  "not",
  "you",
  "your",
  "about",
  "into",
  "over",
  "after",
  "before",
  "when",
  "what",
  "where",
  "which",
  "while",
  "very",
  "just",
  "some",
  "more",
  "than",
  "also",
  "patient",
  "reports",
  "denies",
  "history",
  "positive",
  "negative",
  "present",
  "absent",
  "associated",
  "symptoms",
  "symptom",
  "mild",
  "moderate",
  "severe",
]);

function extractTokens(text: string): string[] {
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !STOP_WORDS.has(w))
    )
  );
}

function normalizeCaseContext(
  input: SessionEvaluationInput
): NormalizedCaseContext {
  if (input.patientCaseV1) {
    const doc = input.patientCaseV1;
    const redFlagMap = new Map(
      doc.medical.clinicalAssessment.redFlags.map((rf) => [
        rf.factId,
        rf.rationale,
      ])
    );
    const essentialSet = new Set(
      doc.medical.clinicalAssessment.essentialFactIds
    );
    const onFileIds = Array.isArray(doc.extensions?.onFileFactIds)
      ? new Set(
          doc.extensions.onFileFactIds.filter(
            (id): id is string => typeof id === "string"
          )
        )
      : new Set<string>();

    const facts: NormalizedFact[] = doc.medical.facts
      .filter((f) => !onFileIds.has(f.id))
      .map((fact) => {
        const isRedFlag = redFlagMap.has(fact.id);
        const layAnswer =
          fact.layPhrasing.answer ?? fact.layPhrasing.unknownAnswer;
        const keywords = Array.from(
          new Set([
            ...fact.topics.map((t) => t.toLowerCase()),
            ...extractTokens(fact.groundTruth.description),
            ...(layAnswer ? extractTokens(layAnswer) : []),
          ])
        );
        return {
          id: fact.id,
          label: fact.groundTruth.description,
          category: isRedFlag ? "red_flag" : fact.category,
          isRedFlag,
          isCritical: isRedFlag || essentialSet.has(fact.id),
          keywords,
          layAnswer,
          rationale: redFlagMap.get(fact.id),
          finding: fact.groundTruth.finding,
          topics: [...fact.topics],
          tags: [fact.category, ...fact.topics],
          awareness: fact.awareness,
        };
      });

    const matchedPersonality =
      doc.personalities.find(
        (p) => p.id === (input.personalityId ?? doc.defaultPersonalityId)
      ) ?? doc.personalities[0];
    const personalitySummary = matchedPersonality
      ? `${matchedPersonality.label} (${matchedPersonality.type}, ${matchedPersonality.behaviour.emotionalBaseline} baseline, ${matchedPersonality.behaviour.disclosureWillingness} disclosure)`
      : undefined;

    return {
      patientName: doc.profile.name,
      roleName: doc.metadata.specialty ?? doc.metadata.department,
      department: doc.metadata.department,
      chiefComplaint: doc.studentBrief.referralReason,
      difficulty: doc.difficulty,
      expectedDiagnosis: doc.medical.clinicalAssessment.expectedDiagnosis,
      differentialDiagnoses: [
        ...doc.medical.clinicalAssessment.differentialDiagnoses,
      ],
      correctNextStep: doc.medical.clinicalAssessment.correctNextStep.description,
      nextStepUrgency: doc.medical.clinicalAssessment.correctNextStep.urgency,
      personalitySummary,
      facts,
    };
  }

  const rawFacts = (input.loadedCase?.facts ?? input.facts ?? []).filter(
    (f) => !f.onFile
  );
  const facts: NormalizedFact[] = rawFacts.map((fact) => {
    const isRedFlag = fact.category === "red_flag";
    const keywords = Array.from(
      new Set([
        ...(fact.disclosure.requiredKeywords ?? []).map((k) => k.toLowerCase()),
        ...(fact.tags ?? []).map((t) => t.toLowerCase()),
        ...extractTokens(fact.label),
        ...extractTokens(fact.detail),
      ])
    );
    return {
      id: fact.id,
      label: fact.label,
      category: fact.category,
      isRedFlag,
      isCritical: isRedFlag || fact.isCritical,
      keywords,
      layAnswer: fact.detail,
      finding: fact.finding,
      topics: fact.tags ?? fact.disclosure.requiredKeywords,
      tags: fact.tags,
    };
  });

  return {
    patientName:
      input.patientName ??
      input.loadedCase?.payload.patientMeta?.name ??
      "Simulated Patient",
    roleName:
      input.roleName ??
      input.loadedCase?.specialty ??
      input.loadedCase?.department ??
      "Clinician",
    department: input.loadedCase?.department,
    chiefComplaint:
      input.chiefComplaint ??
      input.loadedCase?.chart.chiefComplaint ??
      input.loadedCase?.payload.patientMeta?.chiefComplaint ??
      "Clinical consultation",
    difficulty: input.difficulty ?? input.loadedCase?.difficulty ?? 5,
    differentialDiagnoses: [],
    personalitySummary: input.loadedCase?.personalityLabel,
    facts,
  };
}

function isClinicianSpeaker(speaker: TranscriptTurnInput["speaker"]): boolean {
  return speaker === "doctor" || speaker === "student";
}

const CLINICAL_KEYWORDS_RE =
  /\b(pain|ache|tightness|pressure|chest|breath|shortness|dyspnea|cough|fever|chills|sweat|diaphoresis|nausea|vomit|dizzy|lightheaded|faint|syncope|headache|numb|tingl|weakness|vision|blur|radiat|arm|jaw|shoulder|back|leg|stomach|abdomen|sleep|insomnia|mood|anxiet|stress|depress|suicid|harm|hurt|thirst|urin|bathroom|weight|appetite|fatigue|tired|medicat|pill|drug|dose|allerg|smoke|tobacco|alcohol|drink|wine|beer|family|heart|blood pressure|hypertension|diabetes|asthma|surgery|onset|started|duration|how long|worse|better|trigger|scale|1 to 10|severity|ecg|ekg|troponin|blood test|lab|x-ray|scan|mri|ct|exam|check|emergency|hospital|clinic|follow[- ]?up|referral|safe)\b/i;

const EMPATHY_PATTERNS = [
  /\b(sorry|understand|sounds\s+(really\s+)?(hard|tough|scary|exhausting|frustrating|uncomfortable|painful|stressful|worrying))\b/i,
  /\b(thank you for (telling|sharing|coming)|appreciate you|glad you came)\b/i,
  /\b(must be|i can see|take your time|make sure you('re| are) safe|we('ll| will) take good care|here to help)\b/i,
];

const OPEN_QUESTION_RE =
  /\b(what brings|tell me (more )?about|how has|how does|what tends|can you describe|walk me through|what else|anything else)\b/i;

const HISTORY_DOMAIN_PATTERNS: Array<{ name: string; re: RegExp }> = [
  {
    name: "onset_timing",
    re: /\b(when did|how long|started|begin|duration|constant|comes and goes|frequency|pattern|before)\b/i,
  },
  {
    name: "character_severity",
    re: /\b(describe|feel like|sharp|dull|tight|pressure|burning|throbbing|severity|scale|1 to 10|how bad|radiat|spread|arm|jaw|shoulder|back|leg)\b/i,
  },
  {
    name: "modifying_associated",
    re: /\b(worse|better|trigger|exertion|rest|moving|eating|breath|sweat|nausea|dizzy|fever|numb|vision|thirst)\b/i,
  },
  {
    name: "pmh_meds_allergies",
    re: /\b(medical history|conditions|blood pressure|diabetes|heart|medicat|taking any|pills|prescript|allerg|surgery|hospital)\b/i,
  },
  {
    name: "social_family",
    re: /\b(smoke|smoking|tobacco|alcohol|drink|wine|caffeine|coffee|work|stress|family history|parents|siblings|sleep|diet)\b/i,
  },
];

const MANAGEMENT_NEXT_STEP_RE =
  /\b(ecg|ekg|electrocardiogram|troponin|blood test|labs|x-ray|ct|mri|ultrasound|holter|monitor|physical exam|vitals|refer|specialist|emergency|urgent|admit|follow[- ]?up|plan|recommend|start|prescrib|aspirin|nitro|safety net|return if|call 911|immediate)\b/i;

const RED_FLAG_SCREEN_RE =
  /\b(radiat|jaw|left arm|shoulder|cold sweat|diaphoresis|shortness of breath|chest pain|faint|syncope|pass(ed)? out|lightheaded|worst headache|thunderclap|stiff neck|numbness|weakness|slurred|saddle|bowel|bladder|incontinence|fever|weight loss|coughing blood|hemoptysis|blood in|suicid|harm yourself|safe at home)\b/i;

interface TranscriptSignals {
  clinicianTurns: TranscriptTurnInput[];
  patientTurns: TranscriptTurnInput[];
  clinicianText: string;
  clinicallyRelevantTurns: number;
  questionTurns: number;
  openQuestionTurns: number;
  empathyHits: number;
  historyDomainsCovered: string[];
  hasNextStepPlan: boolean;
  hasRedFlagScreeningLanguage: boolean;
  isMinimalOrOffTopic: boolean;
}

function analyzeTranscriptSignals(
  transcript: TranscriptTurnInput[]
): TranscriptSignals {
  const cleaned = transcript.filter((t) => t.text.trim().length > 0);
  const clinicianTurns = cleaned.filter((t) => isClinicianSpeaker(t.speaker));
  const patientTurns = cleaned.filter((t) => t.speaker === "patient");
  const clinicianText = clinicianTurns.map((t) => t.text).join(" ");

  let clinicallyRelevantTurns = 0;
  let questionTurns = 0;
  let openQuestionTurns = 0;
  let empathyHits = 0;

  for (const turn of clinicianTurns) {
    const txt = turn.text.trim();
    const isClinical = CLINICAL_KEYWORDS_RE.test(txt);
    if (isClinical) clinicallyRelevantTurns += 1;
    if (txt.includes("?") || /\b(tell me|describe|walk me)\b/i.test(txt)) {
      questionTurns += 1;
    }
    if (OPEN_QUESTION_RE.test(txt)) {
      openQuestionTurns += 1;
    }
    for (const pattern of EMPATHY_PATTERNS) {
      if (pattern.test(txt)) {
        empathyHits += 1;
        break;
      }
    }
  }

  const historyDomainsCovered = HISTORY_DOMAIN_PATTERNS.filter((d) =>
    d.re.test(clinicianText)
  ).map((d) => d.name);

  const hasNextStepPlan = MANAGEMENT_NEXT_STEP_RE.test(clinicianText);
  const hasRedFlagScreeningLanguage = RED_FLAG_SCREEN_RE.test(clinicianText);

  const isMinimalOrOffTopic =
    clinicianTurns.length === 0 ||
    (clinicallyRelevantTurns === 0 && historyDomainsCovered.length === 0) ||
    (clinicallyRelevantTurns <= 1 &&
      clinicianTurns.length <= 2 &&
      historyDomainsCovered.length === 0 &&
      !hasNextStepPlan &&
      !hasRedFlagScreeningLanguage);

  return {
    clinicianTurns,
    patientTurns,
    clinicianText,
    clinicallyRelevantTurns,
    questionTurns,
    openQuestionTurns,
    empathyHits,
    historyDomainsCovered,
    hasNextStepPlan,
    hasRedFlagScreeningLanguage,
    isMinimalOrOffTopic,
  };
}

function truncateQuote(text: string, maxLen = 110): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, maxLen - 1).trimEnd()}…`;
}

function computeFactCoverage(
  ctx: NormalizedCaseContext,
  signals: TranscriptSignals,
  transcript: TranscriptTurnInput[],
  revealedFactIds?: string[]
): {
  coverage: FactCoverage;
  elicitedFacts: NormalizedFact[];
  missedFacts: NormalizedFact[];
} {
  const revealedSet = new Set(revealedFactIds ?? []);

  const discoveredIds = new Set<string>();
  if (!signals.isMinimalOrOffTopic && ctx.facts.length > 0) {
    const candidates: DiscoveryFactCandidate[] = ctx.facts
      .filter((fact) => !revealedSet.has(fact.id))
      .map((fact) => ({
        id: fact.id,
        category: fact.category,
        label: fact.label,
        layDescription: fact.layAnswer ?? fact.label,
        isCritical: fact.isCritical,
        ...(fact.finding ? { finding: fact.finding } : {}),
        ...(fact.topics ? { topics: fact.topics } : {}),
        ...(fact.tags ? { tags: fact.tags } : {}),
        ...(fact.awareness ? { awareness: fact.awareness } : {}),
      }));

    for (const match of extractDiscoveredFactsFromTranscript(
      transcript,
      candidates
    )) {
      discoveredIds.add(match.factId);
    }
  }

  const elicitedFacts: NormalizedFact[] = [];
  const missedFacts: NormalizedFact[] = [];

  for (const fact of ctx.facts) {
    if (revealedSet.has(fact.id) || discoveredIds.has(fact.id)) {
      elicitedFacts.push(fact);
    } else {
      missedFacts.push(fact);
    }
  }

  const redFlagsTotal = ctx.facts.filter((f) => f.isRedFlag).length;
  const redFlagsElicited = elicitedFacts.filter((f) => f.isRedFlag).length;

  return {
    elicitedFacts,
    missedFacts,
    coverage: {
      elicited: elicitedFacts.map((f) => ({
        id: f.id,
        label: f.label,
        isRedFlag: f.isRedFlag,
      })),
      missed: missedFacts.map((f) => ({
        id: f.id,
        label: f.label,
        isRedFlag: f.isRedFlag,
      })),
      redFlagsElicited,
      redFlagsTotal,
    },
  };
}

const MEDICAL_JARGON_TERMS = [
  "myocardial infarction",
  "diaphoresis",
  "dyspnea",
  "menorrhagia",
  "hemoptysis",
  "syncope",
  "presyncope",
  "orthopnea",
  "hematochezia",
  "paresthesia",
  "tachypnea",
  "pericarditis",
  "pneumothorax",
  "ischemia",
  "dysuria",
  "cyanosis",
  "bradycardia",
  "tachycardia",
  "epigastric",
  "substernal",
  "atherosclerosis",
  "anticoagulation",
] as const;

const PLAIN_LANGUAGE_BRIDGE_RE =
  /\b(which means|in other words|meaning|basically|simply put|that is to say|in plain terms)\b/i;

const PATIENT_EMOTIONAL_CUE_RE =
  /\b(scared|worried|anxious|nervous|afraid|terrified|overwhelmed|exhausted|frustrated|probably just|over nothing|dragged me|hurts|painful|tired|can't sleep|won't switch off)\b/i;

const CLINICAL_SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ["acute coronary syndrome", "acs", "nstemi", "stemi", "myocardial infarction", "heart attack", "unstable angina", "coronary"],
  ["iron deficiency anemia", "ida", "anemia", "ferritin", "menorrhagia"],
  ["pulmonary embolism", "pe", "blood clot"],
  ["atrial fibrillation", "afib", "a-fib", "arrhythmia", "holiday heart"],
  ["deep vein thrombosis", "dvt"],
  ["urinary tract infection", "uti", "cystitis"],
  ["gastroesophageal reflux", "gerd", "acid reflux", "indigestion"],
  ["plantar fasciitis", "pes planus", "flat feet", "orthopedics", "insoles", "orthotics"],
  ["insomnia", "anxiety", "generalized anxiety", "burnout", "stress"],
  ["diabetes", "type 2 diabetes", "hyperglycemia", "diabetic"],
  ["lumbar radiculopathy", "sciatica", "disc herniation", "herniated disc"],
];

function expandClinicalText(text: string): string {
  const lower = text.toLowerCase();
  const additions: string[] = [];
  for (const group of CLINICAL_SYNONYM_GROUPS) {
    if (group.some((term) => lower.includes(term))) {
      additions.push(...group);
    }
  }
  return additions.length > 0 ? `${lower} ${additions.join(" ")}` : lower;
}

function tokenOverlapRatio(source: string, target: string): number {
  const targetTokens = extractTokens(expandClinicalText(target));
  if (targetTokens.length === 0) return 0;
  const expandedSource = expandClinicalText(source);
  const hits = targetTokens.filter((tok) => expandedSource.includes(tok)).length;
  return hits / targetTokens.length;
}

function evaluateEmotionalIntelligence(
  ctx: NormalizedCaseContext,
  signals: TranscriptSignals
): EmotionalIntelligence {
  if (signals.isMinimalOrOffTopic) {
    const hasGreeting = signals.clinicianTurns.some((t) =>
      /\b(hello|hi|good (morning|afternoon|evening)|welcome)\b/i.test(t.text)
    );
    const empathyAndValidation = clampScore(
      (hasGreeting ? 18 : 8) + Math.min(12, signals.empathyHits * 6)
    );
    const activeListeningAndPacing = clampScore(
      signals.clinicallyRelevantTurns * 10 + Math.min(10, signals.openQuestionTurns * 5)
    );
    const patientCenteredLanguage = clampScore(hasGreeting ? 28 : 14);
    const score = clampScore(
      empathyAndValidation * 0.4 +
        activeListeningAndPacing * 0.35 +
        patientCenteredLanguage * 0.25
    );

    return {
      score,
      empathyAndValidation,
      activeListeningAndPacing,
      patientCenteredLanguage,
      highlights: [],
      growthAreas: [
        "Acknowledge the patient's presenting concern with warmth and empathy before closing.",
        "Use open-ended questions and active listening to explore the patient's perspective and worries.",
      ],
    };
  }

  const patientText = signals.patientTurns.map((t) => t.text).join(" ");
  const patientHadEmotionalCue = PATIENT_EMOTIONAL_CUE_RE.test(patientText);
  const clinicianLower = signals.clinicianText.toLowerCase();

  const validationHits = signals.empathyHits;
  const reassuranceBonus =
    /\b(make sure you('re| are) safe|here to help|take good care|glad you came|step by step|you did the right thing|makes sense|understandable)\b/i.test(
      signals.clinicianText
    )
      ? 14
      : 0;
  const checkUnderstandingBonus =
    /\b(any questions|does that make sense|how do you feel|what worries you|what are you most worried|anything else on your mind)\b/i.test(
      signals.clinicianText
    )
      ? 12
      : 0;

  let empathyAndValidation = clampScore(
    36 +
      Math.min(38, validationHits * 19) +
      reassuranceBonus +
      checkUnderstandingBonus
  );
  if (patientHadEmotionalCue && validationHits === 0) {
    empathyAndValidation = Math.min(48, empathyAndValidation);
  }

  const pacingScore =
    signals.clinicianTurns.length >= 4
      ? 24
      : signals.clinicianTurns.length === 3
        ? 18
        : signals.clinicianTurns.length === 2
          ? 10
          : 4;
  const activeListeningAndPacing = clampScore(
    30 +
      pacingScore +
      Math.min(26, signals.openQuestionTurns * 13) +
      Math.min(12, signals.questionTurns * 3) +
      (checkUnderstandingBonus > 0 ? 8 : 0)
  );

  const usedJargon = MEDICAL_JARGON_TERMS.filter((term) =>
    clinicianLower.includes(term)
  );
  const explainedJargon =
    usedJargon.length > 0 && PLAIN_LANGUAGE_BRIDGE_RE.test(signals.clinicianText);
  const jargonPenalty =
    usedJargon.length === 0
      ? 0
      : explainedJargon
        ? Math.min(10, usedJargon.length * 3)
        : Math.min(36, usedJargon.length * 14);

  const patientCenteredLanguage = clampScore(
    84 -
      jargonPenalty +
      (signals.empathyHits > 0 ? 8 : 0) +
      (signals.hasNextStepPlan ? 6 : 0) -
      (signals.clinicianTurns.length <= 2 ? 12 : 0)
  );

  const score = clampScore(
    empathyAndValidation * 0.4 +
      activeListeningAndPacing * 0.3 +
      patientCenteredLanguage * 0.3
  );

  const highlights: string[] = [];
  if (validationHits > 0) {
    const empTurn = signals.clinicianTurns.find((t) =>
      EMPATHY_PATTERNS.some((p) => p.test(t.text))
    );
    highlights.push(
      empTurn
        ? `Validated the patient's experience empathetically: "${truncateQuote(empTurn.text, 90)}".`
        : "Demonstrated empathetic validation and supportive bedside manner."
    );
  }
  if (signals.openQuestionTurns > 0 && signals.clinicianTurns.length >= 3) {
    highlights.push(
      "Used open-ended prompts and balanced pacing to let the patient share their story."
    );
  }
  if (usedJargon.length === 0 && signals.clinicianTurns.length >= 2) {
    highlights.push(
      "Communicated in clear, patient-friendly lay language without unexplained medical jargon."
    );
  } else if (explainedJargon) {
    highlights.push(
      "Bridged clinical terminology with plain-language explanations for the patient."
    );
  }

  const growthAreas: string[] = [];
  if (validationHits === 0) {
    growthAreas.push(
      patientHadEmotionalCue
        ? `Respond explicitly to ${ctx.patientName}'s emotional cues or minimization before moving into closed questions.`
        : "Offer explicit empathetic acknowledgment to build stronger rapport early in the consultation."
    );
  }
  if (usedJargon.length > 0 && !explainedJargon) {
    growthAreas.push(
      `Avoid unexplained medical jargon (${usedJargon.slice(0, 3).join(", ")}); translate clinical terms into everyday language.`
    );
  }
  if (signals.openQuestionTurns === 0 || signals.clinicianTurns.length <= 2) {
    growthAreas.push(
      "Slow the pacing with open-ended questions and invite the patient's perspective before closing."
    );
  }
  if (growthAreas.length === 0 && checkUnderstandingBonus === 0) {
    growthAreas.push(
      "Check the patient's understanding and ask if they have remaining worries before concluding."
    );
  }

  return {
    score,
    empathyAndValidation,
    activeListeningAndPacing,
    patientCenteredLanguage,
    highlights,
    growthAreas,
  };
}

function evaluateWrapUp(
  ctx: NormalizedCaseContext,
  signals: TranscriptSignals,
  coverage: FactCoverage,
  doctorWrapUp?: DoctorWrapUp
): WrapUpEvaluation {
  const missedRedFlagsCount = Math.max(
    0,
    coverage.redFlagsTotal - coverage.redFlagsElicited
  );
  const totalTrackedFacts = coverage.elicited.length + coverage.missed.length;
  const elicitedRatio =
    totalTrackedFacts > 0 ? coverage.elicited.length / totalTrackedFacts : 1;

  const isUrgentCase =
    ctx.nextStepUrgency === "immediate" ||
    ctx.nextStepUrgency === "urgent" ||
    ctx.department === "ER" ||
    /\b(immediate|urgent|emergency|ecg|ekg|troponin|911|admit|inpatient|hospital)\b/i.test(
      ctx.correctNextStep ?? ""
    );

  // 1. Premature closure detection
  let prematureSeverity: "none" | "mild" | "critical" = "none";
  let prematureExplanation =
    "Adequate clinical history and red-flag screening were completed before concluding.";

  const unsafeDischargeWithUnscreenedRedFlags =
    doctorWrapUp?.dispositionAction === "discharge_home" &&
    (missedRedFlagsCount > 0 || isUrgentCase);

  if (
    unsafeDischargeWithUnscreenedRedFlags ||
    ((signals.clinicianTurns.length <= 2 || signals.isMinimalOrOffTopic) &&
      (missedRedFlagsCount > 0 || isUrgentCase)) ||
    (coverage.redFlagsTotal > 0 &&
      coverage.redFlagsElicited === 0 &&
      signals.clinicianTurns.length <= 3)
  ) {
    prematureSeverity = "critical";
    const missedLabels = coverage.missed
      .filter((f) => f.isRedFlag)
      .slice(0, 2)
      .map((f) => f.label)
      .join("; ");
    prematureExplanation = missedLabels
      ? `Consultation ended prematurely after ${signals.clinicianTurns.length} clinician turn${signals.clinicianTurns.length === 1 ? "" : "s"} without screening critical red flags (${missedLabels}).`
      : `Consultation ended prematurely after ${signals.clinicianTurns.length} clinician turn${signals.clinicianTurns.length === 1 ? "" : "s"} before ruling out urgent high-risk pathology.`;
  } else if (
    signals.clinicianTurns.length <= 2 ||
    signals.isMinimalOrOffTopic ||
    (totalTrackedFacts >= 4 &&
      elicitedRatio < 0.35 &&
      signals.historyDomainsCovered.length <= 2)
  ) {
    prematureSeverity = "mild";
    prematureExplanation = `Consultation closed early (${signals.clinicianTurns.length} clinician turn${signals.clinicianTurns.length === 1 ? "" : "s"}, ${signals.historyDomainsCovered.length}/${HISTORY_DOMAIN_PATTERNS.length} history domains covered) before gathering sufficient HPI and PMH context.`;
  }

  const prematureClosure: PrematureClosure = {
    wasPremature: prematureSeverity !== "none",
    severity: prematureSeverity,
    explanation: prematureExplanation,
  };

  // 2. Diagnosis & findings keywords grading
  const hasWrapUp = Boolean(
    doctorWrapUp &&
      (doctorWrapUp.suspectedDiagnosis.trim().length > 0 ||
        doctorWrapUp.findingsKeywords.length > 0 ||
        doctorWrapUp.dispositionAction.trim().length > 0 ||
        doctorWrapUp.dispositionNotes.trim().length > 0)
  );

  if (!hasWrapUp || !doctorWrapUp) {
    const baseDiag = signals.isMinimalOrOffTopic
      ? 15
      : clampScore(45 + elicitedRatio * 30 - missedRedFlagsCount * 10);
    const baseDisp = signals.isMinimalOrOffTopic
      ? 15
      : clampScore((signals.hasNextStepPlan ? 68 : 35) - missedRedFlagsCount * 12);
    return {
      diagnosisScore: baseDiag,
      diagnosisFeedback:
        "No formal working diagnosis or clinical keywords were submitted in the wrap-up modal.",
      dispositionScore: baseDisp,
      dispositionFeedback: signals.hasNextStepPlan
        ? "A management direction was mentioned in dialogue, but no structured disposition was recorded."
        : "No structured patient disposition or follow-up plan was recorded before ending.",
      prematureClosure,
    };
  }

  const suspected = doctorWrapUp.suspectedDiagnosis.trim();
  const keywords = doctorWrapUp.findingsKeywords
    .map((k) => k.trim())
    .filter(Boolean);
  const combinedDiagText = `${suspected} ${keywords.join(" ")}`.trim();

  let diagnosisScore = 40;
  let diagnosisFeedback = "";

  if (!suspected && keywords.length === 0) {
    diagnosisScore = 15;
    diagnosisFeedback =
      "Neither a working diagnosis nor supporting clinical keywords were documented.";
  } else if (ctx.expectedDiagnosis) {
    const expectedOverlap = tokenOverlapRatio(
      combinedDiagText,
      ctx.expectedDiagnosis
    );
    const suspectedOverlap = suspected
      ? tokenOverlapRatio(suspected, ctx.expectedDiagnosis)
      : 0;
    const bestDiffOverlap = ctx.differentialDiagnoses.reduce(
      (best, diff) => Math.max(best, tokenOverlapRatio(combinedDiagText, diff)),
      0
    );

    const factMatchCount = keywords.filter((kw) =>
      ctx.facts.some(
        (fact) =>
          tokenOverlapRatio(kw, `${fact.label} ${fact.keywords.join(" ")}`) >=
          0.25
      )
    ).length;
    const keywordBonus = Math.min(16, factMatchCount * 6);

    if (suspectedOverlap >= 0.45 || expectedOverlap >= 0.5) {
      diagnosisScore = clampScore(82 + keywordBonus);
      diagnosisFeedback = `Working diagnosis aligns closely with the ground-truth condition (${ctx.expectedDiagnosis})${
        factMatchCount > 0
          ? ` and captures ${factMatchCount} key clinical finding${factMatchCount === 1 ? "" : "s"}.`
          : "."
      }`;
    } else if (bestDiffOverlap >= 0.4 || expectedOverlap >= 0.25) {
      diagnosisScore = clampScore(64 + keywordBonus);
      diagnosisFeedback = `Reasonable differential consideration, though the primary target diagnosis is ${ctx.expectedDiagnosis}.`;
    } else {
      diagnosisScore = clampScore(20 + Math.min(18, keywordBonus));
      diagnosisFeedback = `Submitted diagnosis ("${suspected || "unspecified"}") misses the core clinical picture (${ctx.expectedDiagnosis}).`;
    }
  } else {
    const complaintOverlap = tokenOverlapRatio(
      combinedDiagText,
      `${ctx.chiefComplaint} ${ctx.facts.map((f) => f.label).join(" ")}`
    );
    diagnosisScore = clampScore(
      42 + complaintOverlap * 42 + Math.min(16, keywords.length * 4)
    );
    diagnosisFeedback = suspected
      ? `Documented working diagnosis ("${suspected}") with ${keywords.length} clinical keyword${keywords.length === 1 ? "" : "s"}.`
      : `Documented ${keywords.length} clinical keyword${keywords.length === 1 ? "" : "s"} without specifying a working diagnosis.`;
  }

  // 3. Disposition & plan grading
  const action = doctorWrapUp.dispositionAction.trim();
  const notes = doctorWrapUp.dispositionNotes.trim();
  const combinedDispText = `${formatDispositionAction(action)} ${notes}`.trim();
  const nextStepOverlap = ctx.correctNextStep
    ? tokenOverlapRatio(combinedDispText, ctx.correctNextStep)
    : 0;

  let dispositionScore = 50;
  let dispositionFeedback = "";

  if (!action && !notes) {
    dispositionScore = 15;
    dispositionFeedback =
      "No patient disposition or concrete management plan was specified.";
  } else if (isUrgentCase) {
    if (action === "discharge_home") {
      dispositionScore = 12;
      dispositionFeedback = `Unsafe disposition: sending ${ctx.patientName} home risks missing urgent pathology.${
        ctx.correctNextStep
          ? ` Recommended plan: ${ctx.correctNextStep}.`
          : ""
      }`;
    } else if (action === "emergency_inpatient") {
      dispositionScore = clampScore(
        82 + Math.round(nextStepOverlap * 14) + (notes.length >= 12 ? 4 : 0)
      );
      dispositionFeedback = `Appropriate urgent/inpatient escalation${
        notes ? ` with specific plan ("${truncateQuote(notes, 90)}")` : ""
      }.${ctx.correctNextStep ? ` Aligns with: ${ctx.correctNextStep}.` : ""}`;
    } else if (action === "order_diagnostics") {
      dispositionScore = clampScore(
        74 + Math.round(nextStepOverlap * 18) + (notes.length >= 12 ? 4 : 0)
      );
      dispositionFeedback = `Targeted urgent diagnostic workup selected${
        notes ? ` ("${truncateQuote(notes, 90)}")` : ""
      }.${
        ctx.nextStepUrgency === "immediate"
          ? " Ensure immediate ED/inpatient monitoring alongside diagnostics."
          : ""
      }`;
    } else {
      dispositionScore = clampScore(46 + Math.round(nextStepOverlap * 24));
      dispositionFeedback = `Selected "${formatDispositionAction(action)}" may under-triage an urgent presentation.${
        ctx.correctNextStep
          ? ` Expected next step: ${ctx.correctNextStep}.`
          : ""
      }`;
    }
  } else {
    // Non-urgent / outpatient / specialist / chronic case
    const expectsReferral = /\b(refer|specialist|orthoped|gynecol|cardiol|neurol|psychiat|physio|podiat|insole|orthotic|consult)\b/i.test(
      ctx.correctNextStep ?? ""
    );
    const expectsDiagnostics = /\b(lab|cbc|ferritin|blood|ecg|ekg|imaging|x-ray|mri|ct|ultrasound|holter|monitor|panel|test)\b/i.test(
      ctx.correctNextStep ?? ""
    );
    const expectsMedication = /\b(prescrib|medicat|antibiotic|iron|supplement|nsaid|statin|ssri|inhaler|therapy|start)\b/i.test(
      ctx.correctNextStep ?? ""
    );

    if (action === "discharge_home") {
      if (expectsReferral || expectsDiagnostics || expectsMedication) {
        dispositionScore = clampScore(32 + Math.round(nextStepOverlap * 20));
        dispositionFeedback = `Discharging with reassurance alone misses needed workup or follow-up.${
          ctx.correctNextStep
            ? ` Recommended next step: ${ctx.correctNextStep}.`
            : ""
        }`;
      } else {
        dispositionScore = clampScore(74 + (notes.length >= 10 ? 12 : 0));
        dispositionFeedback =
          "Reasonable outpatient reassurance and self-care plan with return precautions.";
      }
    } else if (action === "emergency_inpatient") {
      dispositionScore = clampScore(52 + Math.round(nextStepOverlap * 18));
      dispositionFeedback =
        "Urgent/inpatient escalation appears higher acuity than required for a routine outpatient case.";
    } else {
      const actionAligned =
        (action === "refer_specialist" && expectsReferral) ||
        (action === "order_diagnostics" && expectsDiagnostics) ||
        (action === "prescribe_medication" && expectsMedication) ||
        (!expectsReferral && !expectsDiagnostics && !expectsMedication);
      dispositionScore = clampScore(
        (actionAligned ? 78 : 66) +
          Math.round(nextStepOverlap * 16) +
          (notes.length >= 15 ? 6 : notes.length > 0 ? 3 : 0)
      );
      dispositionFeedback = `Appropriate outpatient disposition (${formatDispositionAction(action)})${
        notes ? ` with specific intervention details ("${truncateQuote(notes, 90)}")` : ""
      }.${ctx.correctNextStep ? ` Target plan: ${ctx.correctNextStep}.` : ""}`;
    }
  }

  return {
    diagnosisScore,
    diagnosisFeedback,
    dispositionScore,
    dispositionFeedback,
    prematureClosure,
  };
}
export function evaluateWithHeuristicFallback(
  input: SessionEvaluationInput,
  now: () => Date = () => new Date()
): SessionEvaluationResult {
  const ctx = normalizeCaseContext(input);
  const signals = analyzeTranscriptSignals(input.transcript);
  const { coverage, elicitedFacts, missedFacts } = computeFactCoverage(
    ctx,
    signals,
    input.transcript,
    input.revealedFactIds
  );

  const missedRedFlags = missedFacts.filter((f) => f.isRedFlag);
  const elicitedRedFlags = elicitedFacts.filter((f) => f.isRedFlag);
  const emotionalIntelligence = evaluateEmotionalIntelligence(ctx, signals);
  const wrapUpEvaluation = evaluateWrapUp(
    ctx,
    signals,
    coverage,
    input.doctorWrapUp
  );
  const hasStructuredWrapUp = Boolean(
    input.doctorWrapUp &&
      (input.doctorWrapUp.suspectedDiagnosis.trim().length > 0 ||
        input.doctorWrapUp.findingsKeywords.length > 0 ||
        input.doctorWrapUp.dispositionAction.trim().length > 0 ||
        input.doctorWrapUp.dispositionNotes.trim().length > 0)
  );

  if (signals.isMinimalOrOffTopic) {
    const hasGreeting = signals.clinicianTurns.some((t) =>
      /\b(hello|hi|good (morning|afternoon|evening)|welcome)\b/i.test(t.text)
    );
    const historyTaking = clampScore(signals.clinicallyRelevantTurns * 12);
    const redFlagScreening =
      coverage.redFlagsTotal > 0
        ? clampScore((coverage.redFlagsElicited / coverage.redFlagsTotal) * 25)
        : signals.hasRedFlagScreeningLanguage
          ? 20
          : 5;
    const clinicalReasoning = clampScore(
      signals.clinicallyRelevantTurns * 10 + (signals.hasNextStepPlan ? 10 : 0)
    );
    const communication = clampScore(
      (hasGreeting ? 18 : 8) + Math.min(10, signals.empathyHits * 5)
    );
    const baseOverall =
      historyTaking * 0.25 +
      redFlagScreening * 0.25 +
      clinicalReasoning * 0.15 +
      communication * 0.15 +
      emotionalIntelligence.score * 0.2;
    const overallScore = clampScore(
      hasStructuredWrapUp
        ? baseOverall * 0.8 +
            ((wrapUpEvaluation.diagnosisScore +
              wrapUpEvaluation.dispositionScore) /
              2) *
              0.2
        : baseOverall
    );

    const skillsToWorkOn: SkillToWorkOn[] = [
      {
        skill: "Structured Clinical History Taking",
        recommendation:
          "Begin with an open-ended clinical prompt exploring the chief complaint (onset, duration, severity, and associated symptoms).",
        priority: "high",
        domain: "historyTaking",
      },
      {
        skill: "Red-Flag Symptom Screening",
        recommendation:
          missedRedFlags.length > 0
            ? `Explicitly screen for high-risk warning signs: ${missedRedFlags
                .slice(0, 3)
                .map((f) => f.label)
                .join("; ")}.`
            : "Always screen for urgent red-flag features relevant to the presenting complaint before closing.",
        priority: "high",
        domain: "redFlagScreening",
      },
      {
        skill: "Premature Consultation Closure",
        recommendation: wrapUpEvaluation.prematureClosure.explanation,
        priority:
          wrapUpEvaluation.prematureClosure.severity === "critical"
            ? "high"
            : "medium",
        domain: "clinicalWrapUp",
      },
      {
        skill: "Clinical Assessment & Next Steps",
        recommendation:
          "Stay focused on clinical information gathering and conclude with a clear diagnostic or management plan.",
        priority: "medium",
        domain: "clinicalReasoning",
      },
    ];

    return {
      overallScore: Math.min(30, overallScore),
      domainScores: {
        historyTaking,
        redFlagScreening,
        clinicalReasoning,
        communication,
      },
      summary: `Minimal or off-topic clinical interview for ${ctx.patientName} (${ctx.chiefComplaint}). Essential history taking, red-flag screening, and clinical assessment were not performed.`,
      skillsDemonstrated: [],
      skillsToWorkOn,
      factCoverage: coverage,
      wrapUpEvaluation,
      emotionalIntelligence,
      evaluatorModel: "heuristic-fallback",
      evaluatedAt: now().toISOString(),
    };
  }

  // Substantive consultation scoring
  const totalFacts = ctx.facts.length;
  const factRatio = totalFacts > 0 ? elicitedFacts.length / totalFacts : null;
  const domainBreadthRatio =
    signals.historyDomainsCovered.length / HISTORY_DOMAIN_PATTERNS.length;
  const turnDepthRatio = Math.min(1, signals.clinicallyRelevantTurns / 5);

  const historyTaking = clampScore(
    factRatio !== null
      ? factRatio * 55 + domainBreadthRatio * 30 + turnDepthRatio * 15
      : domainBreadthRatio * 60 +
          turnDepthRatio * 25 +
          Math.min(15, signals.questionTurns * 4)
  );

  let redFlagScreening: number;
  if (coverage.redFlagsTotal > 0) {
    const rfRatio = coverage.redFlagsElicited / coverage.redFlagsTotal;
    const screeningBonus = signals.hasRedFlagScreeningLanguage ? 15 : 0;
    redFlagScreening = clampScore(rfRatio * 85 + screeningBonus);
    if (coverage.redFlagsElicited === 0) {
      redFlagScreening = Math.min(30, redFlagScreening);
    } else if (missedRedFlags.length > 0) {
      redFlagScreening = Math.min(72, redFlagScreening);
    }
  } else {
    redFlagScreening = clampScore(
      (signals.hasRedFlagScreeningLanguage ? 65 : 35) +
        domainBreadthRatio * 25 +
        (signals.hasNextStepPlan ? 10 : 0)
    );
  }

  const nextStepMentionMatchesCase =
    ctx.correctNextStep &&
    extractTokens(ctx.correctNextStep).some((tok) =>
      signals.clinicianText.toLowerCase().includes(tok)
    );

  const reasoningBase =
    (signals.hasNextStepPlan ? 40 : 12) +
    (nextStepMentionMatchesCase ? 18 : 0) +
    domainBreadthRatio * 25 +
    turnDepthRatio * 17;
  const missedRedFlagPenalty =
    coverage.redFlagsTotal > 0 && missedRedFlags.length > 0
      ? Math.round((missedRedFlags.length / coverage.redFlagsTotal) * 28)
      : 0;
  const clinicalReasoning = clampScore(reasoningBase - missedRedFlagPenalty);

  const communication = clampScore(
    32 +
      Math.min(28, signals.empathyHits * 14) +
      Math.min(16, signals.openQuestionTurns * 8) +
      Math.min(14, signals.questionTurns * 3) +
      (signals.hasNextStepPlan ? 10 : 0)
  );

  const domainWeighted =
    historyTaking * 0.3 +
    redFlagScreening * 0.3 +
    clinicalReasoning * 0.2 +
    communication * 0.2;

  const wrapUpComposite =
    (wrapUpEvaluation.diagnosisScore + wrapUpEvaluation.dispositionScore) / 2;
  const prematurePenalty =
    wrapUpEvaluation.prematureClosure.severity === "critical"
      ? hasStructuredWrapUp
        ? 16
        : 10
      : wrapUpEvaluation.prematureClosure.severity === "mild"
        ? hasStructuredWrapUp
          ? 7
          : 4
        : 0;

  let overallScore = clampScore(
    (hasStructuredWrapUp
      ? domainWeighted * 0.55 +
        wrapUpComposite * 0.27 +
        emotionalIntelligence.score * 0.18
      : domainWeighted * 0.82 + emotionalIntelligence.score * 0.18) -
      prematurePenalty
  );

  // Guardrail: unsafe discharge on an urgent/red-flag case cannot achieve a passing score
  if (
    hasStructuredWrapUp &&
    input.doctorWrapUp?.dispositionAction === "discharge_home" &&
    wrapUpEvaluation.dispositionScore <= 20
  ) {
    overallScore = Math.min(45, overallScore);
  }

  // Build evidence-grounded skillsDemonstrated
  const skillsDemonstrated: SkillDemonstrated[] = [];

  if (elicitedRedFlags.length > 0) {
    const rfTurn =
      signals.clinicianTurns.find((t) => RED_FLAG_SCREEN_RE.test(t.text)) ??
      signals.clinicianTurns[0];
    skillsDemonstrated.push({
      skill: "Targeted Red-Flag Screening",
      evidence: `Elicited ${elicitedRedFlags.length}/${coverage.redFlagsTotal} red-flag findings (${elicitedRedFlags
        .slice(0, 2)
        .map((f) => f.label)
        .join(", ")})${rfTurn ? ` — "${truncateQuote(rfTurn.text)}"` : ""}.`,
      domain: "redFlagScreening",
    });
  } else if (
    coverage.redFlagsTotal === 0 &&
    signals.hasRedFlagScreeningLanguage
  ) {
    const rfTurn = signals.clinicianTurns.find((t) =>
      RED_FLAG_SCREEN_RE.test(t.text)
    );
    if (rfTurn) {
      skillsDemonstrated.push({
        skill: "Red-Flag Symptom Screening",
        evidence: `Screened for high-risk features: "${truncateQuote(rfTurn.text)}".`,
        domain: "redFlagScreening",
      });
    }
  }

  if (signals.empathyHits > 0) {
    const empTurn = signals.clinicianTurns.find((t) =>
      EMPATHY_PATTERNS.some((p) => p.test(t.text))
    );
    skillsDemonstrated.push({
      skill: "Empathetic Patient Communication",
      evidence: empTurn
        ? `Validated patient concerns: "${truncateQuote(empTurn.text)}".`
        : "Demonstrated supportive, patient-centered language.",
      domain: "communication",
    });
  }

  if (
    signals.historyDomainsCovered.length >= 3 ||
    (factRatio !== null && factRatio >= 0.6)
  ) {
    const histTurn =
      signals.clinicianTurns.find((t) => OPEN_QUESTION_RE.test(t.text)) ??
      signals.clinicianTurns.find((t) => CLINICAL_KEYWORDS_RE.test(t.text));
    skillsDemonstrated.push({
      skill: "Structured History Taking",
      evidence: `Explored ${signals.historyDomainsCovered.length}/${HISTORY_DOMAIN_PATTERNS.length} core history domains${
        histTurn ? ` — "${truncateQuote(histTurn.text)}"` : ""
      }.`,
      domain: "historyTaking",
    });
  }

  if (signals.hasNextStepPlan) {
    const planTurn = [...signals.clinicianTurns]
      .reverse()
      .find((t) => MANAGEMENT_NEXT_STEP_RE.test(t.text));
    skillsDemonstrated.push({
      skill: "Clear Diagnostic & Management Next Steps",
      evidence: planTurn
        ? `Communicated clinical next steps: "${truncateQuote(planTurn.text)}".`
        : "Outlined appropriate diagnostic workup and follow-up.",
      domain: "clinicalReasoning",
    });
  }

  if (
    hasStructuredWrapUp &&
    wrapUpEvaluation.diagnosisScore >= 75 &&
    wrapUpEvaluation.dispositionScore >= 75
  ) {
    skillsDemonstrated.push({
      skill: "Accurate Clinical Wrap-Up & Disposition",
      evidence: `Submitted targeted diagnosis ("${input.doctorWrapUp?.suspectedDiagnosis || "documented"}") and appropriate disposition (${formatDispositionAction(input.doctorWrapUp?.dispositionAction)}).`,
      domain: "clinicalWrapUp",
    });
  }

  if (
    emotionalIntelligence.score >= 78 &&
    emotionalIntelligence.highlights.length > 0
  ) {
    skillsDemonstrated.push({
      skill: "High Emotional Intelligence & Bedside Manner",
      evidence: emotionalIntelligence.highlights[0],
      domain: "emotionalIntelligence",
    });
  }

  // Build actionable skillsToWorkOn
  const skillsToWorkOn: SkillToWorkOn[] = [];

  for (const rf of missedRedFlags.slice(0, 3)) {
    skillsToWorkOn.push({
      skill: `Missed Red Flag: ${rf.label}`,
      recommendation: rf.rationale
        ? `Screen explicitly for this warning sign — ${rf.rationale}`
        : `Ask targeted questions to rule in or rule out "${rf.label}" before closing the consultation.`,
      priority: "high",
      domain: "redFlagScreening",
    });
  }

  const missedNonRedFlagCritical = missedFacts.filter(
    (f) => !f.isRedFlag && f.isCritical
  );
  if (missedNonRedFlagCritical.length > 0) {
    skillsToWorkOn.push({
      skill: "Complete Essential History Gathering",
      recommendation: `Explore missed essential findings: ${missedNonRedFlagCritical
        .slice(0, 3)
        .map((f) => f.label)
        .join("; ")}.`,
      priority: missedNonRedFlagCritical.length >= 2 ? "high" : "medium",
      domain: "historyTaking",
    });
  } else if (historyTaking < 75) {
    const missingDomains = HISTORY_DOMAIN_PATTERNS.filter(
      (d) => !signals.historyDomainsCovered.includes(d.name)
    ).map((d) => d.name.replace(/_/g, " "));
    skillsToWorkOn.push({
      skill: "Broaden Anamnesis Coverage",
      recommendation:
        missingDomains.length > 0
          ? `Cover remaining history areas including ${missingDomains.slice(0, 3).join(", ")}.`
          : "Ask follow-up questions on onset, severity, medications, and relevant medical history.",
      priority: "medium",
      domain: "historyTaking",
    });
  }

  if (!signals.hasNextStepPlan) {
    skillsToWorkOn.push({
      skill: "Closing Summary & Management Plan",
      recommendation: ctx.correctNextStep
        ? `Close by clearly explaining next steps (e.g., ${ctx.correctNextStep}) and safety-netting.`
        : "Summarize key findings and outline clear diagnostic tests, treatment, or safety-netting before ending.",
      priority: missedRedFlags.length > 0 ? "high" : "medium",
      domain: "clinicalReasoning",
    });
  }

  if (wrapUpEvaluation.prematureClosure.wasPremature) {
    skillsToWorkOn.push({
      skill: "Avoid Premature Consultation Closure",
      recommendation: wrapUpEvaluation.prematureClosure.explanation,
      priority:
        wrapUpEvaluation.prematureClosure.severity === "critical"
          ? "high"
          : "medium",
      domain: "clinicalWrapUp",
    });
  }

  if (hasStructuredWrapUp && wrapUpEvaluation.dispositionScore < 50) {
    skillsToWorkOn.push({
      skill: "Patient Disposition & Safety Planning",
      recommendation: wrapUpEvaluation.dispositionFeedback,
      priority: wrapUpEvaluation.dispositionScore <= 25 ? "high" : "medium",
      domain: "clinicalWrapUp",
    });
  }

  if (hasStructuredWrapUp && wrapUpEvaluation.diagnosisScore < 55) {
    skillsToWorkOn.push({
      skill: "Diagnostic Synthesis",
      recommendation: wrapUpEvaluation.diagnosisFeedback,
      priority: "medium",
      domain: "clinicalWrapUp",
    });
  }

  if (signals.empathyHits === 0) {
    skillsToWorkOn.push({
      skill: "Empathetic Acknowledgment & Rapport",
      recommendation:
        emotionalIntelligence.growthAreas[0] ??
        "Acknowledge the patient's discomfort or worry explicitly before moving into rapid closed-ended questions.",
      priority: "low",
      domain: "emotionalIntelligence",
    });
  } else if (emotionalIntelligence.patientCenteredLanguage < 65) {
    skillsToWorkOn.push({
      skill: "Patient-Centered Plain Language",
      recommendation:
        emotionalIntelligence.growthAreas.find((g) => /jargon/i.test(g)) ??
        "Translate clinical terminology into accessible everyday language for the patient.",
      priority: "low",
      domain: "emotionalIntelligence",
    });
  }

  // Ensure at least one constructive refinement item even on strong sessions
  if (skillsToWorkOn.length === 0) {
    skillsToWorkOn.push({
      skill: "Diagnostic Synthesis & Safety-Netting",
      recommendation:
        "Continue reinforcing explicit return precautions and confirming patient understanding of the diagnostic plan.",
      priority: "low",
      domain: "clinicalReasoning",
    });
  }

  const summaryParts: string[] = [];
  if (overallScore >= 80) {
    summaryParts.push(
      `Strong clinical consultation with ${ctx.patientName} demonstrating structured history taking and clear clinical reasoning.`
    );
  } else if (overallScore >= 55) {
    summaryParts.push(
      `Developing consultation with ${ctx.patientName} covering core aspects of the presentation, with room to deepen screening and synthesis.`
    );
  } else {
    summaryParts.push(
      `Incomplete consultation with ${ctx.patientName} (${ctx.chiefComplaint}) with notable gaps in clinical history and risk assessment.`
    );
  }

  if (coverage.redFlagsTotal > 0) {
    summaryParts.push(
      `Identified ${coverage.redFlagsElicited}/${coverage.redFlagsTotal} red-flag findings.`
    );
  }
  if (missedRedFlags.length > 0) {
    summaryParts.push(
      `Key missed red flag${missedRedFlags.length > 1 ? "s" : ""}: ${missedRedFlags
        .slice(0, 2)
        .map((f) => f.label)
        .join(", ")}.`
    );
  }

  return {
    overallScore,
    domainScores: {
      historyTaking,
      redFlagScreening,
      clinicalReasoning,
      communication,
    },
    summary: summaryParts.join(" "),
    skillsDemonstrated,
    skillsToWorkOn,
    factCoverage: coverage,
    wrapUpEvaluation,
    emotionalIntelligence,
    evaluatorModel: "heuristic-fallback",
    evaluatedAt: now().toISOString(),
  };
}

function buildEvaluationRequest(
  input: SessionEvaluationInput,
  ctx: NormalizedCaseContext
): LlmRequest {
  const system = [
    "You are an expert medical education OSCE evaluator scoring a simulated patient-clinician consultation.",
    "Evaluate the clinician's transcript AND structured clinical wrap-up strictly against the ground-truth case facts, red flags, differential diagnoses, disposition appropriateness, and emotional intelligence (EQ) standards.",
    "Rules:",
    "1. NEVER hallucinate praise. If the transcript is minimal, off-topic, or lacks clinical questioning, assign low scores (< 35) and return an empty skillsDemonstrated array.",
    "2. Every item in skillsDemonstrated MUST cite concrete evidence from the clinician's actual turns or wrap-up.",
    "3. Every missed red flag MUST be listed in factCoverage.missed (with isRedFlag: true) AND highlighted as a high-priority item in skillsToWorkOn.",
    "4. Domain scores (historyTaking, redFlagScreening, clinicalReasoning, communication), wrapUpEvaluation scores, emotionalIntelligence scores, and overallScore must be integers 0-100.",
    "5. Evaluate wrapUpEvaluation: semantically grade diagnosisScore against ground-truth diagnosis/differentials/red flags, grade dispositionScore for clinical appropriateness (penalize unsafe discharge severely; reward appropriate specialist referrals or niche free-text plans), and explicitly detect prematureClosure ('none' | 'mild' | 'critical') if the clinician ended before ruling out critical red flags or gathering essential HPI/PMH.",
    "6. Evaluate emotionalIntelligence: score empathyAndValidation, activeListeningAndPacing, patientCenteredLanguage (penalize unexplained jargon), and overall EQ score based on how well the clinician responded to the patient's personality, anxiety/downplaying, and emotional cues. Provide concrete highlights and growthAreas.",
    "7. Factor wrapUpEvaluation and emotionalIntelligence meaningfully into overallScore, skillsDemonstrated, and skillsToWorkOn.",
    "8. Include a confidence field from 0 to 1 reflecting how clearly the transcript could be evaluated.",
    "9. Return strictly valid JSON matching the requested schema.",
  ].join("\n");

  const transcriptLines = input.transcript
    .filter((t) => t.text.trim().length > 0)
    .map(
      (t, i) =>
        `${i + 1}. ${isClinicianSpeaker(t.speaker) ? "CLINICIAN" : "PATIENT"}: ${t.text.trim()}`
    )
    .join("\n");

  const factLines =
    ctx.facts.length > 0
      ? ctx.facts
          .map(
            (f) =>
              `- [${f.id}] (${f.isRedFlag ? "RED FLAG" : f.isCritical ? "ESSENTIAL" : f.category}) ${f.label}${
                f.rationale ? ` — Rationale: ${f.rationale}` : ""
              }`
          )
          .join("\n")
      : "No structured fact sheet attached; evaluate against standard clinical anamnesis for the chief complaint.";

  const wrapUpLines = input.doctorWrapUp
    ? [
        `Suspected Diagnosis: ${input.doctorWrapUp.suspectedDiagnosis || "(none)"}`,
        `Findings Keywords: ${
          input.doctorWrapUp.findingsKeywords.length > 0
            ? input.doctorWrapUp.findingsKeywords.join(", ")
            : "(none)"
        }`,
        `Disposition Action: ${formatDispositionAction(input.doctorWrapUp.dispositionAction)} (${input.doctorWrapUp.dispositionAction || "unspecified"})`,
        `Disposition Notes / Plan: ${input.doctorWrapUp.dispositionNotes || "(none)"}`,
      ].join("\n")
    : "No structured clinical wrap-up was submitted before ending.";

  const user = [
    `## Case Context`,
    `Patient: ${ctx.patientName}`,
    `Role / Specialty: ${ctx.roleName}`,
    `Chief Complaint: ${ctx.chiefComplaint}`,
    `Difficulty: ${ctx.difficulty}/10`,
    ...(ctx.personalitySummary
      ? [`Patient Personality / Affect: ${ctx.personalitySummary}`]
      : []),
    ...(ctx.expectedDiagnosis
      ? [`Expected Diagnosis: ${ctx.expectedDiagnosis}`]
      : []),
    ...(ctx.differentialDiagnoses.length > 0
      ? [`Differential Diagnoses: ${ctx.differentialDiagnoses.join(", ")}`]
      : []),
    ...(ctx.correctNextStep
      ? [
          `Expected Next Step${ctx.nextStepUrgency ? ` (${ctx.nextStepUrgency})` : ""}: ${ctx.correctNextStep}`,
        ]
      : []),
    ...(input.revealedFactIds && input.revealedFactIds.length > 0
      ? [`Tracked Revealed Fact IDs: ${input.revealedFactIds.join(", ")}`]
      : []),
    "",
    `## Clinician Wrap-Up Submission`,
    wrapUpLines,
    "",
    `## Ground-Truth Clinical Facts`,
    factLines,
    "",
    `## Consultation Transcript`,
    transcriptLines || "(Empty transcript)",
  ].join("\n");

  return {
    schemaName: "session_evaluation_v2",
    system,
    user,
    jsonSchema: EVALUATION_JSON_SCHEMA,
  };
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced ? fenced[1].trim() : trimmed;
}

function parseAndValidateLlmOutput(
  rawText: string,
  signals: TranscriptSignals,
  ctx: NormalizedCaseContext,
  input: SessionEvaluationInput,
  modelId: Exclude<EvaluatorModel, "heuristic-fallback">,
  evaluatedAt: string
): SessionEvaluationResult | null {
  if (!rawText || !rawText.trim()) return null;

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(stripJsonFences(rawText));
  } catch {
    return null;
  }

  const parsed = LlmEvaluationPayloadSchema.safeParse(parsedJson);
  if (!parsed.success) return null;

  const data = parsed.data;

  // Reject explicit low-confidence LLM outputs so the cascade falls back
  if (typeof data.confidence === "number" && data.confidence < 0.4) {
    return null;
  }

  // Guard against hallucinated praise on minimal/off-topic transcripts
  if (
    signals.isMinimalOrOffTopic &&
    (data.overallScore > 55 || data.skillsDemonstrated.length > 1)
  ) {
    return null;
  }

  // Guard against grossly inconsistent overall vs domain/EQ/wrap-up average
  const scoreComponents = [
    data.domainScores.historyTaking,
    data.domainScores.redFlagScreening,
    data.domainScores.clinicalReasoning,
    data.domainScores.communication,
    ...(data.emotionalIntelligence ? [data.emotionalIntelligence.score] : []),
    ...(data.wrapUpEvaluation
      ? [
          data.wrapUpEvaluation.diagnosisScore,
          data.wrapUpEvaluation.dispositionScore,
        ]
      : []),
  ];
  const componentAvg =
    scoreComponents.reduce((sum, n) => sum + n, 0) / scoreComponents.length;
  if (Math.abs(data.overallScore - componentAvg) > 38) {
    return null;
  }

  const normalizedCoverage: FactCoverage = {
    elicited: data.factCoverage.elicited,
    missed: data.factCoverage.missed,
    redFlagsElicited: Math.max(0, data.factCoverage.redFlagsElicited),
    redFlagsTotal: Math.max(
      data.factCoverage.redFlagsElicited,
      data.factCoverage.redFlagsTotal
    ),
  };

  const fallbackWrapUp = evaluateWrapUp(
    ctx,
    signals,
    normalizedCoverage,
    input.doctorWrapUp
  );
  const fallbackEq = evaluateEmotionalIntelligence(ctx, signals);

  const normalizedWrapUp: WrapUpEvaluation = data.wrapUpEvaluation
    ? {
        diagnosisScore: clampScore(data.wrapUpEvaluation.diagnosisScore),
        diagnosisFeedback: data.wrapUpEvaluation.diagnosisFeedback.trim(),
        dispositionScore: clampScore(data.wrapUpEvaluation.dispositionScore),
        dispositionFeedback: data.wrapUpEvaluation.dispositionFeedback.trim(),
        prematureClosure: {
          wasPremature: data.wrapUpEvaluation.prematureClosure.wasPremature,
          severity: data.wrapUpEvaluation.prematureClosure.severity,
          explanation: data.wrapUpEvaluation.prematureClosure.explanation.trim(),
        },
      }
    : fallbackWrapUp;

  const normalizedEq: EmotionalIntelligence = data.emotionalIntelligence
    ? {
        score: clampScore(data.emotionalIntelligence.score),
        empathyAndValidation: clampScore(
          data.emotionalIntelligence.empathyAndValidation
        ),
        activeListeningAndPacing: clampScore(
          data.emotionalIntelligence.activeListeningAndPacing
        ),
        patientCenteredLanguage: clampScore(
          data.emotionalIntelligence.patientCenteredLanguage
        ),
        highlights: data.emotionalIntelligence.highlights.map((h) => h.trim()),
        growthAreas: data.emotionalIntelligence.growthAreas.map((g) =>
          g.trim()
        ),
      }
    : fallbackEq;

  const normalized: SessionEvaluationResult = {
    overallScore: clampScore(data.overallScore),
    domainScores: {
      historyTaking: clampScore(data.domainScores.historyTaking),
      redFlagScreening: clampScore(data.domainScores.redFlagScreening),
      clinicalReasoning: clampScore(data.domainScores.clinicalReasoning),
      communication: clampScore(data.domainScores.communication),
    },
    summary: data.summary.trim(),
    skillsDemonstrated: data.skillsDemonstrated.map((s) => ({
      skill: s.skill.trim(),
      evidence: s.evidence.trim(),
      ...(s.domain ? { domain: s.domain.trim() } : {}),
    })),
    skillsToWorkOn: data.skillsToWorkOn.map((s) => ({
      skill: s.skill.trim(),
      recommendation: s.recommendation.trim(),
      ...(s.priority ? { priority: s.priority } : {}),
      ...(s.domain ? { domain: s.domain.trim() } : {}),
    })),
    factCoverage: normalizedCoverage,
    wrapUpEvaluation: normalizedWrapUp,
    emotionalIntelligence: normalizedEq,
    evaluatorModel: modelId,
    evaluatedAt,
  };

  const finalCheck = SessionEvaluationResultSchema.safeParse(normalized);
  return finalCheck.success ? finalCheck.data : null;
}

async function defaultCallModel(
  spec: ModelInvocationSpec,
  env: Record<string, string | undefined>,
  fetchImpl?: typeof fetch
): Promise<string> {
  if (spec.provider === "gemini") {
    const apiKey = env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is not configured");
    }
    const client = createGeminiClient(
      {
        apiKey,
        model: spec.model,
        timeoutMs: spec.timeoutMs,
        thinkingLevel: spec.thinking === "none" ? "minimal" : spec.thinking,
      },
      { temperature: 0.2, maxOutputTokens: 4_096, fetchImpl }
    );
    const response = await client.complete(spec.request);
    return response.content;
  }

  const apiKey = env.DEEPSEEK_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("DEEPSEEK_API_KEY is not configured");
  }
  const client = createDeepSeekClient(
    {
      apiKey,
      model: spec.model,
      timeoutMs: spec.timeoutMs,
      thinking: "none",
    },
    { temperature: 0.2, maxOutputTokens: 4_096, fetchImpl }
  );
  const response = await client.complete(spec.request);
  return response.content;
}

async function runWithTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`Model evaluation timed out after ${timeoutMs}ms`)),
          timeoutMs
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Evaluates a completed consultation session using the exact 4-tier cascade:
 * 1. gemini-3.5-flash-lite
 * 2. gemini-3.8-flash
 * 3. deepseek-flash (thinking: "none")
 * 4. heuristic-fallback (deterministic semantic rubric)
 */
export async function evaluateConsultationSession(
  input: SessionEvaluationInput,
  options: EvaluateSessionOptions = {}
): Promise<SessionEvaluationResult> {
  const ctx = normalizeCaseContext(input);
  const signals = analyzeTranscriptSignals(input.transcript);
  const request = buildEvaluationRequest(input, ctx);
  const timeoutMs = options.timeoutMs ?? DEFAULT_EVAL_TIMEOUT_MS;
  const env = options.env ?? (typeof process !== "undefined" ? process.env : {});
  const now = options.now ?? (() => new Date());

  for (const tier of EVALUATION_MODEL_TIERS) {
    const spec: ModelInvocationSpec = {
      id: tier.id,
      provider: tier.provider,
      model: tier.model,
      thinking: tier.thinking,
      request,
      timeoutMs,
    };

    try {
      const rawOutput = options.callModel
        ? await runWithTimeout(options.callModel(spec), timeoutMs)
        : await defaultCallModel(spec, env, options.fetchImpl);

      const validated = parseAndValidateLlmOutput(
        rawOutput,
        signals,
        ctx,
        input,
        tier.id,
        now().toISOString()
      );
      if (validated) {
        return validated;
      }
    } catch {
      // Fall through cleanly to the next tier in the cascade
    }
  }

  return evaluateWithHeuristicFallback(input, now);
}
