/* eslint-disable @typescript-eslint/no-explicit-any -- tests deliberately mutate JSON to build invalid cases */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  validatePatientCase,
  type ValidationIssue,
} from "../../src/modules/patient-case/validate";
import * as constants from "../../src/modules/patient-case/types";
import { baseCase } from "../helpers/case-factory";

// Tests use neutral synthetic cases from the factory. Nothing here depends on a
// clinical fixture: the factory's IDs (fact-a, persona-2, ...) are test-only.

const SCHEMA_PATH = resolve(__dirname, "../../schemas/patient-case/patient-case.v1.schema.json");
const schema = JSON.parse(readFileSync(SCHEMA_PATH, "utf8"));

const fact = (doc: any, id: string): any => {
  const found = doc.medical.facts.find((f: any) => f.id === id);
  if (!found) throw new Error(`factory has no fact ${id}`);
  return found;
};

function issuesOf(input: unknown): ValidationIssue[] {
  const result = validatePatientCase(input);
  return result.ok ? [] : result.issues;
}

function assertValid(input: unknown): void {
  const issues = issuesOf(input);
  assert.deepEqual(issues, [], `expected valid, got: ${JSON.stringify(issues, null, 2)}`);
}

/** Asserts an issue exists at (or under) `path`, optionally containing `message`. */
function assertInvalid(input: unknown, path: string, message?: string): void {
  const issues = issuesOf(input);
  const onPath = (issue: ValidationIssue) =>
    path === "/" || issue.path === path || issue.path.startsWith(`${path}/`);
  const hasMessage = (issue: ValidationIssue) =>
    message === undefined || issue.message.includes(message);
  const match = issues.some((issue) => onPath(issue) && hasMessage(issue));
  assert.ok(
    match,
    `expected an issue at ${path}${message ? ` containing "${message}"` : ""}, got: ${JSON.stringify(issues, null, 2)}`
  );
}

describe("valid cases", () => {
  test("the neutral base case is valid", () => {
    assertValid(baseCase());
  });

  test("predefined, teacher and student sources share one schema", () => {
    const teacher: any = baseCase();
    teacher.metadata.creationSource = "teacher";
    teacher.metadata.createdBy = "teacher-role-course";

    const student: any = baseCase();
    student.metadata.creationSource = "student";
    student.metadata.department = "GP";
    delete student.metadata.createdBy;

    for (const doc of [baseCase(), teacher, student]) assertValid(doc);
  });

  test("every department is valid, specialist with a specialty", () => {
    for (const department of ["ER", "GP"]) {
      const doc: any = baseCase();
      doc.metadata.department = department;
      assertValid(doc);
    }
    const specialist: any = baseCase();
    specialist.metadata.department = "specialist";
    specialist.metadata.specialty = "any-specialty";
    assertValid(specialist);
  });

  test("several personalities can share one set of facts", () => {
    const doc: any = baseCase();
    const third = structuredClone(doc.personalities[0]);
    third.id = "persona-3";
    third.type = "another_style";
    doc.personalities.push(third);
    assertValid(doc);
    assert.equal(doc.medical.facts.length, baseCase().medical.facts.length);
  });

  test("personality types are free-form tags", () => {
    for (const type of ["sarcastic", "overly_polite", "matter-of-fact", "x-hostile", "ab"]) {
      const doc: any = baseCase();
      doc.personalities[0].type = type;
      assertValid(doc);
    }
  });

  test("reaction triggers are free-form tags", () => {
    const doc: any = baseCase();
    doc.personalities[0].behaviour.typicalReactions[0].trigger = "interrupts_student";
    assertValid(doc);
  });

  test("team-specific data under extensions is accepted", () => {
    const doc: any = baseCase();
    doc.extensions = { courseCode: "MED-101", tags: ["alpha"] };
    assertValid(doc);
  });

  test("generation provenance is accepted, both complete and partial", () => {
    const full: any = baseCase();
    full.metadata.creationSource = "student";
    full.metadata.generation = {
      requested: { department: "GP", personalityType: "sarcastic", difficulty: 7 },
      generator: "test-generator",
      generatedAt: "2026-11-28T12:00:00Z",
      seed: "seed-1",
    };
    assertValid(full);

    const partial: any = baseCase();
    partial.metadata.generation = {};
    assertValid(partial);
  });

  test("approved status is valid once every medical block is approved", () => {
    const doc: any = baseCase();
    doc.metadata.medicalReview = { status: "approved", reviewedBy: "reviewer-role" };
    doc.medical.clinicalAssessment.reviewStatus = "approved";
    for (const f of doc.medical.facts) f.reviewStatus = "approved";
    assertValid(doc);
  });

  test("a child voice is valid", () => {
    const doc: any = baseCase();
    doc.profile.age = 8;
    doc.personalities.forEach((p: any) => (p.voice.profile.ageImpression = "child"));
    assertValid(doc);
  });
});

