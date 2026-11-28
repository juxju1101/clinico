/* eslint-disable @typescript-eslint/no-explicit-any -- tests and fixtures deliberately build and mutate arbitrary JSON */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { checkPreferences, coverage } from "../../src/modules/patient-generation/preferences";
import type { GenerationRequest } from "../../src/modules/patient-generation/request";
import { baseCase } from "../helpers/case-factory";
import { withInterviewee } from "../helpers/mock-llm";

const request = (extra: Partial<GenerationRequest> = {}): GenerationRequest => ({
  mode: "teacher",
  department: "ER",
  difficulty: 3,
  ...extra,
});

describe("explicit preferences are respected", () => {
  test("nothing is reported when every requested value is present", () => {
    assert.deepEqual(checkPreferences(request(), baseCase()), []);
  });

  test("an unspecified department and difficulty are never checked", () => {
    assert.deepEqual(checkPreferences({ mode: "student" }, baseCase()), []);
  });

  test("a different department is reported", () => {
    const issues = checkPreferences(request({ department: "GP" }), baseCase());
    assert.equal(issues[0].path, "/metadata/department");
  });

  test("a requested specialty must match the generated specialty", () => {
    const doc = baseCase();
    doc.metadata.department = "specialist";
    doc.metadata.specialty = "Psychiatry";
    const cardiology = request({ department: "specialist", specialty: "Cardiology" });
    assert.equal(checkPreferences(cardiology, doc)[0].path, "/metadata/specialty");
    doc.metadata.specialty = "cardiology";
    assert.deepEqual(checkPreferences(cardiology, doc), []);
  });

  test("an exact age must match", () => {
    assert.equal(checkPreferences(request({ age: 41 }), baseCase())[0].path, "/profile/age");
    assert.deepEqual(checkPreferences(request({ age: 40 }), baseCase()), []);
  });

  test("no age requested means any age is accepted", () => {
    assert.deepEqual(checkPreferences(request(), baseCase()), []);
  });

  test("a requested behaviour must appear on the default personality", () => {
    const doc: any = baseCase();
    doc.personalities[0].type = "anxious";
    assert.deepEqual(checkPreferences(request({ behaviours: ["anxious"] }), doc), []);
    assert.equal(checkPreferences(request({ behaviours: ["sarcastic"] }), doc).length, 1);
  });

  test("a behaviour on a non-default personality does not satisfy the request", () => {
    const doc: any = baseCase();
    doc.personalities[1].type = "sarcastic";
    assert.equal(checkPreferences(request({ behaviours: ["sarcastic"] }), doc).length, 1);
  });

  test("custom multi-word behaviours match regardless of separator style", () => {
    const doc: any = baseCase();
    doc.personalities[0].type = "medically_knowledgeable";
    assert.deepEqual(checkPreferences(request({ behaviours: ["medically knowledgeable"] }), doc), []);
  });

  test("a requested condition must be the expected diagnosis", () => {
    const doc: any = baseCase();
    doc.medical.clinicalAssessment.expectedDiagnosis = "Probable childhood asthma";
    assert.deepEqual(checkPreferences(request({ condition: "asthma" }), doc), []);
    assert.equal(checkPreferences(request({ condition: "pneumonia" }), doc).length, 1);
  });

  test("requested symptoms and history must be represented by facts", () => {
    assert.deepEqual(checkPreferences(request({ symptoms: ["symptom alpha"] }), baseCase()), []);
    assert.equal(checkPreferences(request({ symptoms: ["jaundice"] }), baseCase()).length, 1);
    assert.deepEqual(checkPreferences(request({ history: ["history gamma"] }), baseCase()), []);
  });

  test("requested learning objectives must be covered", () => {
    assert.deepEqual(checkPreferences(request({ learningObjectives: ["ask open questions"] }), baseCase()), []);
    assert.equal(checkPreferences(request({ learningObjectives: ["perform a neurological exam"] }), baseCase()).length, 1);
  });

  test("a requested interviewee must be the one interviewed", () => {
    assert.equal(checkPreferences(request({ intervieweeRelationship: "parent" }), baseCase()).length, 1);
    const doc: any = baseCase();
    withInterviewee(doc, "parent");
    assert.deepEqual(checkPreferences(request({ intervieweeRelationship: "parent" }), doc), []);
  });

  test("unspecified optional preferences are never checked", () => {
    const doc: any = baseCase();
    doc.personalities[0].type = "anything_at_all";
    assert.deepEqual(checkPreferences(request(), doc), []);
  });
});

describe("coverage", () => {
  test("is the share of key words found as whole words", () => {
    assert.equal(coverage("night cough", "a cough at night"), 1);
    assert.equal(coverage("night cough", "a cough"), 0.5);
    assert.equal(coverage("the and of", "anything"), 1, "stopwords only means nothing to check");
  });
});
