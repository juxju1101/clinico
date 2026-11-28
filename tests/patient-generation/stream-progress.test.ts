/* eslint-disable @typescript-eslint/no-explicit-any -- tests construct mock cases and streams */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  generatePatientCase,
  GENERATION_TOTAL_STEPS,
  type GenerationProgressEvent,
} from "../../src/modules/patient-generation/generate";
import { generateProductionCaseStream } from "../../src/lib/patient-engine-stream";
import { baseCase } from "../helpers/case-factory";
import { caseJson, mockLlm, withCompleteHistory, withInterviewee } from "../helpers/mock-llm";

describe("generation progress events", () => {
  test("emits 4 ordered stages with non-negative elapsedMs on a happy path", async () => {
    const events: GenerationProgressEvent[] = [];
    const llm = mockLlm([caseJson()]);
    const result = await generatePatientCase(
      { mode: "student", department: "ER", difficulty: 3 },
      {
        llm,
        sleep: async () => {},
        onProgress: (e) => events.push(e),
      }
    );

    assert.ok(result.ok);
    assert.deepEqual(
      events.map((e) => e.step),
      [1, 2, 3, 4]
    );
    for (const event of events) {
      assert.equal(event.totalSteps, GENERATION_TOTAL_STEPS);
      assert.ok(event.label.length > 0);
      assert.ok(event.elapsedMs >= 0);
    }
  });

  test("combines missing intervieweeKnowledge and missing history areas into one patch round-trip", async () => {
    const broken: any = baseCase();
    // baseCase() is missing several history areas; add interviewee without intervieweeKnowledge on fact-b
    withInterviewee(broken, "parent", "observed");
    delete broken.medical.facts[1].intervieweeKnowledge;

    const fullValid: any = baseCase();
    withCompleteHistory(fullValid);
    const extraFacts = fullValid.medical.facts.slice(3).map((f: any) => ({
      ...f,
      intervieweeKnowledge: "observed",
    }));

    const llm = mockLlm([
      JSON.stringify(broken),
      JSON.stringify({
        intervieweeKnowledge: [{ factId: "fact-b", value: "observed" }],
        addFacts: extraFacts,
      }),
    ]);

    const result = await generatePatientCase(
      { mode: "teacher", department: "ER", difficulty: 3, intervieweeRelationship: "parent" },
      { llm, sleep: async () => {} }
    );

    assert.ok(result.ok, JSON.stringify(result.ok ? [] : result.issues));
    assert.equal(llm.calls.length, 2, "resolved in a single combined patch instead of two");
    assert.deepEqual(
      result.attempts.map((a) => `${a.outcome}/${a.mode}`),
      ["invalid_case/full", "ok/patch"]
    );
    assert.ok(llm.calls[1].user.includes("These facts need intervieweeKnowledge: fact-b."));
    assert.ok(llm.calls[1].user.includes("The case is also missing these history areas:"));
  });

  test("skips intervieweeKnowledge patch when preferences also fail, going straight to full retry", async () => {
    const broken: any = baseCase();
    withCompleteHistory(broken);
    withInterviewee(broken, "parent", "observed");
    broken.metadata.department = "GP"; // wrong department (requested ER)
    delete broken.medical.facts[1].intervieweeKnowledge;

    const fixed: any = baseCase();
    withCompleteHistory(fixed);
    withInterviewee(fixed, "parent", "observed");
    fixed.metadata.department = "ER";

    const llm = mockLlm([JSON.stringify(broken), JSON.stringify(fixed)]);
    const result = await generatePatientCase(
      { mode: "teacher", department: "ER", difficulty: 3, intervieweeRelationship: "parent" },
      { llm, sleep: async () => {} }
    );

    assert.ok(result.ok, JSON.stringify(result.ok ? [] : result.issues));
    assert.deepEqual(
      result.attempts.map((a) => `${a.outcome}/${a.mode}`),
      ["invalid_case/full", "ok/full"]
    );
  });
});

describe("generateProductionCaseStream", () => {
  test("parses NDJSON progress events and returns the final LoadedProductionCase", async () => {
    const originalFetch = globalThis.fetch;
    const progressEvents: Array<{ step: number; totalSteps: number; label: string; elapsedMs: number }> = [];
    const mockCase = {
      key: "0:case-1.json",
      caseId: "case-1",
      label: "Test Patient, 45 female · ER · Lv.5",
      department: "ER",
      difficulty: 5,
      personalityId: "default",
      personalityLabel: "Cooperative",
      intervieweeRelationship: "self",
      payload: {},
      presentation: {},
      chart: {},
      facts: [],
      openingLine: "Hello doctor.",
    };

    const encoder = new TextEncoder();
    const ndjson = [
      JSON.stringify({ type: "progress", step: 1, totalSteps: 4, label: "Validating clinical parameters", elapsedMs: 12 }),
      JSON.stringify({ type: "progress", step: 2, totalSteps: 4, label: "Synthesizing clinical vignette", elapsedMs: 120 }),
      JSON.stringify({ type: "result", data: mockCase }),
    ].join("\n") + "\n";

    globalThis.fetch = (async () =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode(ndjson.slice(0, 80)));
            controller.enqueue(encoder.encode(ndjson.slice(80)));
            controller.close();
          },
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/x-ndjson; charset=utf-8" },
        }
      )) as typeof fetch;

    try {
      const result = await generateProductionCaseStream("emergency-physician", {
        difficulty: 5,
        onProgress: (ev) => progressEvents.push(ev),
      });

      assert.ok(result);
      assert.equal(result.key, "0:case-1.json");
      assert.equal(progressEvents.length, 2);
      assert.equal(progressEvents[0].step, 1);
      assert.equal(progressEvents[1].label, "Synthesizing clinical vignette");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
