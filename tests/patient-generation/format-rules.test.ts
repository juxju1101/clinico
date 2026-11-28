/* eslint-disable @typescript-eslint/no-explicit-any -- tests walk raw schema trees */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { FORMAT_RULES, patientCaseFormatRules } from "../../src/modules/patient-generation/format-rules";
import { convertWithReport } from "../../src/modules/llm/schema";
import { patientCaseResponseSchema } from "../../src/modules/patient-generation/response-schema";
import { PATIENT_CASE_SCHEMA } from "../../src/modules/patient-case/validate";

/** Collects every `pattern` string in a schema, wherever it appears. */
function allPatterns(node: any, out = new Set<string>()): Set<string> {
  if (Array.isArray(node)) node.forEach((n) => allPatterns(n, out));
  else if (node && typeof node === "object") {
    for (const [key, value] of Object.entries(node)) {
      if (key === "pattern" && typeof value === "string") out.add(value);
      else if (key !== "enum" && key !== "required") allPatterns(value, out);
    }
  }
  return out;
}

describe("every constraint the converter drops is stated in the prompt", () => {
  const { dropped } = convertWithReport(patientCaseResponseSchema());
  const rulePatterns = new Set(FORMAT_RULES.flatMap((r) => r.patterns ?? []));
  const ruleKeywords = new Set(FORMAT_RULES.flatMap((r) => r.keywords ?? []));

  test("every regex in the B1 schema has a rule", () => {
    for (const pattern of allPatterns(PATIENT_CASE_SCHEMA)) {
      assert.ok(rulePatterns.has(pattern), `no format rule states ${pattern}`);
    }
  });

  test("every dropped keyword the converter reports is covered by a rule", () => {
    const keywords = [...new Set(dropped.filter((d) => d.keyword !== "pattern").map((d) => d.keyword))];
    for (const keyword of keywords) {
      assert.ok(ruleKeywords.has(keyword), `no format rule covers the dropped keyword "${keyword}"`);
    }
  });

  test("every dropped regex the converter reports is covered by a rule", () => {
    for (const d of dropped.filter((d) => d.keyword === "pattern")) {
      assert.ok(rulePatterns.has(d.value as string), `no format rule states ${d.value}`);
    }
  });

  test("the rules name each conditional that the schema depends on", () => {
    const text = patientCaseFormatRules();
    for (const phrase of ["minProbes", "chief_complaint", "specialty", "intervieweeKnowledge", "unknownAnswer", "awareness"]) {
      assert.ok(text.includes(phrase), `rules do not mention ${phrase}`);
    }
  });
});

describe("the examples in the rules are themselves valid", () => {
  for (const rule of FORMAT_RULES) {
    for (const example of rule.validExamples ?? []) {
      test(`${rule.name}: every valid example matches its pattern`, () => {
        const re = new RegExp(example.pattern);
        for (const value of example.values) {
          assert.ok(re.test(value), `"${value}" should match ${example.pattern}`);
        }
      });
    }
  }

  test("the blood-pressure example from the rules is the schema's own format", () => {
    const rule = FORMAT_RULES.find((r) => r.name === "formats")!;
    const bp = rule.validExamples!.find((e) => e.values.includes("120/80"))!;
    assert.ok(new RegExp(bp.pattern).test("120/80"));
    assert.ok(!new RegExp(bp.pattern).test("120/80 mmHg"));
  });
});

describe("the rendered rules section", () => {
  test("is numbered and introduced as validator rules, not suggestions", () => {
    const text = patientCaseFormatRules();
    assert.ok(text.startsWith("Rules the validator enforces"));
    assert.ok(text.includes("1. "));
  });

  test("rules handled by code are not sent to the model", () => {
    const text = patientCaseFormatRules();
    for (const rule of FORMAT_RULES.filter((r) => r.handledBy === "code")) {
      assert.ok(!text.includes(rule.text), `${rule.name} is handled by code but was rendered`);
    }
  });
});
