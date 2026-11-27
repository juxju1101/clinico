import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { validatePatientCase } from "../../src/modules/patient-case/validate";

// Fixtures are discovered from disk. Adding a JSON file adds a test with no code change.
const FIXTURES = resolve(__dirname, "../fixtures/patient-case");
const VALID_DIR = join(FIXTURES, "valid");
const INVALID_DIR = join(FIXTURES, "invalid");

const jsonFiles = (dir: string) =>
  readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort();
const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));

describe("valid fixtures", () => {
  const files = jsonFiles(VALID_DIR);
  const docs = files.map((file) => readJson(join(VALID_DIR, file)));

  test("at least four valid fixtures exist", () => {
    assert.ok(files.length >= 4, `found ${files.length}`);
  });

  for (const file of files) {
    test(`${file} validates and is marked illustrative`, () => {
      const doc = readJson(join(VALID_DIR, file));
      const result = validatePatientCase(doc);
      assert.equal(
        result.ok,
        true,
        `${file}: ${JSON.stringify(result.ok ? [] : result.issues, null, 2)}`
      );
      assert.equal(doc.metadata.medicalReview.status, "illustrative");
    });
  }

  test("fixtures cover different departments, sources and personality types", () => {
    assert.ok(new Set(docs.map((d) => d.metadata.department)).size >= 3);
    assert.ok(new Set(docs.map((d) => d.metadata.creationSource)).size >= 3);
    assert.ok(
      new Set(docs.flatMap((d) => d.personalities.map((p: { type: string }) => p.type))).size >= 4
    );
  });
});

describe("invalid fixtures", () => {
  for (const file of jsonFiles(INVALID_DIR)) {
    test(`${file} is rejected at its expected path`, () => {
      const { expectPath, document } = readJson(join(INVALID_DIR, file));
      const result = validatePatientCase(document);
      assert.equal(result.ok, false, `${file} unexpectedly validated`);
      const issues = result.ok ? [] : result.issues;
      assert.ok(
        issues.some((i) => i.path === expectPath || i.path.startsWith(`${expectPath}/`)),
        `expected an issue at ${expectPath}, got: ${JSON.stringify(issues)}`
      );
    });
  }
});
