/* eslint-disable @typescript-eslint/no-explicit-any -- tests build arbitrary JSON */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { MIN_PROBES_DEFAULT, repairModelOutput, tagFix } from "../../src/modules/patient-generation/normalize";
import { validatePatientCase } from "../../src/modules/patient-case/validate";
import { baseCase } from "../helpers/case-factory";
import { withInterviewee } from "../helpers/mock-llm";

const pressed = (topics = ["symptom_beta"]) => ({ strategy: "when_pressed", topics });

describe("regression: the live difficulty-9 failure", () => {
  test("three when_pressed rules without minProbes are repaired and the case validates", () => {
    // Reproduces the live run: facts 1, 2 and 4 were when_pressed with no minProbes.
    const doc: any = baseCase();
    doc.medical.facts.push(structuredClone(doc.medical.facts[1]), structuredClone(doc.medical.facts[1]));
    doc.medical.facts[3].id = "fact-d";
    doc.medical.facts[4].id = "fact-e";
    for (const i of [1, 2, 4]) doc.medical.facts[i].disclosure = pressed();
    assert.equal(validatePatientCase(doc).ok, false, "the unrepaired case is invalid, as in the live run");

    const { value, repairs } = repairModelOutput(doc);
    assert.equal(validatePatientCase(value).ok, true);
    assert.deepEqual(
      repairs.map((r) => r.path),
      ["/medical/facts/1/disclosure/minProbes", "/medical/facts/2/disclosure/minProbes", "/medical/facts/4/disclosure/minProbes"]
    );
    for (const r of repairs) assert.equal(r.to, MIN_PROBES_DEFAULT);
  });
});

describe("disclosure repairs", () => {
  test("the documented default is 1", () => {
    assert.equal(MIN_PROBES_DEFAULT, 1);
  });

  test("minProbes is removed where the strategy forbids it, and reported", () => {
    const doc: any = baseCase();
    doc.medical.facts[1].disclosure.minProbes = 3;
    const { value, repairs } = repairModelOutput(doc) as any;
    assert.equal(value.medical.facts[1].disclosure.minProbes, undefined);
    assert.equal(repairs[0].action, "removed (not allowed when strategy is when_asked)");
    assert.equal(repairs[0].from, 3);
  });

  test("a numeric string minProbes becomes a number", () => {
    const doc: any = baseCase();
    doc.medical.facts[1].disclosure = { ...pressed(), minProbes: "2" };
    const { value } = repairModelOutput(doc) as any;
    assert.equal(value.medical.facts[1].disclosure.minProbes, 2);
  });

  test("an existing valid minProbes is left alone", () => {
    const doc: any = baseCase();
    doc.medical.facts[1].disclosure = { ...pressed(), minProbes: 3 };
    const { value, repairs } = repairModelOutput(doc) as any;
    assert.equal(value.medical.facts[1].disclosure.minProbes, 3);
    assert.deepEqual(repairs, []);
  });

  test("disclosure overrides on personalities are repaired the same way", () => {
    const doc: any = baseCase();
    delete doc.personalities[1].disclosureOverrides[0].disclosure.minProbes;
    const { repairs } = repairModelOutput(doc);
    assert.deepEqual(repairs.map((r) => r.path), ["/personalities/1/disclosureOverrides/0/disclosure/minProbes"]);
  });

  test("missing topics are NOT invented: the validator still rejects the rule", () => {
    const doc: any = baseCase();
    doc.medical.facts[1].disclosure = { strategy: "when_pressed" };
    const { value } = repairModelOutput(doc) as any;
    assert.equal(value.medical.facts[1].disclosure.topics, undefined);
    assert.equal(validatePatientCase(value).ok, false);
  });
});

