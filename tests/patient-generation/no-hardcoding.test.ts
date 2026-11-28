/* eslint-disable @typescript-eslint/no-explicit-any -- tests and fixtures deliberately build and mutate arbitrary JSON */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

// The generator must depend on no particular patient. Scan its source and CLI
// for any string taken from a fixture, and for any reference to fixtures.

const ROOT = resolve(__dirname, "../..");
const FIXTURES = join(ROOT, "tests/fixtures/patient-case/valid");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : name.endsWith(".ts") ? [path] : [];
  });
}

const generatorSource = [
  ...walk(join(ROOT, "src/modules/patient-generation")),
  join(ROOT, "scripts/patient-generator.ts"),
].filter((p) => {
  try {
    readFileSync(p);
    return true;
  } catch {
    return false;
  }
});

const fixtureTokens = readdirSync(FIXTURES)
  .filter((n) => n.endsWith(".json"))
  .map((n) => JSON.parse(readFileSync(join(FIXTURES, n), "utf8")))
  .flatMap((doc: any) => [
    doc.profile.name,
    doc.metadata.id,
    doc.metadata.title,
    doc.medical.clinicalAssessment.expectedDiagnosis,
    ...doc.medical.facts.map((f: any) => f.id),
    ...doc.personalities.map((p: any) => p.id),
  ])
  .filter((t: string) => t.length >= 6);

describe("generator independence from particular patients", () => {
  test("generator source contains no string taken from a fixture", () => {
    const corpus = generatorSource.map((p) => readFileSync(p, "utf8")).join("\n");
    const leaks = fixtureTokens.filter((t) => corpus.includes(t));
    assert.deepEqual(leaks, []);
  });

  test("generator source never reads the fixtures, examples or the legacy seed", () => {
    const offenders = generatorSource.filter((p) =>
      /tests[\\/]fixtures|examples[\\/]|db[\\/]seed/.test(readFileSync(p, "utf8"))
    );
    assert.deepEqual(offenders, []);
  });

  test("generator source does not depend on the legacy database layer", () => {
    const offenders = generatorSource.filter((p) => /from ["'].*\/db\//.test(readFileSync(p, "utf8")));
    assert.deepEqual(offenders, []);
  });
});
