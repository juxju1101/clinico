import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  buildHydratedFallbackCase,
  generatePatientCaseWithCascade,
  GENERATION_TEMPERATURE,
  PRIMARY_GENERATION_MODEL,
  PRIMARY_GENERATION_TIMEOUT_MS,
  RETRY_GENERATION_MODEL,
  RETRY_GENERATION_TIMEOUT_MS,
} from "../../src/lib/patient-engine-fallback";
import { PATIENT_GENERATION_CLIENT_TIMEOUT_MS } from "../../src/lib/patient-engine-client";
import { GENERATION_TIMEOUT_MS } from "../../src/lib/patient-engine-stream";
import { LlmError } from "../../src/modules/llm";
import { loadPatientCase } from "../../src/modules/patient-case/load";
import type { PatientCaseV1 } from "../../src/modules/patient-case/types";
import {
  checkHistoryCompleteness,
  checkPreferences,
  type GenerationProgressEvent,
  type GenerationRequest,
} from "../../src/modules/patient-generation";
import { caseJson, mockLlm } from "../helpers/mock-llm";

describe("fast patient generation cascade configuration", () => {
  test("uses low-latency flash-lite model, tight backend abort timeouts, and >=18s frontend timeouts", () => {
    assert.equal(PRIMARY_GENERATION_MODEL, "gemini-3.5-flash-lite");
    assert.equal(RETRY_GENERATION_MODEL, "gemini-3.5-flash-lite");
    assert.equal(PRIMARY_GENERATION_TIMEOUT_MS, 8_000);
    assert.equal(RETRY_GENERATION_TIMEOUT_MS, 6_000);
    assert.equal(GENERATION_TEMPERATURE, 0.7);
    assert.ok(
      GENERATION_TIMEOUT_MS >= 18_000,
      `stream timeout ${GENERATION_TIMEOUT_MS}ms must be >= 18000ms`
    );
    assert.ok(
      PATIENT_GENERATION_CLIENT_TIMEOUT_MS >= 18_000,
      `client timeout ${PATIENT_GENERATION_CLIENT_TIMEOUT_MS}ms must be >= 18000ms`
    );
    assert.ok(
      GENERATION_TIMEOUT_MS > PRIMARY_GENERATION_TIMEOUT_MS + RETRY_GENERATION_TIMEOUT_MS,
      "frontend stream timeout must exceed total backend cascade timeout"
    );
  });
});

describe("generatePatientCaseWithCascade", () => {
  const erRequest: GenerationRequest = {
    mode: "student",
    department: "ER",
    difficulty: 3,
  };

  test("Tier 1 succeeds on primary fast model without falling back", async () => {
    const primary = mockLlm([caseJson()]);
    const retry = mockLlm([caseJson()]);
    const progress: GenerationProgressEvent[] = [];

    const result = await generatePatientCaseWithCascade(erRequest, {
      createPrimaryClient: () => ({ client: primary, model: PRIMARY_GENERATION_MODEL }),
      createRetryClient: () => ({ client: retry, model: RETRY_GENERATION_MODEL }),
      onProgress: (ev) => progress.push(ev),
    });

    assert.equal(result.ok, true);
    assert.equal(result.tier, "primary");
    assert.equal(result.fallback, false);
    assert.equal(primary.calls.length, 1);
    assert.equal(retry.calls.length, 0);
    assert.ok(progress.some((ev) => ev.step === 4));
  });

  test("Tier 1 timeout cascades to Tier 2 compact-prompt retry and succeeds", async () => {
    const primary = mockLlm([new LlmError("Gemini request timed out after 8000 ms", true)]);
    const retry = mockLlm([caseJson()]);
    const progress: GenerationProgressEvent[] = [];

    const result = await generatePatientCaseWithCascade(erRequest, {
      createPrimaryClient: () => ({ client: primary, model: PRIMARY_GENERATION_MODEL }),
      createRetryClient: () => ({ client: retry, model: RETRY_GENERATION_MODEL }),
      onProgress: (ev) => progress.push(ev),
    });

    assert.equal(result.ok, true);
    assert.equal(result.tier, "compact-retry");
    assert.equal(result.fallback, false);
    assert.equal(primary.calls.length, 1);
    assert.equal(retry.calls.length, 1);
    assert.ok(
      retry.calls[0].system.includes("ultra-compact single-line JSON"),
      "Tier 2 must use the compact generation prompt"
    );
    assert.ok(
      progress.some((ev) => ev.label.toLowerCase().includes("compact")),
      "emits progress label when cascading to compact retry"
    );
  });

  test("Tier 1 schema failure and Tier 2 timeout cascade to instant preset fallback", async () => {
    const primary = mockLlm(["{ invalid json"]);
    const retry = mockLlm([new LlmError("Gemini request timed out after 6000 ms", true)]);
    const progress: GenerationProgressEvent[] = [];

    const request: GenerationRequest = {
      mode: "student",
      department: "specialist",
      specialty: "Cardiology",
      difficulty: 6,
      age: 42,
      sex: "female",
      behaviours: ["anxious"],
      promptHint: "intermittent racing heartbeat after coffee",
    };

    const result = await generatePatientCaseWithCascade(request, {
      createPrimaryClient: () => ({ client: primary, model: PRIMARY_GENERATION_MODEL }),
      createRetryClient: () => ({ client: retry, model: RETRY_GENERATION_MODEL }),
      onProgress: (ev) => progress.push(ev),
    });

    assert.equal(result.ok, true);
    assert.equal(result.tier, "preset-fallback");
    assert.equal(result.fallback, true);
    assert.equal(result.patientCase.metadata.department, "specialist");
    assert.equal(result.patientCase.metadata.specialty, "Cardiology");
    assert.equal(result.patientCase.difficulty, 6);
    assert.equal(result.patientCase.profile.age, 42);
    assert.equal(result.patientCase.profile.sex, "female");
    assert.ok(
      result.patientCase.studentBrief.referralReason.includes("intermittent racing heartbeat after coffee")
    );
    assert.ok(progress.some((ev) => ev.step === 4));
  });

  test("falls back immediately to hydrated preset when GEMINI_API_KEY is absent", async () => {
    const result = await generatePatientCaseWithCascade(
      { mode: "student", department: "GP", difficulty: 4, promptHint: "persistent headache" },
      { env: {} }
    );

    assert.equal(result.ok, true);
    assert.equal(result.tier, "preset-fallback");
    assert.equal(result.fallback, true);
    assert.equal(result.attempts.length, 0);
    assert.equal(result.patientCase.metadata.department, "GP");
    assert.ok(result.patientCase.studentBrief.referralReason.includes("persistent headache"));
  });
});

