/* eslint-disable @typescript-eslint/no-explicit-any -- tests walk raw JSON Schema trees */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { convertWithReport, toGeminiSchema } from "../../src/modules/llm/schema";
import { patientCaseResponseSchema } from "../../src/modules/patient-generation/response-schema";

const FORBIDDEN = ["$ref", "$defs", "allOf", "if", "then", "else", "not", "additionalProperties", "uniqueItems", "contains", "minContains", "const", "pattern", "format", "$schema", "$id"];

/**
 * Visits keyword positions only. Property names under `properties` are data,
 * not keywords, so a property called "$schema" is not flagged.
 */
function walk(node: any, visit: (key: string, value: any, parent: any) => void) {
  if (Array.isArray(node)) return node.forEach((n) => walk(n, visit));
  if (node && typeof node === "object") {
    for (const [key, value] of Object.entries(node)) {
      if (key === "properties" && value && typeof value === "object") {
        for (const child of Object.values(value as object)) walk(child, visit);
        continue;
      }
      visit(key, value, node);
      if (key !== "required" && key !== "enum") walk(value, visit);
    }
  }
}

describe("Gemini schema conversion", () => {
  test("the real patient-case schema converts with no unsupported keyword left anywhere", () => {
    const converted = toGeminiSchema(patientCaseResponseSchema());
    const found: string[] = [];
    walk(converted, (key) => {
      if (FORBIDDEN.includes(key)) found.push(key);
    });
    assert.deepEqual([...new Set(found)], []);
  });

  test("every enum carries an explicit type, as Gemini requires", () => {
    const converted = toGeminiSchema(patientCaseResponseSchema());
    walk(converted, (key, value, parent) => {
      if (key === "enum") assert.ok(parent.type !== undefined || parent.anyOf !== undefined, `untyped enum: ${JSON.stringify(value).slice(0, 80)}`);
    });
  });

  test("references are inlined, so the converted schema is self-contained", () => {
    const converted = toGeminiSchema(patientCaseResponseSchema());
    assert.ok(JSON.stringify(converted).includes('"clinicalAssessment"'), "the clinicalAssessment block is present after inlining");
    assert.ok(!JSON.stringify(converted).includes('"$ref"'), "no reference is left unresolved");
  });

  test("conditionals are dropped and reported, not rewritten into anyOf branches", () => {
    const report = convertWithReport(patientCaseResponseSchema());
    const keywords = new Set(report.dropped.map((d) => d.keyword));
    assert.ok(keywords.has("allOf") && keywords.has("if"), "the minProbes / topics / specialist conditionals are reported");
    let strategyBranches = 0;
    walk(report.schema, (key, value) => {
      if (key === "anyOf") for (const b of value) if (b?.properties?.strategy) strategyBranches++;
    });
    assert.equal(strategyBranches, 0, "no branch copies of the disclosure object");
  });

  test("descriptions are stripped by default and kept on request", () => {
    let stripped = 0;
    let kept = 0;
    walk(toGeminiSchema(patientCaseResponseSchema()), (key) => key === "description" && stripped++);
    walk(toGeminiSchema(patientCaseResponseSchema(), { keepDescriptions: true }), (key) => key === "description" && kept++);
    assert.equal(stripped, 0);
    assert.ok(kept > 0);
  });

  test("a top-level conditional is dropped and reported", () => {
    const report = convertWithReport({
      type: "object",
      properties: { a: { type: "string" } },
      if: { properties: { a: { const: "x" } } },
      then: { required: ["a"] },
    });
    assert.ok(report.dropped.some((d) => d.keyword === "if"));
    assert.equal((report.schema as any).anyOf, undefined);
  });

  test("a constant becomes a one-value enum", () => {
    assert.deepEqual(toGeminiSchema({ type: "string", const: "1.0.0" }), { type: "string", enum: ["1.0.0"] });
  });

  test("a union of types becomes anyOf", () => {
    const out = toGeminiSchema({ type: ["string", "number"] }) as any;
    assert.deepEqual(out.anyOf, [{ type: "string" }, { type: "number" }]);
  });

  test("required keys that are not declared are removed", () => {
    const out = toGeminiSchema({ type: "object", properties: { a: { type: "string" } }, required: ["a", "ghost"] }) as any;
    assert.deepEqual(out.required, ["a"]);
  });

  test("a numeric enum keeps numeric values", () => {
    const out = toGeminiSchema({ enum: [1, 2, 3] }) as any;
    assert.equal(out.type, "number");
  });

  test("a $ref loop fails loudly instead of recursing forever", () => {
    const cyclic = { $defs: { a: { $ref: "#/$defs/a" } }, $ref: "#/$defs/a" };
    assert.throws(() => toGeminiSchema(cyclic), /too deep|cyclic/);
  });
});
