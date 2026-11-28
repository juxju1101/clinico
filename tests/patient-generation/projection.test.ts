/* eslint-disable @typescript-eslint/no-explicit-any -- tests and fixtures deliberately build and mutate arbitrary JSON */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { toStudentView } from "../../src/modules/patient-generation/projection";
import { baseCase } from "../helpers/case-factory";
import { withInterviewee } from "../helpers/mock-llm";
import { loadFixture } from "../helpers/fixtures";

describe("student-facing projection", () => {
  test("contains identity, setting, referral and objectives", () => {
    const view = toStudentView(baseCase());
    assert.equal(view.patient.name, "Synthetic Person");
    assert.equal(view.patient.age, 40);
    assert.equal(view.setting, "Synthetic test bay");
    assert.equal(view.learningObjectives[0].description, "Asks open questions.");
  });

  test("never contains hidden medical text, diagnosis, personality or disclosure rules", () => {
    const doc: any = loadFixture("chest-tightness-acs.json");
    const serialized = JSON.stringify(toStudentView(doc));
    for (const fact of doc.medical.facts) {
      assert.ok(!serialized.includes(fact.groundTruth.description), `leaked: ${fact.groundTruth.description}`);
      if (fact.layPhrasing.answer) assert.ok(!serialized.includes(fact.layPhrasing.answer));
    }
    assert.ok(!serialized.includes(doc.medical.clinicalAssessment.expectedDiagnosis));
    for (const p of doc.personalities) {
      assert.ok(!serialized.includes(p.openingLine), "opening line is agent-facing");
      assert.ok(!serialized.includes(p.label));
    }
    for (const forbidden of ["disclosure", "essentialFactIds", "personalBackground", "behaviour", "redFlags", "medical"]) {
      assert.ok(!serialized.includes(forbidden), `view contains "${forbidden}"`);
    }
  });

  test("the case title is excluded because it can name the diagnosis", () => {
    const doc: any = baseCase();
    doc.metadata.title = "Synthetic diagnosis case";
    assert.ok(!JSON.stringify(toStudentView(doc)).includes("Synthetic diagnosis case"));
  });

  test("a self-interview shows no interviewee", () => {
    assert.equal(toStudentView(baseCase()).interviewee, undefined);
  });

  test("a caregiver interview shows who is answering, but not their behaviour", () => {
    const doc: any = baseCase();
    withInterviewee(doc, "parent");
    const view = toStudentView(doc);
    assert.deepEqual(view.interviewee, { relationship: "parent", name: "Synthetic Relative", age: 65, sex: "female" });
    assert.equal(JSON.stringify(view).includes("timbre"), false, "the voice is not part of the student view");
    assert.ok(!JSON.stringify(view).includes("willingness"));
  });
});