describe("buildHydratedFallbackCase schema & clinical validity", () => {
  const scenarios: Array<{ name: string; request: GenerationRequest }> = [
    {
      name: "ER high-difficulty defensive adult",
      request: {
        mode: "student",
        department: "ER",
        difficulty: 8,
        age: 54,
        sex: "male",
        behaviours: ["defensive"],
        promptHint: "sharp chest tightness after shoveling snow",
      },
    },
    {
      name: "GP cooperative female",
      request: {
        mode: "student",
        department: "GP",
        difficulty: 2,
        age: 29,
        sex: "female",
        behaviours: ["cooperative"],
      },
    },
    {
      name: "Specialist Cardiology anxious adult",
      request: {
        mode: "student",
        department: "specialist",
        specialty: "Cardiology",
        difficulty: 6,
        age: 48,
        sex: "female",
        behaviours: ["anxious"],
      },
    },
    {
      name: "Specialist Psychiatry guarded adult",
      request: {
        mode: "student",
        department: "specialist",
        specialty: "Psychiatry",
        difficulty: 7,
        age: 33,
        sex: "male",
        behaviours: ["guarded"],
      },
    },
    {
      name: "Pediatrics infant automatically attaches parent interviewee",
      request: {
        mode: "student",
        department: "specialist",
        specialty: "Pediatrics",
        difficulty: 5,
        age: 1,
        sex: "female",
        promptHint: "barking cough overnight",
      },
    },
    {
      name: "Explicit caregiver relationship",
      request: {
        mode: "teacher",
        department: "GP",
        difficulty: 4,
        age: 78,
        sex: "male",
        intervieweeRelationship: "spouse_partner",
        condition: "orthostatic dizziness",
      },
    },
  ];

  for (const { name, request } of scenarios) {
    test(`produces valid PatientCaseV1 with complete history for: ${name}`, () => {
      const built = buildHydratedFallbackCase(request);
      const mutableDoc = structuredClone(built.patientCase) as PatientCaseV1;
      const reloaded = loadPatientCase(mutableDoc);
      assert.equal(
        reloaded.ok,
        true,
        `Schema validation failed for ${name}: ${reloaded.ok ? "" : JSON.stringify(reloaded.issues)}`
      );

      const historyIssues = checkHistoryCompleteness(mutableDoc);
      assert.deepEqual(historyIssues, [], `History completeness issues for ${name}`);

      const prefIssues = checkPreferences(request, mutableDoc);
      assert.deepEqual(prefIssues, [], `Preference issues for ${name}`);

      if (request.age !== undefined && request.age < 2) {
        assert.equal(built.patientCase.interviewee?.relationship, "parent");
        for (const fact of built.patientCase.medical.facts) {
          assert.ok(fact.intervieweeKnowledge, `Fact ${fact.id} must carry intervieweeKnowledge`);
        }
      }
    });
  }
});
