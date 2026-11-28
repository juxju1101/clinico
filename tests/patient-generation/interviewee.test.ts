/* eslint-disable @typescript-eslint/no-explicit-any -- tests and fixtures deliberately build and mutate arbitrary JSON */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { validatePatientCase } from "../../src/modules/patient-case/validate";
import { baseCase } from "../helpers/case-factory";
import { withInterviewee } from "../helpers/mock-llm";
import { loadFixture } from "../helpers/fixtures";

const pathsOf = (doc: unknown) => {
  const r = validatePatientCase(doc);
  return r.ok ? [] : r.issues.map((i) => i.path);
};

describe("caregiver interviews: validator rules", () => {
  test("B1 cases without an interviewee are unchanged and still valid", () => {
    const r = validatePatientCase(baseCase());
    assert.ok(r.ok);
    for (const name of ["er-minimal.json", "gp-childhood-asthma-teacher.json", "chest-tightness-acs.json", "specialist-psychiatry-student-generated.json"]) {
      assert.ok(validatePatientCase(loadFixture(name)).ok, `${name} must stay valid`);
    }
  });

  test("a patient under 2 needs an interviewee", () => {
    const doc: any = baseCase();
    doc.profile.age = 1;
    assert.ok(pathsOf(doc).includes("/interviewee"));
  });

  test("a patient under 2 with a parent interviewee is valid", () => {
    const doc: any = baseCase();
    doc.profile.age = 1;
    withInterviewee(doc, "parent", "observed");
    doc.interviewee.age = 32;
    assert.deepEqual(pathsOf(doc), []);
  });

  test("an interviewee who is not the patient must declare what they know of every fact", () => {
    const doc: any = baseCase();
    withInterviewee(doc, "caregiver");
    delete doc.medical.facts[1].intervieweeKnowledge;
    assert.ok(pathsOf(doc).includes("/medical/facts/1/intervieweeKnowledge"));
  });

  test("a fact the interviewee cannot report needs an unknown answer", () => {
    const doc: any = baseCase();
    withInterviewee(doc, "caregiver");
    doc.medical.facts[0].intervieweeKnowledge = "unknown";
    delete doc.medical.facts[0].layPhrasing.unknownAnswer;
    assert.ok(pathsOf(doc).includes("/medical/facts/0/layPhrasing"));
  });

  test("a self-interview must give the patient's own age", () => {
    const doc: any = baseCase();
    doc.interviewee = { relationship: "self", age: 99, behaviour: structuredClone(doc.personalities[0].behaviour) };
    assert.ok(pathsOf(doc).includes("/interviewee/age"));
  });

  test("a parent must be at least 15 years older than the patient", () => {
    const doc: any = baseCase();
    withInterviewee(doc, "parent");
    doc.interviewee.age = 50;
    assert.ok(pathsOf(doc).includes("/interviewee/age"), "gap of 10 is refused");
    doc.interviewee.age = 60;
    assert.deepEqual(pathsOf(doc), []);
  });

  test("an interviewee needs their own behaviour", () => {
    const doc: any = baseCase();
    withInterviewee(doc, "guardian");
    delete doc.interviewee.behaviour;
    assert.ok(pathsOf(doc).length > 0);
  });

  test("the interviewee's behaviour is validated like a personality's", () => {
    const doc: any = baseCase();
    withInterviewee(doc, "guardian");
    doc.interviewee.behaviour.disclosureWillingness = "very";
    assert.ok(pathsOf(doc).some((p) => p.startsWith("/interviewee/behaviour")));
  });

  test("an unknown relationship is refused", () => {
    const doc: any = baseCase();
    withInterviewee(doc, "neighbour");
    assert.ok(pathsOf(doc).some((p) => p.startsWith("/interviewee")));
  });

  test("a caregiver who knows nothing from the patient's view can still describe what they saw", () => {
    const doc: any = baseCase();
    withInterviewee(doc, "caregiver", "observed");
    assert.deepEqual(pathsOf(doc), []);
  });
});
