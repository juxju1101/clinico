/* eslint-disable @typescript-eslint/no-explicit-any -- tests deliberately mutate arbitrary JSON to build invalid cases */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  canonicalJson,
  computeMedicalDigest,
  loadPatientCase,
} from "../../src/modules/patient-case/load";
import { baseCase } from "../helpers/case-factory";

/** Recursively reverses object key order, to prove the digest ignores key order. */
function reverseKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(reverseKeys);
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(record)
        .reverse()
        .map((key) => [key, reverseKeys(record[key])])
    );
  }
  return value;
}

describe("loadPatientCase", () => {
  test("returns a deeply frozen case", () => {
    const result = loadPatientCase(baseCase());
    assert.ok(result.ok);
    const pc: any = result.patientCase;
    assert.ok(Object.isFrozen(pc.medical));
    assert.ok(Object.isFrozen(pc.medical.facts));
    assert.ok(Object.isFrozen(pc.medical.facts[0]));
    assert.ok(Object.isFrozen(pc.medical.facts[0].groundTruth));
    assert.ok(Object.isFrozen(pc.personalities[1].disclosureOverrides[0].disclosure));
  });

  test("writes to medical facts are refused and leave the facts unchanged", () => {
    const result = loadPatientCase(baseCase());
    assert.ok(result.ok);
    const pc: any = result.patientCase;

    assert.equal(Reflect.set(pc.medical.facts[0].groundTruth, "description", "tampered"), false);
    assert.equal(Reflect.deleteProperty(pc.medical.facts[0], "id"), false);
    assert.throws(() => pc.medical.facts.push({}), TypeError);

    assert.equal(pc.medical.facts[0].id, "fact-a");
    assert.equal(pc.medical.facts[0].groundTruth.description, "Synthetic finding A.");
    assert.equal(pc.medical.facts.length, 3);
  });

  test("the caller's input is neither frozen nor modified", () => {
    const input: any = baseCase();
    const result = loadPatientCase(input);
    assert.ok(result.ok);
    assert.equal(Object.isFrozen(input.medical.facts[0]), false);
    input.medical.facts[0].groundTruth.description = "changed later";
    assert.equal(
      (result.patientCase as any).medical.facts[0].groundTruth.description,
      "Synthetic finding A.",
      "the loaded copy is independent of the input"
    );
  });

  test("an invalid case returns issues and no patient case", () => {
    const doc: any = baseCase();
    doc.difficulty = 99;
    const result = loadPatientCase(doc);
    assert.equal(result.ok, false);
    assert.ok(!("patientCase" in result));
  });
});

describe("medical digest", () => {
  test("loadPatientCase returns the digest of the medical block", () => {
    const result = loadPatientCase(baseCase());
    assert.ok(result.ok);
    assert.equal(result.medicalDigest, computeMedicalDigest(baseCase()));
    assert.match(result.medicalDigest, /^[0-9a-f]{64}$/);
  });

  test("is stable under key order", () => {
    assert.equal(
      computeMedicalDigest(reverseKeys(baseCase()) as { medical: unknown }),
      computeMedicalDigest(baseCase())
    );
    assert.equal(canonicalJson(reverseKeys(baseCase())), canonicalJson(baseCase()));
  });

  test("changes when any medical fact changes", () => {
    const changed: any = baseCase();
    changed.medical.facts[1].groundTruth.description = "Synthetic denial B, altered.";
    assert.notEqual(computeMedicalDigest(changed), computeMedicalDigest(baseCase()));
  });

  test("does not change when only non-medical sections change", () => {
    const before = computeMedicalDigest(baseCase());

    const personalities: any = baseCase();
    personalities.personalities[0].label = "A different label";
    personalities.personalities[0].openingLine = "A different opening line.";
    assert.equal(computeMedicalDigest(personalities), before);

    const brief: any = baseCase();
    brief.studentBrief.setting = "A different setting";
    assert.equal(computeMedicalDigest(brief), before);

    const profile: any = baseCase();
    profile.profile.occupation = "Someone else";
    assert.equal(computeMedicalDigest(profile), before);

    const meta: any = baseCase();
    meta.metadata.revision = 2;
    assert.equal(computeMedicalDigest(meta), before);
  });
});
