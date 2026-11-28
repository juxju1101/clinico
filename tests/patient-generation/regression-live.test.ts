import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { generatePatientCase, type GenerationOptions } from "../../src/modules/patient-generation/generate";
import { measureDifficulty } from "../../src/modules/patient-generation/difficulty";
import { checkHistoryCompleteness } from "../../src/modules/patient-generation/completeness";
import { validatePatientCase } from "../../src/modules/patient-case/validate";
import { caseJson, mockLlm, type Scripted } from "../helpers/mock-llm";
import { LlmError } from "../../src/modules/llm";

// Regressions for the failures seen in the first live run at difficulty 9.

function run(script: Scripted[]) {
  const llm = mockLlm(script);
  const opts: GenerationOptions = { llm, sleep: async () => {}, makeId: () => "gen-regression-1", now: () => new Date("2026-11-28T12:00:00Z") };
  return { llm, opts };
}

const student = { mode: "student", department: "ER", difficulty: 3 };

describe("missing minProbes (live attempt #1)", () => {
  test("is repaired to the default of 1, reported, and accepted on the first attempt", async () => {
    const { llm, opts } = run([
      caseJson((d) => {
        d.medical.facts[1].disclosure = { strategy: "when_pressed", topics: ["symptom_beta"] };
        d.medical.facts[2].disclosure = { strategy: "when_pressed", topics: ["history_gamma"] };
      }),
    ]);
    const result = await generatePatientCase(student, opts);
    assert.ok(result.ok, JSON.stringify(result.ok ? [] : result.issues));
    assert.equal(llm.calls.length, 1, "no retry was needed");
    assert.equal(result.patientCase.medical.facts[1].disclosure.minProbes, 1);
    assert.deepEqual(
      result.repairs.map((r) => r.path),
      ["/medical/facts/1/disclosure/minProbes", "/medical/facts/2/disclosure/minProbes"]
    );
    assert.deepEqual(result.attempts[0].repairs, result.repairs, "the attempt records the repairs too");
  });

  test("repairs never touch the facts' ground truth or lay phrasing", async () => {
    const { opts } = run([caseJson((d) => (d.medical.facts[1].disclosure = { strategy: "when_pressed", topics: ["symptom_beta"] }))]);
    const result = await generatePatientCase(student, opts);
    assert.ok(result.ok);
    const fact = result.patientCase.medical.facts[1];
    assert.equal(fact.groundTruth.description, "Synthetic denial B.");
    assert.equal(fact.layPhrasing.answer, "No, synthetic B.");
  });
});

describe("cut-off output (live attempt #3)", () => {
  test("a MAX_TOKENS answer is recorded as truncated, never parsed, and retried with a shorter-answer request", async () => {
    const { llm, opts } = run([
      { content: '{"schemaVersion":"1.0.0","metadata":{"title":"unterminat', finishReason: "MAX_TOKENS", usage: { outputTokens: 4000, thinkingTokens: 12000 } },
      caseJson(),
    ]);
    const result = await generatePatientCase(student, opts);
    assert.ok(result.ok);
    assert.deepEqual(result.attempts.map((a) => a.outcome), ["truncated", "ok"]);
    assert.equal(result.attempts[0].finishReason, "MAX_TOKENS");
    assert.equal(result.attempts[0].usage?.thinkingTokens, 12000, "thinking tokens are visible for diagnosis");
    assert.ok(llm.calls[1].user.includes("cut off at the output limit"));
    assert.ok(!llm.calls[1].user.includes("unterminat"), "the partial answer is not sent back");
  });

  test("even JSON that happens to parse is not accepted when the model hit the limit", async () => {
    const { opts } = run([{ content: caseJson(), finishReason: "MAX_TOKENS" }, caseJson()]);
    const result = await generatePatientCase(student, opts);
    assert.ok(result.ok);
    assert.equal(result.attempts[0].outcome, "truncated");
  });

  test("three cut-off answers exhaust the attempts with a clear reason", async () => {
    const cut = { content: "{", finishReason: "MAX_TOKENS" };
    const { llm, opts } = run([cut, cut, cut]);
    const result = await generatePatientCase(student, opts);
    assert.ok(!result.ok && result.reason === "attempts_exhausted");
    assert.equal(llm.calls.length, 3, "the retry limit is unchanged");
    assert.ok(!result.ok && result.issues[0].message.includes("cut off"));
  });

  test("a normal stop is not treated as truncation", async () => {
    const { opts } = run([{ content: caseJson(), finishReason: "STOP", usage: { outputTokens: 900, thinkingTokens: 300 } }]);
    const result = await generatePatientCase(student, opts);
    assert.ok(result.ok);
    assert.equal(result.attempts[0].finishReason, "STOP");
    assert.equal(result.attempts[0].usage?.outputTokens, 900);
  });
});