describe("invalid cases: schema level", () => {
  test("rejects a non-object root", () => {
    assert.equal(validatePatientCase(null).ok, false);
    assert.equal(validatePatientCase("patient").ok, false);
    assert.equal(validatePatientCase([]).ok, false);
  });

  test("rejects an unknown top-level property", () => {
    const doc: any = baseCase();
    doc.surprise = true;
    assertInvalid(doc, "/", "additional properties");
  });

  test("rejects an unsupported schema version", () => {
    const doc: any = baseCase();
    doc.schemaVersion = "2.0.0";
    assertInvalid(doc, "/schemaVersion");
  });

  test("rejects an unknown property inside a fact", () => {
    const doc: any = baseCase();
    fact(doc, "fact-a").points = 15;
    assertInvalid(doc, "/medical/facts/0", "additional properties");
  });

  test("a personality override cannot change ground truth", () => {
    const doc: any = baseCase();
    doc.personalities[1].disclosureOverrides[0].groundTruth = {
      finding: "absent",
      description: "Changed for this personality",
    };
    assertInvalid(doc, "/personalities/1/disclosureOverrides/0", "additional properties");
  });

  test("rejects a fact id that is not a lowercase slug", () => {
    const doc: any = baseCase();
    doc.medical.facts[0].id = "Fact A";
    assertInvalid(doc, "/medical/facts/0/id", "pattern");
  });

  test("rejects an age outside 0-120", () => {
    const doc: any = baseCase();
    doc.profile.age = 150;
    assertInvalid(doc, "/profile/age");
  });

  test("rejects difficulty outside 1-10", () => {
    for (const difficulty of [0, 11]) {
      const doc: any = baseCase();
      doc.difficulty = difficulty;
      assertInvalid(doc, "/difficulty");
    }
  });

  test("rejects a personality tag that is malformed", () => {
    for (const type of ["Has Space", "UPPER", "a", "x".repeat(41)]) {
      const doc: any = baseCase();
      doc.personalities[0].type = type;
      assertInvalid(doc, "/personalities/0/type");
    }
  });

  test("rejects a reaction trigger that is malformed", () => {
    const doc: any = baseCase();
    doc.personalities[0].behaviour.typicalReactions[0].trigger = "Bad Trigger";
    assertInvalid(doc, "/personalities/0/behaviour/typicalReactions/0/trigger");
  });

  test("rejects an unknown age impression for a voice", () => {
    const doc: any = baseCase();
    doc.personalities[0].voice.profile.ageImpression = "elderly";
    assertInvalid(doc, "/personalities/0/voice/profile/ageImpression");
  });

  test("rejects a creation source outside the three modes", () => {
    const doc: any = baseCase();
    doc.metadata.creationSource = "ai";
    assertInvalid(doc, "/metadata/creationSource");
  });

  test("rejects a department outside ER, GP, specialist", () => {
    const doc: any = baseCase();
    doc.metadata.department = "CARDIOLOGY";
    assertInvalid(doc, "/metadata/department");
  });

  test("requires a specialty when the department is specialist", () => {
    const doc: any = baseCase();
    doc.metadata.department = "specialist";
    assertInvalid(doc, "/metadata", "specialty");
  });

  test("rejects a timestamp without a timezone", () => {
    const doc: any = baseCase();
    doc.metadata.createdAt = "2026-11-28 09:00:00";
    assertInvalid(doc, "/metadata/createdAt");
  });

  test("rejects a revision below 1", () => {
    const doc: any = baseCase();
    doc.metadata.revision = 0;
    assertInvalid(doc, "/metadata/revision");
  });

  test("rejects invalid generation provenance", () => {
    const badDifficulty: any = baseCase();
    badDifficulty.metadata.generation = { requested: { difficulty: 11 } };
    assertInvalid(badDifficulty, "/metadata/generation/requested/difficulty");

    const badDepartment: any = baseCase();
    badDepartment.metadata.generation = { requested: { department: "ICU" } };
    assertInvalid(badDepartment, "/metadata/generation/requested/department");

    const unknownKey: any = baseCase();
    unknownKey.metadata.generation = { prompt: "free text is not provenance" };
    assertInvalid(unknownKey, "/metadata/generation", "additional properties");
  });

  test("rejects an empty personalities list", () => {
    const doc: any = baseCase();
    doc.personalities = [];
    assertInvalid(doc, "/personalities");
  });

  test("rejects a missing clinical assessment", () => {
    const doc: any = baseCase();
    delete doc.medical.clinicalAssessment;
    assertInvalid(doc, "/medical");
  });

  test("rejects a fact without ground truth", () => {
    const doc: any = baseCase();
    delete fact(doc, "fact-b").groundTruth;
    assertInvalid(doc, "/medical/facts/1", "groundTruth");
  });

  test("rejects a fact without an awareness value", () => {
    const doc: any = baseCase();
    delete fact(doc, "fact-b").awareness;
    assertInvalid(doc, "/medical/facts/1", "awareness");
  });

  test("rejects a fact without a review status", () => {
    const doc: any = baseCase();
    delete fact(doc, "fact-a").reviewStatus;
    assertInvalid(doc, "/medical/facts/0", "reviewStatus");
  });

  test("requires a chief complaint fact", () => {
    const doc: any = baseCase();
    fact(doc, "fact-a").category = "symptom";
    assertInvalid(doc, "/medical/facts");
  });

  test("a fact the patient knows needs a lay answer", () => {
    const doc: any = baseCase();
    delete fact(doc, "fact-b").layPhrasing.answer;
    assertInvalid(doc, "/medical/facts", "answer");
  });

  test("a fact the patient does not know needs an unknown answer", () => {
    const doc: any = baseCase();
    delete fact(doc, "fact-c").layPhrasing.unknownAnswer;
    assertInvalid(doc, "/medical/facts", "unknownAnswer");
  });

  test("when_asked requires topics", () => {
    const doc: any = baseCase();
    delete fact(doc, "fact-b").disclosure.topics;
    assertInvalid(doc, "/medical/facts", "topics");
  });

  test("when_pressed requires minProbes", () => {
    const doc: any = baseCase();
    delete doc.personalities[1].disclosureOverrides[0].disclosure.minProbes;
    assertInvalid(doc, "/personalities/1/disclosureOverrides/0/disclosure", "minProbes");
  });

  test("minProbes is forbidden outside when_pressed", () => {
    const doc: any = baseCase();
    fact(doc, "fact-b").disclosure.minProbes = 2;
    assertInvalid(doc, "/medical/facts");
  });

  test("rejects a reviewStatus outside the allowed set", () => {
    const doc: any = baseCase();
    fact(doc, "fact-a").reviewStatus = "validated";
    assertInvalid(doc, "/medical/facts/0/reviewStatus");
  });

  test("rejects duplicate essential fact ids", () => {
    const doc: any = baseCase();
    doc.medical.clinicalAssessment.essentialFactIds.push("fact-a");
    assertInvalid(doc, "/medical/clinicalAssessment/essentialFactIds");
  });

  test("rejects an unknown learning objective area", () => {
    const doc: any = baseCase();
    doc.learningObjectives[0].area = "empathy";
    assertInvalid(doc, "/learningObjectives/0/area");
  });

  test("rejects vitals outside physiological bounds", () => {
    const doc: any = baseCase();
    doc.studentBrief.vitals = { spo2: 120 };
    assertInvalid(doc, "/studentBrief/vitals/spo2");
  });
});

