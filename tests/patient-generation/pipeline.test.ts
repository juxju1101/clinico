/* eslint-disable @typescript-eslint/no-explicit-any -- tests build arbitrary JSON */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { generatePatientCase } from "../../src/modules/patient-generation";
import { createGeminiClient, type GeminiConfig } from "../../src/modules/llm";
import { caseJson } from "../helpers/mock-llm";

// The whole chain: the real Gemini client code, with only fetch replaced.

const config: GeminiConfig = { apiKey: "test-key", model: "gemini-test", timeoutMs: 5000, thinkingLevel: "low" };
const reply = (text: string) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }], modelVersion: "gemini-test" }), {
    status: 200,
  });

describe("end to end through the real Gemini client code (fetch mocked)", () => {
  test("a bad model answer is retried through the same client and then accepted", async () => {
    const bodies: any[] = [];
    const answers = ["not json", caseJson()];
    const client = createGeminiClient(config, {
      fetchImpl: async (_url, init) => {
        bodies.push(JSON.parse(String(init?.body)));
        return reply(answers[Math.min(bodies.length - 1, answers.length - 1)]);
      },
    });

    const result = await generatePatientCase(
      { mode: "student", department: "ER", difficulty: 3 },
      { llm: client, sleep: async () => {}, makeId: () => "gen-pipeline-1", now: () => new Date("2026-11-28T12:00:00Z") }
    );

    assert.ok(result.ok);
    assert.deepEqual(result.attempts.map((a) => a.outcome), ["not_json", "ok"]);
    assert.equal(bodies.length, 2);
    assert.ok(bodies[0].generationConfig.responseSchema.properties.metadata, "the B1 schema is sent, converted");
    assert.ok(bodies[1].contents[0].parts[0].text.includes("Your previous answer was not a single JSON object"));
    assert.equal(result.patientCase.metadata.id, "gen-pipeline-1");
    assert.equal(result.attempts[1].model, "gemini-test");
  });
});