describe("the B1 validator stays strict", () => {
  test("an unrepairable error still fails and is sent back for a fix", async () => {
    const { llm, opts } = run([
      caseJson((d) => (d.medical.facts[1].disclosure = { strategy: "when_pressed" })),
      caseJson(),
    ]);
    const result = await generatePatientCase(student, opts);
    assert.ok(result.ok);
    assert.equal(result.attempts[0].outcome, "invalid_case");
    assert.ok(llm.calls[1].user.includes("/medical/facts/1/disclosure"), "missing topics are not invented");
  });
});

describe("live progress reporting", () => {
  test("each attempt is reported as soon as it finishes, in order, with its tokens", async () => {
    const seen: string[] = [];
    const llm = mockLlm([
      { content: caseJson((d) => delete d.profile.name), finishReason: "STOP", usage: { promptTokens: 7000, thinkingTokens: 800, outputTokens: 3000 } },
      { content: caseJson(), finishReason: "STOP", usage: { promptTokens: 9000, thinkingTokens: 500, outputTokens: 3100 } },
    ]);
    const callsWhenReported: number[] = [];
    const result = await generatePatientCase(student, {
      llm,
      sleep: async () => {},
      onAttempt: (a) => {
        seen.push(`${a.number}:${a.outcome}:${a.usage?.promptTokens}:${a.usage?.thinkingTokens}:${a.usage?.outputTokens}`);
        callsWhenReported.push(llm.calls.length);
      },
    });
    assert.ok(result.ok);
    assert.deepEqual(seen, ["1:invalid_case:7000:800:3000", "2:ok:9000:500:3100"]);
    assert.deepEqual(callsWhenReported, [1, 2], "attempt 1 was reported before attempt 2 was requested");
  });

  test("an API failure is reported through the same callback", async () => {
    const reported: string[] = [];
    const llm = mockLlm([new LlmError("bad key", false, 401)]);
    await generatePatientCase(student, { llm, sleep: async () => {}, onAttempt: (a) => reported.push(a.outcome) });
    assert.deepEqual(reported, ["api_error"]);
  });
});

describe("Fix 2.2: structural difficulty no longer rejects (live attempt #2)", () => {
  // The live run rejected a case at difficulty 9 because its structural score was 6.2.
  // This builds an otherwise valid, complete case with exactly that score.
  const scoredAt62 = () =>
    caseJson((d) => {
      d.personalities[0].behaviour.disclosureWillingness = "guarded";
      d.medical.facts.slice(3).forEach((f: { topics: string[]; disclosure: unknown }, i: number) => {
        if (i < 4) f.disclosure = { strategy: "when_pressed", topics: f.topics, minProbes: 2 };
        else f.disclosure = { strategy: "when_asked", topics: f.topics };
      });
    });

  test("the test case is valid, complete and scores exactly 6.2", () => {
    const doc = JSON.parse(scoredAt62());
    assert.equal(validatePatientCase(doc).ok, true);
    assert.deepEqual(checkHistoryCompleteness(doc), []);
    assert.equal(measureDifficulty(doc).score, 6.2);
  });

  test("requested at difficulty 9, it is accepted on the first attempt", async () => {
    const { llm, opts } = run([scoredAt62()]);
    const result = await generatePatientCase({ mode: "student", department: "ER", difficulty: 9 }, opts);
    assert.ok(result.ok, JSON.stringify(result.ok ? [] : result.issues));
    assert.equal(llm.calls.length, 1, "no retry, no extra LLM call");
    assert.deepEqual(result.attempts.map((a) => a.outcome), ["ok"]);
  });

  test("the requested difficulty is kept; the score is reported for debugging only", async () => {
    const { opts } = run([scoredAt62()]);
    const result = await generatePatientCase({ mode: "student", department: "ER", difficulty: 9 }, opts);
    assert.ok(result.ok);
    assert.equal(result.patientCase.difficulty, 9, "never overwritten by the score");
    assert.equal(result.studentView.difficulty, 9);
    assert.equal(result.patientCase.metadata.generation?.requested?.difficulty, 9);
    assert.equal(result.difficulty.score, 6.2, "the score is still calculated");
  });

  test("other checks still reject: an incomplete case at difficulty 9 is not accepted", async () => {
    const { opts } = run([JSON.stringify((await import("../helpers/case-factory")).baseCase())]);
    const result = await generatePatientCase({ mode: "student", department: "ER", difficulty: 9 }, opts);
    assert.equal(result.ok, false);
    assert.ok(result.attempts.every((a) => a.outcome === "incomplete_history"));
  });

  test("explicit preferences still reject: a wrong department at difficulty 9 is retried", async () => {
    const { opts } = run([scoredAt62(), caseJson((d) => (d.metadata.department = "GP"))]);
    const result = await generatePatientCase({ mode: "student", department: "GP", difficulty: 9 }, opts);
    assert.ok(result.ok);
    assert.deepEqual(result.attempts.map((a) => a.outcome), ["preference_mismatch", "ok"]);
  });
});
