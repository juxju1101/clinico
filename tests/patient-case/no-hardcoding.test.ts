/* eslint-disable @typescript-eslint/no-explicit-any -- tests deliberately mutate arbitrary JSON to build invalid cases */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

// Guards the rule that the patient-case contract depends on no particular patient.
// The leak scan covers the contract surface (src/modules/patient-case, scripts/,
// and the schema). Legacy seed data in src/db/seed.ts is deliberately outside
// this scan; see docs/patient-case-schema.md section 10. New fixtures are
// covered automatically.

const ROOT = resolve(__dirname, "../..");
const FIXTURES = join(ROOT, "tests/fixtures/patient-case/valid");
const SCHEMA = join(ROOT, "schemas/patient-case/patient-case.v1.schema.json");

function walk(dir: string, exts: string[]): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return walk(path, exts);
    return exts.some((ext) => name.endsWith(ext)) ? [path] : [];
  });
}

/** The contract surface: the patient-case module and the CLI. */
const contractCode = [
  ...walk(join(ROOT, "src/modules/patient-case"), [".ts"]),
  ...walk(join(ROOT, "scripts"), [".ts"]),
];

/** Everything shipped in src/ and scripts/, for the rule about reading fixtures. */
const allSourceCode = [
  ...walk(join(ROOT, "src"), [".ts", ".tsx"]),
  ...walk(join(ROOT, "scripts"), [".ts"]),
];

const validFixtures = readdirSync(FIXTURES)
  .filter((name) => name.endsWith(".json"))
  .map((name) => JSON.parse(readFileSync(join(FIXTURES, name), "utf8")));

/** Patient-specific strings from each fixture: names, IDs, titles and diagnoses. */
function identifyingTokens(doc: any): string[] {
  return [
    doc.profile.name,
    doc.metadata.id,
    doc.metadata.title,
    doc.medical.clinicalAssessment.expectedDiagnosis,
    ...doc.medical.facts.map((f: any) => f.id),
    ...doc.personalities.map((p: any) => p.id),
    ...doc.learningObjectives.map((o: any) => o.id),
  ].filter((token: string) => token.length >= 6);
}

describe("no hardcoded patients", () => {
  test("fixtures exist to scan against", () => {
    assert.ok(validFixtures.length >= 4);
  });

  test("the contract code and the schema contain no fixture-specific identifiers", () => {
    const corpus = [
      ...contractCode.map((p) => readFileSync(p, "utf8")),
      readFileSync(SCHEMA, "utf8"),
    ].join("\n");
    const leaks = validFixtures
      .flatMap(identifyingTokens)
      .filter((token) => corpus.includes(token));
    assert.deepEqual(leaks, [], "fixture-specific strings leaked into the contract");
  });

  test("no source file under src/ or scripts/ reads the fixtures or examples", () => {
    const offenders = allSourceCode.filter((path) =>
      /tests[\\/]fixtures|examples[\\/]/.test(readFileSync(path, "utf8"))
    );
    assert.deepEqual(offenders, []);
  });
});
