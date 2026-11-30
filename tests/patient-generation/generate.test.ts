import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { generatePatientCase, type GenerationOptions } from "../../src/modules/patient-generation/generate";
import { LlmError } from "../../src/modules/llm";
import { caseJson, mockLlm, withInterviewee, type Scripted } from "../helpers/mock-llm";

// The model is mocked throughout, so these tests cost no API credits.

const FIXED_NOW = new Date("2026-11-28T12:00:00Z");

function options(script: Scripted[], extra: Partial<GenerationOptions> = {}) {
  const llm = mockLlm(script);
  const sleeps: number[] = [];
  const opts: GenerationOptions = {
    llm,
    now: () => FIXED_NOW,
    makeId: () => "gen-test-1",
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    ...extra,
  };
  return { llm, sleeps, opts };
}

const student = { mode: "student", department: "ER", difficulty: 3 };
const teacher = { mode: "teacher", department: "ER", difficulty: 3 };

describe("invalid requests never reach the model", () => {
  test("a bad request is refused before any API call", async () => {
    const { llm, opts } = options([caseJson()]);
    const result = await generatePatientCase({ mode: "student", difficulty: 11 }, opts);
    assert.equal(result.ok, false);
    assert.ok(!result.ok && result.reason === "invalid_request");
    assert.equal(llm.calls.length, 0);
  });
});

describe("happy path", () => {
  test("a student request yields a frozen, validated case with provenance", async () => {
    const { opts } = options([caseJson()]);
    const result = await generatePatientCase(student, opts);
    assert.ok(result.ok, JSON.stringify(result.ok ? [] : result.issues));
    assert.equal(result.patientCase.metadata.creationSource, "student");
    assert.equal(result.patientCase.metadata.medicalReview.status, "illustrative");
    assert.equal(result.patientCase.metadata.generation?.generatedAt, FIXED_NOW.toISOString());
    assert.deepEqual(result.patientCase.metadata.generation?.requested, { mode: "student", department: "ER", difficulty: 3 });
    assert.equal(Object.isFrozen(result.patientCase.medical.facts), true);
    assert.equal(result.attempts.length, 1);
    assert.equal(result.attempts[0].outcome, "ok");
  });

  test("a teacher request keeps every teacher input in the provenance record", async () => {
    const { opts } = options([caseJson()]);
    const result = await generatePatientCase(
      { ...teacher, condition: "synthetic diagnosis", symptoms: ["symptom alpha"], additionalInstructions: "Be brief." },
      opts
    );
    assert.ok(result.ok, JSON.stringify(result.ok ? [] : result.issues));
    assert.equal(result.patientCase.metadata.creationSource, "teacher");
    const requested = result.patientCase.metadata.generation?.requested;
    assert.equal(requested?.condition, "synthetic diagnosis");
    assert.deepEqual(requested?.symptoms, ["symptom alpha"]);
    assert.equal(requested?.additionalInstructions, "Be brief.");
  });

  test("the student view is returned alongside the full case, and excludes hidden medical text", async () => {
    const { opts } = options([caseJson()]);
    const result = await generatePatientCase(student, opts);
    assert.ok(result.ok);
    const view = JSON.stringify(result.studentView);
    assert.ok(!view.includes("Synthetic finding A."));
    assert.ok(!view.includes("Synthetic diagnosis"));
    assert.equal(result.studentView.caseId, "gen-test-1");
  });

  test("the medical digest does not change when only the personality changes", async () => {
    const first = await generatePatientCase(
      { ...student, behaviours: ["anxious"] },
      options([caseJson((d) => (d.personalities[0].type = "anxious"))]).opts
    );
    const second = await generatePatientCase(
      { ...student, behaviours: ["downplaying"] },
      options([caseJson((d) => (d.personalities[0].type = "downplaying"))]).opts
    );
    assert.ok(first.ok && second.ok);
    assert.equal(first.medicalDigest, second.medicalDigest);
  });

  test("a caregiver interview generates for an infant", async () => {
    const infantRequest = { mode: "teacher", department: "GP", difficulty: 3, age: 1, intervieweeRelationship: "parent" };
    const { opts } = options([
      caseJson((d) => {
        d.profile.age = 1;
        d.metadata.department = "GP";
        // no interviewee: the validator rejects this and the model is asked to retry
      }),
      caseJson((d) => {
        d.profile.age = 1;
        d.metadata.department = "GP";
        withInterviewee(d, "parent", "observed");
      }),
    ]);
    const result = await generatePatientCase(infantRequest, opts);
    assert.ok(result.ok, JSON.stringify(result.ok ? [] : result.issues));
    assert.equal(result.patientCase.interviewee?.relationship, "parent");
    assert.deepEqual(result.attempts.map((a) => a.outcome), ["invalid_case", "ok"]);
  });

  test("a model that claims approval has the claim reset to illustrative", async () => {
    const { opts } = options([caseJson((d) => (d.metadata.medicalReview = { status: "approved" }))]);
    const result = await generatePatientCase(student, opts);
    assert.ok(result.ok);
    assert.equal(result.patientCase.metadata.medicalReview.status, "illustrative");
    assert.equal(result.corrections.length, 1);
    assert.ok(result.corrections[0].includes("reset to \"illustrative\""));
  });

  test("the generator owns the id and timestamps, not the model", async () => {
    const { opts } = options([caseJson((d) => (d.metadata.id = "model-chosen-id"))]);
    const result = await generatePatientCase(student, opts);
    assert.ok(result.ok);
    assert.equal(result.patientCase.metadata.id, "gen-test-1");
  });

  test("latency is reported", async () => {
    const { opts } = options([caseJson()]);
    const result = await generatePatientCase(student, opts);
    assert.ok(result.ok);
    assert.ok(result.latencyMs >= 0);
    assert.ok(result.attempts[0].latencyMs >= 0);
  });
});