describe("formatting repairs", () => {
  test("null values are removed and reported", () => {
    const doc: any = baseCase();
    doc.metadata.specialty = null;
    const { value, repairs } = repairModelOutput(doc) as any;
    assert.ok(!("specialty" in value.metadata));
    assert.deepEqual(repairs.map((r: { path: string }) => r.path), ["/metadata/specialty"]);
  });

  test("personality types and triggers are normalised to valid tags", () => {
    const doc: any = baseCase();
    doc.personalities[0].type = "Anxious and Talkative";
    doc.personalities[0].behaviour.typicalReactions[0].trigger = "Direct Question";
    const { value } = repairModelOutput(doc) as any;
    assert.equal(value.personalities[0].type, "anxious_and_talkative");
    assert.equal(value.personalities[0].behaviour.typicalReactions[0].trigger, "direct_question");
  });

  test("the interviewee's reaction triggers are normalised the same way", () => {
    const doc: any = baseCase();
    withInterviewee(doc, "parent");
    doc.interviewee.behaviour.typicalReactions[0].trigger = "Empathy Shown";
    const { value, repairs } = repairModelOutput(doc) as any;
    assert.equal(value.interviewee.behaviour.typicalReactions[0].trigger, "empathy_shown");
    assert.ok(repairs.some((r: any) => r.path === "/interviewee/behaviour/typicalReactions/0/trigger"));
  });

  test("missing intervieweeKnowledge is never filled in: it is left for the validator and a retry", () => {
    const doc: any = baseCase();
    withInterviewee(doc, "parent");
    delete doc.medical.facts[1].intervieweeKnowledge;
    const { value, repairs } = repairModelOutput(doc) as any;
    assert.equal(value.medical.facts[1].intervieweeKnowledge, undefined);
    assert.ok(!repairs.some((r: any) => String(r.path).includes("intervieweeKnowledge")));
    assert.equal(validatePatientCase(value).ok, false);
  });

  test("disclosure topics are normalised too, for facts and personality overrides (live failure)", () => {
    const doc: any = baseCase();
    doc.medical.facts[1].disclosure.topics = ["Fluid Intake", "symptom_beta"];
    doc.personalities[1].disclosureOverrides[0].disclosure.topics = ["Night-time Cough"];
    const { value } = repairModelOutput(doc) as any;
    assert.deepEqual(value.medical.facts[1].disclosure.topics, ["fluid_intake", "symptom_beta"]);
    assert.deepEqual(value.personalities[1].disclosureOverrides[0].disclosure.topics, ["nighttime_cough"]);
    assert.equal(validatePatientCase(value).ok, true);
  });

  test("an over-long trigger is shortened at a word boundary (live failure)", () => {
    const doc: any = baseCase();
    withInterviewee(doc, "parent");
    doc.interviewee.behaviour.typicalReactions[0].trigger = "student asks about how much the child has been drinking recently";
    const { value } = repairModelOutput(doc) as any;
    const fixed = value.interviewee.behaviour.typicalReactions[0].trigger;
    assert.ok(fixed.length <= 40, fixed);
    assert.match(fixed, /^[a-z][a-z0-9_-]{1,39}$/);
    assert.ok(!fixed.endsWith("_"));
    assert.equal(fixed, "student_asks_about_how_much_the_child");
  });

  test("repeated separators and punctuation are tidied", () => {
    assert.equal(tagFix("Student's  -- reassurance!", "^[a-z][a-z0-9_-]{1,39}$"), "students_reassurance");
    assert.equal(tagFix("Night-time Cough", "^[a-z][a-z0-9_]{1,59}$"), "nighttime_cough", "topic tags allow no hyphen");
    assert.equal(tagFix("Night-time Cough", "^[a-z][a-z0-9_-]{1,39}$"), "night-time_cough", "free tags keep the hyphen");
    assert.equal(tagFix("__shy__", "^[a-z][a-z0-9_-]{1,39}$"), "shy");
  });

  test("topic tags are normalised and de-duplicated", () => {
    const doc: any = baseCase();
    doc.medical.facts[0].topics = ["Chest Pain", "chest_pain"];
    const { value } = repairModelOutput(doc) as any;
    assert.deepEqual(value.medical.facts[0].topics, ["chest_pain"]);
  });

  test("blood pressure with units or spaces is reduced to systolic/diastolic", () => {
    for (const bp of ["164/96 mmHg", "164 / 96", "BP 164-96"]) {
      const doc: any = baseCase();
      doc.studentBrief.vitals = { bp };
      const { value } = repairModelOutput(doc) as any;
      assert.equal(value.studentBrief.vitals.bp, "164/96", bp);
    }
  });

  test("values with no safe mechanical fix are left for the validator", () => {
    const doc: any = baseCase();
    doc.personalities[0].type = "!!";
    doc.studentBrief.vitals = { bp: "high" };
    const { value, repairs } = repairModelOutput(doc) as any;
    assert.equal(value.personalities[0].type, "!!");
    assert.equal(value.studentBrief.vitals.bp, "high");
    assert.deepEqual(repairs, []);
    assert.equal(validatePatientCase(value).ok, false);
  });

  test("tagFix only returns a value when the result is a valid tag", () => {
    assert.equal(tagFix("Poor Historian", "^[a-z][a-z0-9_-]{1,39}$"), "poor_historian");
    assert.equal(tagFix("anxious", "^[a-z][a-z0-9_-]{1,39}$"), undefined, "already valid");
    assert.equal(tagFix("1234", "^[a-z][a-z0-9_-]{1,39}$"), undefined, "cannot start with a digit");
  });
});

