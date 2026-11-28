import { z } from "zod";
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
] as const;

export type EvaluationDomain = (typeof EVALUATION_SKILL_DOMAINS)[number];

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
  /** Optional fallback metadata for preset/custom consultations without a full case. */
  roleName?: string;
  patientName?: string;
  chiefComplaint?: string;
  difficulty?: number;
  elapsedSeconds?: number;
  facts?: FactItem[];
  revealedFactIds?: string[];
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
}

interface NormalizedCaseContext {
  patientName: string;
  roleName: string;
  chiefComplaint: string;
  difficulty: number;
  expectedDiagnosis?: string;
  differentialDiagnoses: string[];
  correctNextStep?: string;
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
        };
      });

    return {
      patientName: doc.profile.name,
      roleName: doc.metadata.specialty ?? doc.metadata.department,
      chiefComplaint: doc.studentBrief.referralReason,
      difficulty: doc.difficulty,
      expectedDiagnosis: doc.medical.clinicalAssessment.expectedDiagnosis,
      differentialDiagnoses: [
        ...doc.medical.clinicalAssessment.differentialDiagnoses,
      ],
      correctNextStep: doc.medical.clinicalAssessment.correctNextStep.description,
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
    chiefComplaint:
      input.chiefComplaint ??
      input.loadedCase?.chart.chiefComplaint ??
      input.loadedCase?.payload.patientMeta?.chiefComplaint ??
      "Clinical consultation",
    difficulty: input.difficulty ?? input.loadedCase?.difficulty ?? 5,
    differentialDiagnoses: [],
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

function factMatchesText(fact: NormalizedFact, searchText: string): boolean {
  if (!searchText) return false;
  const lower = searchText.toLowerCase();
  let hits = 0;
  const threshold = fact.keywords.length <= 2 ? 1 : 2;

  for (const kw of fact.keywords) {
    if (kw.length < 3) continue;
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`\\b${escaped}`, "i").test(lower)) {
      hits += 1;
      if (hits >= threshold) return true;
    }
  }
  return false;
}

function computeFactCoverage(
  ctx: NormalizedCaseContext,
  signals: TranscriptSignals,
  revealedFactIds?: string[]
): {
  coverage: FactCoverage;
  elicitedFacts: NormalizedFact[];
  missedFacts: NormalizedFact[];
} {
  const revealedSet = new Set(revealedFactIds ?? []);

  // Only credit post-opening patient turns when the clinician actually engaged clinically
  const postOpeningPatientText = signals.isMinimalOrOffTopic
    ? ""
    : signals.patientTurns
        .slice(1)
        .map((t) => t.text)
        .join(" ");
  const searchableClinicalText = signals.isMinimalOrOffTopic
    ? ""
    : `${signals.clinicianText} ${postOpeningPatientText}`;

  const elicitedFacts: NormalizedFact[] = [];
  const missedFacts: NormalizedFact[] = [];

  for (const fact of ctx.facts) {
    const explicitlyRevealed = revealedSet.has(fact.id);
    const matchedInDialogue =
      !signals.isMinimalOrOffTopic &&
      factMatchesText(fact, searchableClinicalText);

    if (explicitlyRevealed || matchedInDialogue) {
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

/**
 * Tier 4 deterministic semantic rubric fallback.
 * Produces discriminating, evidence-grounded scores with zero hallucinated praise.
 */
export function evaluateWithHeuristicFallback(
  input: SessionEvaluationInput,
  now: () => Date = () => new Date()
): SessionEvaluationResult {
  const ctx = normalizeCaseContext(input);
  const signals = analyzeTranscriptSignals(input.transcript);
  const { coverage, elicitedFacts, missedFacts } = computeFactCoverage(
    ctx,
    signals,
    input.revealedFactIds
  );

  const missedRedFlags = missedFacts.filter((f) => f.isRedFlag);
  const elicitedRedFlags = elicitedFacts.filter((f) => f.isRedFlag);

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
    const overallScore = clampScore(
      historyTaking * 0.3 +
        redFlagScreening * 0.3 +
        clinicalReasoning * 0.2 +
        communication * 0.2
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

  const overallScore = clampScore(
    historyTaking * 0.3 +
      redFlagScreening * 0.3 +
      clinicalReasoning * 0.2 +
      communication * 0.2
  );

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

  if (signals.empathyHits === 0) {
    skillsToWorkOn.push({
      skill: "Empathetic Acknowledgment & Rapport",
      recommendation:
        "Acknowledge the patient's discomfort or worry explicitly before moving into rapid closed-ended questions.",
      priority: "low",
      domain: "communication",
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
    "Evaluate the clinician's transcript strictly against the ground-truth case facts, red flags, differential diagnoses, and communication standards.",
    "Rules:",
    "1. NEVER hallucinate praise. If the transcript is minimal, off-topic, or lacks clinical questioning, assign low scores (< 35) and return an empty skillsDemonstrated array.",
    "2. Every item in skillsDemonstrated MUST cite concrete evidence from the clinician's actual turns in the transcript.",
    "3. Every missed red flag MUST be listed in factCoverage.missed (with isRedFlag: true) AND highlighted as a high-priority item in skillsToWorkOn.",
    "4. Domain scores (historyTaking, redFlagScreening, clinicalReasoning, communication) and overallScore must be integers 0-100.",
    "5. Include a confidence field from 0 to 1 reflecting how clearly the transcript could be evaluated.",
    "6. Return strictly valid JSON matching the requested schema.",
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

  const user = [
    `## Case Context`,
    `Patient: ${ctx.patientName}`,
    `Role / Specialty: ${ctx.roleName}`,
    `Chief Complaint: ${ctx.chiefComplaint}`,
    `Difficulty: ${ctx.difficulty}/10`,
    ...(ctx.expectedDiagnosis
      ? [`Expected Diagnosis: ${ctx.expectedDiagnosis}`]
      : []),
    ...(ctx.differentialDiagnoses.length > 0
      ? [`Differential Diagnoses: ${ctx.differentialDiagnoses.join(", ")}`]
      : []),
    ...(ctx.correctNextStep
      ? [`Expected Next Step: ${ctx.correctNextStep}`]
      : []),
    ...(input.revealedFactIds && input.revealedFactIds.length > 0
      ? [`Tracked Revealed Fact IDs: ${input.revealedFactIds.join(", ")}`]
      : []),
    "",
    `## Ground-Truth Clinical Facts`,
    factLines,
    "",
    `## Consultation Transcript`,
    transcriptLines || "(Empty transcript)",
  ].join("\n");

  return {
    schemaName: "session_evaluation_v1",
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

  // Guard against grossly inconsistent overall vs domain average
  const domainAvg =
    (data.domainScores.historyTaking +
      data.domainScores.redFlagScreening +
      data.domainScores.clinicalReasoning +
      data.domainScores.communication) /
    4;
  if (Math.abs(data.overallScore - domainAvg) > 35) {
    return null;
  }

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
    factCoverage: {
      elicited: data.factCoverage.elicited,
      missed: data.factCoverage.missed,
      redFlagsElicited: Math.max(0, data.factCoverage.redFlagsElicited),
      redFlagsTotal: Math.max(
        data.factCoverage.redFlagsElicited,
        data.factCoverage.redFlagsTotal
      ),
    },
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