describe("all preferences optional (Surprise me = empty request)", () => {
  test("an empty request generates through the normal pipeline with one call", async () => {
    const { llm, opts } = options([caseJson((d) => (d.difficulty = 7))]);
    const result = await generatePatientCase({}, opts);
    assert.ok(result.ok, JSON.stringify(result.ok ? [] : result.issues));
    assert.equal(llm.calls.length, 1);
    assert.equal(result.patientCase.metadata.creationSource, "student");
    assert.deepEqual(result.patientCase.metadata.generation?.requested, { mode: "student" }, "only what was asked is recorded");
  });

  test("with no requested difficulty, the model's own choice is kept", async () => {
    const { opts } = options([caseJson((d) => (d.difficulty = 7))]);
    const result = await generatePatientCase({}, opts);
    assert.ok(result.ok);
    assert.equal(result.patientCase.difficulty, 7);
  });

  test("a requested difficulty still overrides the model's", async () => {
    const { opts } = options([caseJson((d) => (d.difficulty = 7))]);
    const result = await generatePatientCase({ difficulty: 2 }, opts);
    assert.ok(result.ok);
    assert.equal(result.patientCase.difficulty, 2);
  });

  test("with no requested department, any department is accepted", async () => {
    const { llm, opts } = options([caseJson((d) => (d.metadata.department = "GP"))]);
    const result = await generatePatientCase({}, opts);
    assert.ok(result.ok);
    assert.equal(llm.calls.length, 1, "no preference retry");
    assert.equal(result.patientCase.metadata.department, "GP");
  });

  test("teacher mode with nothing else set is also valid", async () => {
    const { opts } = options([caseJson()]);
    const result = await generatePatientCase({ mode: "teacher" }, opts);
    assert.ok(result.ok);
    assert.equal(result.patientCase.metadata.creationSource, "teacher");
  });

  test("the generated case is still validated strictly", async () => {
    const { opts } = options([caseJson((d) => (d.difficulty = 11))]);
    const result = await generatePatientCase({}, opts);
    assert.equal(result.ok, false, "a model-chosen difficulty outside 1-10 is still rejected");
  });
});

describe("explicit preferences drive retries", () => {
  test("a missing behaviour is reported, and the retry names it", async () => {
    const { llm, opts } = options([
      caseJson(),
      caseJson((d) => (d.personalities[0].type = "anxious")),
    ]);
    const result = await generatePatientCase({ ...student, behaviours: ["anxious"] }, opts);
    assert.ok(result.ok, JSON.stringify(result.ok ? [] : result.issues));
    assert.deepEqual(result.attempts.map((a) => a.outcome), ["preference_mismatch", "ok"]);
    assert.ok(llm.calls[1].user.includes("\"anxious\""), "the second prompt names the missing behaviour");
    assert.ok(llm.calls[1].user.includes("Your previous attempt was rejected"));
  });

  test("a retry carries the previous answer and the bad value at the failing path", async () => {
    const { llm, opts } = options([
      caseJson((d) => (d.personalities[0].type = "!!")),
      caseJson(),
    ]);
    const result = await generatePatientCase(student, opts);
    assert.ok(result.ok);
    const retry = llm.calls[1].user;
    assert.ok(retry.includes("/personalities/0/type"), "names the failing path");
    assert.ok(retry.includes('Current value: "!!"'), "shows the bad value");
    assert.ok(retry.includes("<previous_answer>"), "includes the previous answer");
    assert.ok(retry.includes('"type":"!!"'), "the previous answer is verbatim");
    assert.ok(retry.includes("Fix ONLY the locations listed above"));
  });

  test("a wrong department is refused and corrected", async () => {
    const { opts } = options([caseJson(), caseJson((d) => (d.metadata.department = "GP"))]);
    const result = await generatePatientCase({ ...student, department: "GP" }, opts);
    assert.ok(result.ok);
    assert.equal(result.attempts[0].outcome, "preference_mismatch");
  });

  test("structural difficulty never rejects: a structurally simple case is accepted at difficulty 10", async () => {
    const { llm, opts } = options([caseJson()]);
    const result = await generatePatientCase({ ...student, difficulty: 10 }, opts);
    assert.ok(result.ok, JSON.stringify(result.ok ? [] : result.issues));
    assert.equal(llm.calls.length, 1, "no retry for difficulty");
    assert.equal(result.patientCase.difficulty, 10, "the requested difficulty is kept");
  });
});

