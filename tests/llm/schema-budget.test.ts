/* eslint-disable @typescript-eslint/no-explicit-any -- counts keys in a raw schema tree */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { toGeminiSchema } from "../../src/modules/llm/schema";
import { patientCaseResponseSchema } from "../../src/modules/patient-generation/response-schema";

// Gemini compiles the response schema into a decoding state machine and refuses
// schemas that are too large or too branched (HTTP 400 "too many states for
// serving"). A live call failed at 38,242 characters with 15 anyOf blocks.
// These limits keep the converted schema well below that. The mocked tests
// cannot detect this failure any other way.

const MAX_CHARS = 15_000;
const MAX_ANY_OF = 2;

/** Counts a schema keyword. Names inside `properties` are field names, not keywords, so they are skipped. */
export function countKey(node: any, key: string): number {
  if (Array.isArray(node)) return node.reduce((n, child) => n + countKey(child, key), 0);
  if (!node || typeof node !== "object") return 0;
  let total = 0;
  for (const [k, v] of Object.entries(node)) {
    if (k === "properties" && v && typeof v === "object") {
      for (const child of Object.values(v)) total += countKey(child, key);
      continue;
    }
    if (k === key) total++;
    total += countKey(v, key);
  }
  return total;
}

describe("converted schema budget for Gemini", () => {
  const converted = toGeminiSchema(patientCaseResponseSchema());

  test(`stays under ${MAX_CHARS} characters`, () => {
    const size = JSON.stringify(converted).length;
    assert.ok(size <= MAX_CHARS, `converted schema is ${size} characters`);
  });

  test(`has at most ${MAX_ANY_OF} anyOf blocks`, () => {
    const branches = countKey(converted, "anyOf");
    assert.ok(branches <= MAX_ANY_OF, `converted schema has ${branches} anyOf blocks`);
  });

  test("carries no description text", () => {
    assert.equal(countKey(converted, "description"), 0);
  });
});
