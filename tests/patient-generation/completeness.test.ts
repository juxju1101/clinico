/* eslint-disable @typescript-eslint/no-explicit-any -- tests build arbitrary JSON */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { checkHistoryCompleteness, historyCoverage, HISTORY_AREAS } from "../../src/modules/patient-generation/completeness";
import { generatePatientCase } from "../../src/modules/patient-generation/generate";
import { buildGenerationPrompt } from "../../src/modules/patient-generation/prompt";
import { formatCaseReport } from "../../src/modules/patient-generation/summary";
import { baseCase } from "../helpers/case-factory";
import { caseJson, mockLlm, withCompleteHistory } from "../helpers/mock-llm";

const complete = () => {
  const d: any = baseCase();
  withCompleteHistory(d);
  return d;
};

describe("history completeness check", () => {
  test("covers the seven history areas plus the chief complaint", () => {
    assert.deepEqual(
      HISTORY_AREAS.map((a) => a.name.split(" ")[0]),
      ["chief", "symptom", "associated", "past", "current", "allergies", "family", "social"]
    );
  });

  test("a case covering every area passes", () => {
    assert.deepEqual(checkHistoryCompleteness(complete()), []);
  });

  test("each missing area is named, with the categories that would cover it", () => {
    const issues = checkHistoryCompleteness(baseCase());
    const text = issues.map((i) => i.message).join("\n");
    for (const area of ["symptom history", "current medication", "allergies", "family history", "social history"]) {
      assert.ok(text.includes(`no fact covers ${area}`), `missing area not reported: ${area}`);
    }
    assert.ok(text.includes("category medication"));
    assert.ok(!text.includes("no fact covers chief complaint"), "covered areas are not reported");
  });

  test("an explicit negative covers its area (no medication, no known allergies)", () => {
    const d = complete();
    assert.equal(d.medical.facts.find((f: any) => f.id === "fact-meds").groundTruth.finding, "absent");
    assert.deepEqual(checkHistoryCompleteness(d), []);
  });

  test("a fact the speaker cannot know also covers its area", () => {
    const d = complete();
    const family = d.medical.facts.find((f: any) => f.id === "fact-family");
    family.awareness = "unknown_to_patient";
    family.layPhrasing = { unknownAnswer: "I was adopted, I don't know." };
    assert.deepEqual(checkHistoryCompleteness(d), []);
  });

  test("a case with no relevant negative at all is reported", () => {
    const d = complete();
    for (const f of d.medical.facts) f.groundTruth.finding = "present";
    const issues = checkHistoryCompleteness(d);
    assert.equal(issues.length, 1);
    assert.ok(issues[0].message.includes("no relevant negative finding"));
  });

  test("there is no fixed number of facts: one fact per area is enough, and more is fine", () => {
    const d = complete();
    assert.deepEqual(checkHistoryCompleteness(d), []);
    d.medical.facts.push({ ...structuredClone(d.medical.facts[0]), id: "fact-extra", category: "symptom" });
    assert.deepEqual(checkHistoryCompleteness(d), []);
  });

  test("coverage lists which facts cover which area", () => {
    const c = historyCoverage(complete());
    assert.deepEqual(c.find((a) => a.area === "allergies")!.factIds, ["fact-allergy"]);
  });
});

describe("in the generation loop", () => {
  test("an incomplete case is sent back once with the missing areas named, then accepted", async () => {
    const llm = mockLlm([JSON.stringify(baseCase()), caseJson()]);
    const result = await generatePatientCase({ mode: "student", department: "ER", difficulty: 3 }, { llm, sleep: async () => {} });
    assert.ok(result.ok, JSON.stringify(result.ok ? [] : result.issues));
    assert.deepEqual(result.attempts.map((a) => a.outcome), ["incomplete_history", "ok"]);
    assert.equal(llm.calls.length, 2, "only the normal bounded retry, no extra calls");
    const retry = llm.calls[1].user;
    assert.ok(retry.includes("no fact covers current medication"));
    assert.ok(retry.includes("Keep every existing fact, id and value exactly as it was"));
  });

  test("an incomplete case never passes as valid after the retry limit", async () => {
    const llm = mockLlm([JSON.stringify(baseCase())]);
    const result = await generatePatientCase({ mode: "student", department: "ER", difficulty: 3 }, { llm, sleep: async () => {} });
    assert.ok(!result.ok && result.reason === "attempts_exhausted");
    assert.equal(llm.calls.length, 3, "retry limit unchanged");
  });
});

describe("prompt and report", () => {
  test("the prompt names every history area and asks for facts, not background prose", () => {
    const s = buildGenerationPrompt({ mode: "student", department: "GP", difficulty: 2 }).system;
    for (const phrase of ["chief complaint", "associated symptoms", "past medical/surgical history", "medication", "allergies", "family history", "social history"]) {
      assert.ok(s.includes(phrase), `prompt does not mention ${phrase}`);
    }
    assert.ok(s.includes("Medical details belong in facts, not personalBackground"));
    assert.ok(s.includes('relevant negative (finding "absent")'));
    assert.ok(s.includes('"unknown_to_patient" only when the speaker cannot know'));
    assert.ok(s.includes("learning objectives rest on these facts"));
  });

  test("the report shows coverage, negatives and unknowns", () => {
    const text = formatCaseReport(complete());
    assert.ok(text.includes("== History coverage =="));
    assert.ok(text.includes("covered  allergies: fact-allergy"));
    assert.ok(text.includes("explicit negatives: fact-b, fact-meds, fact-allergy"));
    assert.ok(text.includes("unknown to patient: fact-c"));
    assert.ok(formatCaseReport(baseCase()).includes("MISSING  current medication"));
  });
});
