/* eslint-disable @typescript-eslint/no-explicit-any -- tests and fixtures deliberately build and mutate arbitrary JSON */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { checkDifficulty, measureDifficulty, DIFFICULTY_TOLERANCE } from "../../src/modules/patient-generation/difficulty";
import { baseCase } from "../helpers/case-factory";
import { withInterviewee } from "../helpers/mock-llm";
import { loadFixture } from "../helpers/fixtures";

const mutate = (edit: (d: any) => void) => {
  const d: any = baseCase();
  edit(d);
  return d;
};

describe("structural difficulty", () => {
  test("a single cooperative fact scores at the bottom of the scale", () => {
    const doc = mutate((d) => {
      d.medical.facts = [d.medical.facts[0]];
      d.medical.clinicalAssessment.essentialFactIds = ["fact-a"];
      d.medical.clinicalAssessment.redFlags = [];
      d.personalities = [d.personalities[0]];
      d.personalities[0].behaviour.disclosureWillingness = "forthcoming";
    });
    assert.ok(measureDifficulty(doc).score <= 2, `score ${measureDifficulty(doc).score}`);
  });

  test("hiding and guarding raise the score", () => {
    const open = mutate((d) => {
      d.personalities.forEach((p: any) => (p.behaviour.disclosureWillingness = "forthcoming"));
      d.medical.facts.forEach((f: any) => (f.disclosure = { strategy: "volunteer" }));
    });
    const guarded = mutate((d) => {
      d.personalities.forEach((p: any) => (p.behaviour.disclosureWillingness = "guarded"));
      d.medical.facts.forEach((f: any) => (f.disclosure = { strategy: "explicit_only", topics: ["x_topic"] }));
    });
    assert.ok(measureDifficulty(guarded).score > measureDifficulty(open).score + 2);
  });

  test("prerequisites and interviewee answers also count", () => {
    const plain = measureDifficulty(baseCase()).score;
    const chained = mutate((d) => {
      d.medical.facts[2].disclosure.afterFactIds = ["fact-b"];
      d.medical.facts[1].disclosure.afterFactIds = ["fact-a"];
    });
    assert.ok(measureDifficulty(chained).score > plain);
    const caregiver: any = baseCase();
    withInterviewee(caregiver, "parent", "observed");
    assert.ok(measureDifficulty(caregiver).score > plain);
  });

  test("age and personality type do not change the score", () => {
    const a = mutate((d) => {
      d.profile.age = 3;
      d.personalities[0].type = "anxious";
    });
    const b = mutate((d) => {
      d.profile.age = 80;
      d.personalities[0].type = "reserved";
      d.personalities[0].label = "Completely different";
    });
    assert.equal(measureDifficulty(a).score, measureDifficulty(b).score);
  });

  test("every component is between 0 and 1", () => {
    const { components } = measureDifficulty(loadFixture("chest-tightness-acs.json"));
    for (const [name, value] of Object.entries(components)) {
      assert.ok(value >= 0 && value <= 1, `${name}=${value}`);
    }
  });

  test("score stays within 1 to 10", () => {
    const { score } = measureDifficulty(mutate((d) => (d.medical.facts[0].disclosure = { strategy: "volunteer" })));
    assert.ok(score >= 1 && score <= 10);
  });
});

describe("checking requested difficulty", () => {
  test("a case within tolerance passes", () => {
    const score = measureDifficulty(baseCase()).score;
    assert.deepEqual(checkDifficulty(baseCase(), Math.round(score)), []);
  });

  test("a case far from the requested difficulty is reported", () => {
    const issues = checkDifficulty(baseCase(), 10);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].path, "/difficulty");
    assert.ok(issues[0].message.includes(`±${DIFFICULTY_TOLERANCE}`));
  });

  test("the tolerance is configurable", () => {
    const score = measureDifficulty(baseCase()).score;
    assert.equal(checkDifficulty(baseCase(), score + 1, 0).length, 1);
  });
});