describe("invalid cases: cross-field rules", () => {
  test("rejects duplicate fact ids", () => {
    const doc: any = baseCase();
    doc.medical.facts[1].id = "fact-a";
    assertInvalid(doc, "/medical/facts/1/id", "Duplicate id");
  });

  test("rejects duplicate personality ids", () => {
    const doc: any = baseCase();
    doc.personalities[1].id = "persona-1";
    assertInvalid(doc, "/personalities/1/id", "Duplicate id");
  });

  test("rejects duplicate learning objective ids", () => {
    const doc: any = baseCase();
    doc.learningObjectives.push(structuredClone(doc.learningObjectives[0]));
    assertInvalid(doc, "/learningObjectives/1/id", "Duplicate id");
  });

  test("rejects a default personality that does not exist", () => {
    const doc: any = baseCase();
    doc.defaultPersonalityId = "nobody";
    assertInvalid(doc, "/defaultPersonalityId", "No personality");
  });

  test("rejects an essential fact id that does not exist", () => {
    const doc: any = baseCase();
    doc.medical.clinicalAssessment.essentialFactIds[0] = "missing-fact";
    assertInvalid(doc, "/medical/clinicalAssessment/essentialFactIds/0", "Unknown fact id");
  });

  test("rejects a red flag that points to a missing fact", () => {
    const doc: any = baseCase();
    doc.medical.clinicalAssessment.redFlags[0].factId = "missing-fact";
    assertInvalid(doc, "/medical/clinicalAssessment/redFlags/0/factId", "Unknown fact id");
  });

  test("rejects an override for a fact that does not exist", () => {
    const doc: any = baseCase();
    doc.personalities[1].disclosureOverrides[0].factId = "missing-fact";
    assertInvalid(doc, "/personalities/1/disclosureOverrides/0/factId", "Unknown fact id");
  });

  test("rejects two overrides for the same fact in one personality", () => {
    const doc: any = baseCase();
    doc.personalities[1].disclosureOverrides.push(
      structuredClone(doc.personalities[1].disclosureOverrides[0])
    );
    assertInvalid(doc, "/personalities/1/disclosureOverrides/1/factId", "Duplicate override");
  });

  test("rejects a fact that depends on itself", () => {
    const doc: any = baseCase();
    fact(doc, "fact-b").disclosure.afterFactIds = ["fact-b"];
    assertInvalid(doc, "/medical/facts", "cannot depend on itself");
  });

  test("rejects a prerequisite that does not exist", () => {
    const doc: any = baseCase();
    fact(doc, "fact-b").disclosure.afterFactIds = ["missing-fact"];
    assertInvalid(doc, "/medical/facts", "Unknown fact id");
  });

  test("rejects a prerequisite cycle, because the facts could never be revealed", () => {
    const doc: any = baseCase();
    fact(doc, "fact-b").disclosure.afterFactIds = ["fact-c"];
    fact(doc, "fact-c").disclosure.afterFactIds = ["fact-b"];
    // persona-1 has no overrides, so the base cycle applies to it.
    assertInvalid(doc, "/personalities/0", "Prerequisite cycle");
  });

  test("a cycle created only by an override is reported for that personality alone", () => {
    const doc: any = baseCase();
    fact(doc, "fact-c").disclosure.afterFactIds = ["fact-b"];
    // persona-2 overrides fact-b to depend on fact-c: a cycle for persona-2 only.
    doc.personalities[1].disclosureOverrides[0].disclosure.afterFactIds = ["fact-c"];

    const issues = issuesOf(doc);
    assert.ok(issues.some((i) => i.path === "/personalities/1" && i.message.includes("Prerequisite cycle")));
    assert.ok(!issues.some((i) => i.path === "/personalities/0"));
  });

  test("approved metadata requires every medical block to be approved", () => {
    const doc: any = baseCase();
    doc.metadata.medicalReview = { status: "approved" };
    assertInvalid(doc, "/medical/facts/0/reviewStatus", "Metadata is approved");
    assertInvalid(doc, "/medical/clinicalAssessment/reviewStatus", "Metadata is approved");
  });
});