describe("valid and invalid model responses", () => {
  test("non-JSON output is retried with the parse error as feedback", async () => {
    const { llm, opts } = options(["here is your case: {", caseJson()]);
    const result = await generatePatientCase(student, opts);
    assert.ok(result.ok);
    assert.deepEqual(result.attempts.map((a) => a.outcome), ["not_json", "ok"]);
    assert.ok(llm.calls[1].user.includes("not valid JSON"));
    assert.equal(result.attempts[0].rawResponse, "here is your case: {");
  });

  test("a JSON array instead of an object is refused", async () => {
    const { opts } = options(["[]", caseJson()]);
    const result = await generatePatientCase(student, opts);
    assert.ok(result.ok);
    assert.equal(result.attempts[0].outcome, "invalid_case");
  });

  test("a schema violation is reported at its path and retried", async () => {
    const { llm, opts } = options([caseJson((d) => delete d.profile.name), caseJson()]);
    const result = await generatePatientCase(student, opts);
    assert.ok(result.ok);
    assert.equal(result.attempts[0].outcome, "invalid_case");
    assert.ok(result.attempts[0].issues.some((i) => i.path === "/profile"));
    assert.ok(llm.calls[1].user.includes("/profile"));
  });

  test("attempts are bounded: after maxAttempts the run stops with the last issues", async () => {
    const bad = caseJson((d) => delete d.profile.name);
    const { llm, opts } = options([bad, bad, bad, caseJson()], { maxAttempts: 3 });
    const result = await generatePatientCase(student, opts);
    assert.equal(result.ok, false);
    assert.ok(!result.ok && result.reason === "attempts_exhausted");
    assert.equal(llm.calls.length, 3, "exactly maxAttempts calls, never more");
    assert.ok(!result.ok && result.issues.some((i) => i.path === "/profile"));
  });
});

describe("API failure handling", () => {
  test("a non-retryable error (bad key, refusal) stops at once", async () => {
    const { llm, sleeps, opts } = options([new LlmError("Gemini returned HTTP 401: invalid key", false, 401)]);
    const result = await generatePatientCase(student, opts);
    assert.ok(!result.ok && result.reason === "api_failed");
    assert.equal(llm.calls.length, 1);
    assert.equal(sleeps.length, 0);
    assert.equal(result.attempts[0].outcome, "api_error");
    assert.equal(result.attempts[0].httpStatus, 401);
  });

  test("a transient error is retried with backoff and then succeeds", async () => {
    const { llm, sleeps, opts } = options([new LlmError("HTTP 503", true, 503), caseJson()]);
    const result = await generatePatientCase(student, opts);
    assert.ok(result.ok);
    assert.equal(llm.calls.length, 2);
    assert.deepEqual(sleeps, [500]);
  });

  test("transient retries are bounded", async () => {
    const outage = new LlmError("HTTP 500", true, 500);
    const { llm, opts } = options([outage, outage, outage, outage], { maxTransportRetries: 2 });
    const result = await generatePatientCase(student, opts);
    assert.ok(!result.ok && result.reason === "api_failed");
    assert.equal(llm.calls.length, 3, "one call plus two retries");
  });

  test("an unexpected exception from the client is reported as a failed API call", async () => {
    const { opts } = options([]);
    opts.llm = {
      async complete() {
        throw new TypeError("boom");
      },
    };
    const result = await generatePatientCase(student, opts);
    assert.ok(!result.ok && result.reason === "api_failed");
  });
});