describe("medical ground truth is never modified", () => {
  test("ids, findings, descriptions, awareness, lay phrasing and the fact list are unchanged", () => {
    const doc: any = baseCase();
    doc.medical.facts[1].disclosure = pressed();
    doc.personalities[0].type = "Anxious Patient";
    doc.metadata.specialty = null;
    const before = structuredClone(doc);
    const { value } = repairModelOutput(doc) as any;
    assert.equal(value.medical.facts.length, before.medical.facts.length);
    value.medical.facts.forEach((fact: any, i: number) => {
      const original = before.medical.facts[i];
      assert.equal(fact.id, original.id);
      assert.deepEqual(fact.groundTruth, original.groundTruth);
      assert.deepEqual(fact.layPhrasing, original.layPhrasing);
      assert.equal(fact.awareness, original.awareness);
      assert.equal(fact.category, original.category);
    });
    assert.deepEqual(value.medical.clinicalAssessment, before.medical.clinicalAssessment);
  });

  test("the caller's object is not mutated", () => {
    const doc: any = baseCase();
    doc.medical.facts[1].disclosure = pressed();
    const snapshot = JSON.stringify(doc);
    repairModelOutput(doc);
    assert.equal(JSON.stringify(doc), snapshot);
  });

  test("repair is idempotent: a second pass changes nothing", () => {
    const doc: any = baseCase();
    doc.medical.facts[1].disclosure = pressed();
    doc.personalities[0].type = "Anxious Patient";
    const once = repairModelOutput(doc);
    const twice = repairModelOutput(once.value);
    assert.deepEqual(twice.value, once.value);
    assert.deepEqual(twice.repairs, []);
  });

  test("a non-object input is returned unchanged", () => {
    assert.deepEqual(repairModelOutput("text"), { value: "text", repairs: [] });
  });

  test("unknown properties on strict schema objects are stripped and reported", () => {
    const doc: any = baseCase();
    doc.medical.clinicalAssessment.notes = "extra model field";
    doc.medical.facts[0].extraField = true;
    const { value, repairs } = repairModelOutput(doc) as any;
    assert.equal("notes" in value.medical.clinicalAssessment, false);
    assert.equal("extraField" in value.medical.facts[0], false);
    assert.equal(validatePatientCase(value).ok, true);
    assert.ok(repairs.some((r: any) => r.path === "/medical/clinicalAssessment/notes"));
    assert.ok(repairs.some((r: any) => r.path === "/medical/facts/0/extraField"));
  });

  test("duplicate essentialFactIds and already-valid duplicate topics are deduplicated", () => {
    const doc: any = baseCase();
    doc.medical.clinicalAssessment.essentialFactIds = ["fact-a", "fact-a"];
    doc.medical.facts[0].topics = ["chief_complaint", "chief_complaint"];
    const { value, repairs } = repairModelOutput(doc) as any;
    assert.deepEqual(value.medical.clinicalAssessment.essentialFactIds, ["fact-a"]);
    assert.deepEqual(value.medical.facts[0].topics, ["chief_complaint"]);
    assert.equal(validatePatientCase(value).ok, true);
    assert.ok(repairs.some((r: any) => r.path === "/medical/clinicalAssessment/essentialFactIds"));
  });

  test("preserves studentBrief.priorHistory cleanly and filters negative/empty entries", () => {
    const doc: any = baseCase();
    doc.studentBrief.priorHistory = [
      " Essential hypertension ",
      "No prior surgeries",
      "Essential hypertension",
      "Iron deficiency anemia",
    ];
    const { value, repairs } = repairModelOutput(doc) as any;
    assert.deepEqual(value.studentBrief.priorHistory, [
      "Essential hypertension",
      "Iron deficiency anemia",
    ]);
    assert.equal(validatePatientCase(value).ok, true);
    assert.ok(repairs.some((r: any) => r.path === "/studentBrief/priorHistory"));
  });

  test("derives studentBrief.priorHistory from positive past_medical_history facts when empty", () => {
    const doc: any = baseCase();
    doc.studentBrief.priorHistory = [];
    doc.medical.facts.push({
      id: "fact-pmh-neg",
      category: "past_medical_history",
      topics: ["pmh_neg"],
      groundTruth: { finding: "absent", description: "No diabetes" },
      awareness: "knows",
      layPhrasing: { answer: "No diabetes." },
      disclosure: { strategy: "when_asked", topics: ["pmh_neg"] },
      reviewStatus: "illustrative",
    });
    const { value } = repairModelOutput(doc) as any;
    assert.deepEqual(value.studentBrief.priorHistory, ["Synthetic history C."]);
    assert.equal(validatePatientCase(value).ok, true);
  });

  test("repairModelOutput deduplicates duplicate facts and rewires assessment references", () => {
    const doc: any = baseCase();
    const dup = structuredClone(doc.medical.facts[1]);
    dup.id = "fact-b-dup";
    dup.topics = ["extra_topic"];
    doc.medical.facts.push(dup);
    doc.medical.clinicalAssessment.essentialFactIds.push("fact-b-dup");
    doc.medical.clinicalAssessment.redFlags.push({
      factId: "fact-b-dup",
      rationale: "Duplicate red flag",
    });

    const { value } = repairModelOutput(doc) as any;
    assert.equal(value.medical.facts.length, 3);
    assert.ok(value.medical.facts[1].topics.includes("extra_topic"));
    assert.deepEqual(value.medical.clinicalAssessment.essentialFactIds, ["fact-a", "fact-b"]);
    assert.equal(value.medical.clinicalAssessment.redFlags.length, 1);
    assert.equal(value.medical.clinicalAssessment.redFlags[0].factId, "fact-b");
    assert.equal(validatePatientCase(value).ok, true);
  });
});