describe("enum constants match the JSON Schema (drift guard)", () => {
  const defs = schema.$defs;
  const pairs: [string, readonly string[], string[]][] = [
    ["CREATION_SOURCES", constants.CREATION_SOURCES, defs.metadata.properties.creationSource.enum],
    ["DEPARTMENTS", constants.DEPARTMENTS, defs.metadata.properties.department.enum],
    ["REVIEW_STATUSES", constants.REVIEW_STATUSES, defs.reviewStatus.enum],
    ["EMOTIONS", constants.EMOTIONS, defs.emotion.enum],
    ["FACT_CATEGORIES", constants.FACT_CATEGORIES, defs.fact.properties.category.enum],
    ["DISCLOSURE_STRATEGIES", constants.DISCLOSURE_STRATEGIES, defs.disclosure.properties.strategy.enum],
    ["AWARENESS", constants.AWARENESS, defs.fact.properties.awareness.enum],
    ["FINDINGS", constants.FINDINGS, defs.fact.properties.groundTruth.properties.finding.enum],
    ["LEARNING_AREAS", constants.LEARNING_AREAS, defs.learningObjective.properties.area.enum],
    ["URGENCIES", constants.URGENCIES, defs.clinicalAssessment.properties.correctNextStep.properties.urgency.enum],
    [
      "AUDIBLE_CUES",
      constants.AUDIBLE_CUES,
      defs.personality.properties.voice.properties.emotionalExpression.properties.audibleCues.items.enum,
    ],
  ];

  pairs.push(
    ["AGE_GROUPS", constants.AGE_GROUPS, defs.ageGroup.enum],
    ["INTERVIEWEE_RELATIONSHIPS", constants.INTERVIEWEE_RELATIONSHIPS, defs.intervieweeRelationship.enum],
    ["INTERVIEWEE_KNOWLEDGE", constants.INTERVIEWEE_KNOWLEDGE, defs.intervieweeKnowledge.enum],
  );

  for (const [name, tsValues, schemaValues] of pairs) {
    test(name, () => {
      assert.deepEqual([...tsValues].sort(), [...schemaValues].sort());
    });
  }
});
