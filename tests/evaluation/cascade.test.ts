import assert from "node:assert/strict";
import test from "node:test";
import {
  evaluateConsultationSession,
  SessionEvaluationResultSchema,
  type ModelInvocationSpec,
  type SessionEvaluationInput,
} from "@/lib/session-evaluation";

const SAMPLE_INPUT: SessionEvaluationInput = {
  roleName: "Emergency Physician",
  patientName: "Frank Miller",
  chiefComplaint: "Chest tightness",
  difficulty: 7,
  transcript: [
    {
      speaker: "patient",
      text: "Doctor, I have some tightness in my chest since this morning.",
    },
    {
      speaker: "doctor",
      text: "I'm sorry you're feeling uncomfortable. Does the tightness spread to your arm or jaw, and have you had any sweating or shortness of breath?",
    },
    {
      speaker: "patient",
      text: "Yes, my left shoulder ached and I broke out in a cold sweat.",
    },
    {
      speaker: "doctor",
      text: "Thank you for sharing that. Let's get an immediate ECG and troponin blood test right away.",
    },
  ],
};

function makeValidLlmJson(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    overallScore: 86,
    domainScores: {
      historyTaking: 84,
      redFlagScreening: 92,
      clinicalReasoning: 85,
      communication: 84,
    },
    summary:
      "Clinician promptly screened for ACS red flags and escalated to immediate ECG and troponin testing.",
    skillsDemonstrated: [
      {
        skill: "Targeted Red-Flag Screening",
        evidence: "Asked about arm/jaw radiation, sweating, and dyspnea.",
        domain: "redFlagScreening",
      },
    ],
    skillsToWorkOn: [
      {
        skill: "Medication & Allergy Verification",
        recommendation: "Confirm current medications and allergies before dosing.",
        priority: "medium",
        domain: "historyTaking",
      },
    ],
    factCoverage: {
      elicited: [
        {
          id: "rf-1",
          label: "Left shoulder radiation and diaphoresis",
          isRedFlag: true,
        },
      ],
      missed: [],
      redFlagsElicited: 1,
      redFlagsTotal: 1,
    },
    confidence: 0.92,
    ...overrides,
  });
}

test("cascade uses primary tier gemini-3.5-flash-lite when valid", async () => {
  const calls: Array<{ id: string; provider: string; model: string; thinking: string }> = [];

  const result = await evaluateConsultationSession(SAMPLE_INPUT, {
    callModel: async (spec: ModelInvocationSpec) => {
      calls.push({
        id: spec.id,
        provider: spec.provider,
        model: spec.model,
        thinking: spec.thinking,
      });
      return makeValidLlmJson();
    },
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].id, "gemini-3.5-flash-lite");
  assert.equal(calls[0].model, "gemini-3.5-flash-lite");
  assert.equal(result.evaluatorModel, "gemini-3.5-flash-lite");
  assert.equal(result.overallScore, 86);
  assert.ok(SessionEvaluationResultSchema.safeParse(result).success);
});

test("cascade falls back from gemini-3.5-flash-lite to gemini-3.8-flash on failure", async () => {
  const attempted: string[] = [];

  const result = await evaluateConsultationSession(SAMPLE_INPUT, {
    callModel: async (spec) => {
      attempted.push(spec.id);
      if (spec.id === "gemini-3.5-flash-lite") {
        throw new Error("HTTP 503 service unavailable");
      }
      if (spec.id === "gemini-3.8-flash") {
        return makeValidLlmJson({ overallScore: 84 });
      }
      throw new Error("Unexpected third call");
    },
  });

  assert.deepEqual(attempted, ["gemini-3.5-flash-lite", "gemini-3.8-flash"]);
  assert.equal(result.evaluatorModel, "gemini-3.8-flash");
  assert.equal(result.overallScore, 84);
});

test("cascade falls back through invalid JSON and timeout to deepseek-flash with thinking: none", async () => {
  const specs: ModelInvocationSpec[] = [];

  const result = await evaluateConsultationSession(SAMPLE_INPUT, {
    timeoutMs: 40,
    callModel: async (spec) => {
      specs.push(spec);
      if (spec.id === "gemini-3.5-flash-lite") {
        return "{not valid json";
      }
      if (spec.id === "gemini-3.8-flash") {
        // Simulate timeout
        await new Promise((resolve) => setTimeout(resolve, 120));
        return makeValidLlmJson();
      }
      if (spec.id === "deepseek-flash") {
        return makeValidLlmJson({ overallScore: 83 });
      }
      throw new Error("Unexpected tier");
    },
  });

  assert.deepEqual(
    specs.map((s) => s.id),
    ["gemini-3.5-flash-lite", "gemini-3.8-flash", "deepseek-flash"]
  );
  const deepSeekSpec = specs[2];
  assert.equal(deepSeekSpec.provider, "deepseek");
  assert.equal(deepSeekSpec.model, "deepseek-flash");
  assert.equal(deepSeekSpec.thinking, "none");

  assert.equal(result.evaluatorModel, "deepseek-flash");
  assert.equal(result.overallScore, 83);
});

test("cascade falls back on low-confidence output across all LLM tiers to heuristic-fallback", async () => {
  const attempted: string[] = [];

  const result = await evaluateConsultationSession(SAMPLE_INPUT, {
    callModel: async (spec) => {
      attempted.push(spec.id);
      if (spec.id === "gemini-3.5-flash-lite") {
        return makeValidLlmJson({ confidence: 0.2 });
      }
      if (spec.id === "gemini-3.8-flash") {
        return JSON.stringify({ overallScore: 999 }); // fails Zod
      }
      if (spec.id === "deepseek-flash") {
        return makeValidLlmJson({ summary: "Too short" }); // fails min length
      }
      return "";
    },
  });

  assert.deepEqual(attempted, [
    "gemini-3.5-flash-lite",
    "gemini-3.8-flash",
    "deepseek-flash",
  ]);
  assert.equal(result.evaluatorModel, "heuristic-fallback");
  assert.ok(SessionEvaluationResultSchema.safeParse(result).success);
  assert.ok(result.overallScore >= 0 && result.overallScore <= 100);
});

test("cascade falls back to heuristic-fallback cleanly when API keys are absent", async () => {
  const result = await evaluateConsultationSession(SAMPLE_INPUT, {
    env: {},
  });

  assert.equal(result.evaluatorModel, "heuristic-fallback");
  assert.ok(SessionEvaluationResultSchema.safeParse(result).success);
  assert.ok(result.summary.length > 15);
});
