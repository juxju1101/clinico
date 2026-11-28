/* eslint-disable @typescript-eslint/no-explicit-any -- tests build arbitrary JSON */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { describeValue, formatRetryFeedback, valueAt } from "../../src/modules/patient-generation/feedback";
import { baseCase } from "../helpers/case-factory";

describe("reading values at a path", () => {
  test("reads nested values and reports missing ones", () => {
    const doc = { a: [{ b: "x" }] };
    assert.equal(valueAt(doc, "/a/0/b"), "x");
    assert.equal(valueAt(doc, "/a/9/b"), undefined);
    assert.equal(valueAt(doc, "/"), doc);
  });

  test("decodes JSON pointer escapes", () => {
    assert.equal(valueAt({ "a/b": 1, "c~d": 2 }, "/a~1b"), 1);
    assert.equal(valueAt({ "a/b": 1, "c~d": 2 }, "/c~0d"), 2);
  });

  test("long values are shortened for the prompt", () => {
    assert.ok(describeValue("x".repeat(500)).length <= 200);
    assert.equal(describeValue(undefined), "(missing)");
  });
});

describe("retry feedback for missing caregiver knowledge", () => {
  test("every fact missing intervieweeKnowledge is named in one instruction, and the facts must not change", () => {
    const text = formatRetryFeedback({
      kind: "validation",
      issues: [
        { path: "/medical/facts/2/intervieweeKnowledge", message: "Required when the interviewee is not the patient" },
        { path: "/medical/facts/5/intervieweeKnowledge", message: "Required when the interviewee is not the patient" },
      ],
    });
    assert.ok(text.includes('Add intervieweeKnowledge ("direct", "observed" or "unknown") to every fact listed (facts 2, 5).'));
    assert.ok(text.includes("Do not change the facts themselves."));
  });

  test("no such instruction when no fact is missing it", () => {
    const text = formatRetryFeedback({ kind: "validation", issues: [{ path: "/profile/age", message: "bad" }] });
    assert.ok(!text.includes("Add intervieweeKnowledge"));
  });
});

describe("retry feedback", () => {
  const doc: any = baseCase();
  const issues = [{ path: "/personalities/0/type", message: "must match the free-tag pattern" }];

  test("each problem is shown with the value currently there", () => {
    doc.personalities[0].type = "Anxious and talkative";
    const text = formatRetryFeedback({ kind: "validation", issues, previousDoc: doc, previousJson: JSON.stringify(doc) });
    assert.ok(text.includes('- /personalities/0/type: must match the free-tag pattern. Current value: "Anxious and talkative".'));
  });

  test("it tells the model to change only the listed locations", () => {
    const text = formatRetryFeedback({ kind: "validation", issues, previousDoc: doc });
    assert.ok(text.includes("Fix ONLY the locations listed above"));
    assert.ok(text.includes("keep every id, every value that was already valid"));
  });

  test("it includes the previous answer verbatim, so the model can copy the valid parts", () => {
    const previous = JSON.stringify(doc);
    const text = formatRetryFeedback({ kind: "validation", issues, previousDoc: doc, previousJson: previous });
    assert.ok(text.includes("<previous_answer>"));
    assert.ok(text.includes(previous));
  });

  test("a non-JSON retry asks for only the object, and shows what came back", () => {
    const text = formatRetryFeedback({
      kind: "json",
      issues: [{ path: "/", message: "response is not valid JSON: Unexpected token" }],
      previousJson: "here is the case: {",
    });
    assert.ok(text.includes("not a single JSON object"));
    assert.ok(text.includes("Return only the complete JSON object"));
    assert.ok(text.includes("here is the case: {"));
  });

  test("a path that is missing from the previous answer is reported as missing", () => {
    const text = formatRetryFeedback({
      kind: "validation",
      issues: [{ path: "/medical/facts/9/disclosure", message: "required" }],
      previousDoc: doc,
    });
    assert.ok(text.includes("Current value: (missing)"));
  });
});
