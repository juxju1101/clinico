/* eslint-disable @typescript-eslint/no-explicit-any -- tests build arbitrary JSON */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { formatCaseReport } from "../../src/modules/patient-generation/summary";
import { baseCase } from "../helpers/case-factory";
import { withInterviewee } from "../helpers/mock-llm";

describe("teacher/debug report", () => {
  test("covers every section a teacher needs to judge a case", () => {
    const text = formatCaseReport(baseCase(), { latencyMs: 1234 });
    for (const heading of [
      "== Patient ==",
      "== Interviewee ==",
      "== Medical condition ==",
      "== Communication behaviour ==",
      "== Difficulty ==",
      "== Medical facts (3) ==",
      "== Clinical assessment (hidden) ==",
      "== Learning objectives ==",
      "== Validation and provenance ==",
    ]) {
      assert.ok(text.includes(heading), `missing ${heading}`);
    }
    assert.ok(text.includes("Total generation latency: 1234 ms"));
    assert.ok(text.includes("review: illustrative"));
  });

  test("names the caregiver and what they can report", () => {
    const doc: any = baseCase();
    withInterviewee(doc, "parent", "observed");
    const text = formatCaseReport(doc);
    assert.ok(text.includes("parent (Synthetic Relative)"));
    assert.ok(text.includes("interviewee: observed"));
  });

  test("shows attempts with their outcome and issues", () => {
    const text = formatCaseReport(baseCase(), {
      attempts: [
        { number: 1, outcome: "preference_mismatch", latencyMs: 900, promptVersion: "v", systemPrompt: "", userPrompt: "", issues: [{ path: "/profile/age", message: "too old" }] },
        { number: 2, outcome: "ok", latencyMs: 800, promptVersion: "v", systemPrompt: "", userPrompt: "", issues: [] },
      ],
    });
    assert.ok(text.includes("#1 preference_mismatch | 900 ms"));
    assert.ok(text.includes("/profile/age: too old"));
    assert.ok(text.includes("#2 ok"));
  });
});
