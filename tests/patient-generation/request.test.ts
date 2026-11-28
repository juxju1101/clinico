import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { ageGroupOf, validateGenerationRequest, toRequestRecord } from "../../src/modules/patient-generation/request";

const student = (extra: Record<string, unknown> = {}) => ({ mode: "student", department: "GP", difficulty: 4, ...extra });
const teacher = (extra: Record<string, unknown> = {}) => ({ mode: "teacher", department: "ER", difficulty: 7, ...extra });
const paths = (input: unknown) => {
  const r = validateGenerationRequest(input);
  return r.ok ? [] : r.issues.map((i) => i.path);
};

describe("required inputs", () => {
  test("department and difficulty are required", () => {
    assert.deepEqual(paths({ mode: "student" }).sort(), ["/department", "/difficulty"]);
  });

  test("difficulty must be an integer from 1 to 10", () => {
    for (const difficulty of [0, 11, 2.5, "5"]) {
      assert.deepEqual(paths(student({ difficulty })), ["/difficulty"]);
    }
  });

  test("department must be ER, GP or specialist", () => {
    assert.deepEqual(paths(student({ department: "ICU" })), ["/department"]);
  });

  test("mode must be student or teacher", () => {
    assert.deepEqual(paths(student({ mode: "admin" })), ["/mode"]);
  });

  test("a minimal student request is accepted and nothing is invented", () => {
    const r = validateGenerationRequest(student());
    assert.ok(r.ok);
    assert.deepEqual(toRequestRecord(r.request), { mode: "student", department: "GP", difficulty: 4 });
  });
});

describe("student and teacher modes", () => {
  test("student mode rejects every teacher-only field", () => {
    const issues = paths(
      student({
        age: 30,
        condition: "asthma",
        symptoms: ["cough"],
        history: ["diabetes"],
        learningObjectives: ["ask about smoking"],
        intervieweeRelationship: "parent",
        additionalInstructions: "be kind",
      })
    );
    assert.deepEqual(
      issues.sort(),
      ["/additionalInstructions", "/age", "/condition", "/history", "/intervieweeRelationship", "/learningObjectives", "/symptoms"]
    );
  });

  test("teacher mode accepts every teacher field, trimmed and de-duplicated", () => {
    const r = validateGenerationRequest(
      teacher({
        age: 9,
        ageGroup: "child",
        condition: "  asthma  ",
        symptoms: ["night cough", "night cough", "  ", "wheeze"],
        history: [],
        learningObjectives: ["ask about triggers"],
        intervieweeRelationship: "parent",
        additionalInstructions: "Keep it short.",
      })
    );
    assert.ok(r.ok);
    assert.equal(r.request.condition, "asthma");
    assert.deepEqual(r.request.symptoms, ["night cough", "wheeze"]);
    assert.equal(r.request.history, undefined, "empty lists are dropped");
    assert.equal(r.request.intervieweeRelationship, "parent");
  });

  test("teacher can leave every optional input unspecified", () => {
    assert.ok(validateGenerationRequest(teacher()).ok);
  });
});

describe("age", () => {
  test("an exact age must sit inside the chosen age group", () => {
    assert.deepEqual(paths(teacher({ ageGroup: "child", age: 30 })), ["/age"]);
    assert.ok(validateGenerationRequest(teacher({ ageGroup: "adult", age: 30 })).ok);
  });

  test("ageGroupOf covers each boundary", () => {
    const cases: [number, string][] = [
      [0, "infant"], [1, "infant"], [2, "child"], [11, "child"], [12, "adolescent"],
      [17, "adolescent"], [18, "adult"], [64, "adult"], [65, "older_adult"], [120, "older_adult"],
    ];
    for (const [age, group] of cases) assert.equal(ageGroupOf(age), group, `age ${age}`);
  });

  test("an infant cannot be their own interviewee", () => {
    assert.deepEqual(paths(teacher({ ageGroup: "infant", intervieweeRelationship: "self" })), ["/intervieweeRelationship"]);
    assert.ok(validateGenerationRequest(teacher({ ageGroup: "infant", intervieweeRelationship: "parent" })).ok);
  });
});

describe("behaviour", () => {
  test("accepts arbitrary custom behaviours and combinations", () => {
    const r = validateGenerationRequest(student({ behaviours: ["Conspiracy-minded", "overly polite", "medically knowledgeable"] }));
    assert.ok(r.ok);
    assert.equal(r.request.behaviours?.length, 3);
  });

  test("rejects too many behaviours and out-of-range lengths", () => {
    assert.deepEqual(paths(student({ behaviours: ["a1", "b2", "c3", "d4", "e5", "f6"] })), ["/behaviours"]);
    assert.deepEqual(paths(student({ behaviours: ["x"] })), ["/behaviours"]);
  });

  test("behaviour is optional", () => {
    const r = validateGenerationRequest(student());
    assert.ok(r.ok);
    assert.equal(r.request.behaviours, undefined);
  });
});

describe("limits", () => {
  test("long free text is refused", () => {
    assert.deepEqual(paths(teacher({ condition: "x".repeat(121) })), ["/condition"]);
    assert.deepEqual(paths(teacher({ additionalInstructions: "x".repeat(1001) })), ["/additionalInstructions"]);
  });

  test("non-object input is refused", () => {
    assert.deepEqual(paths(null), ["/"]);
    assert.deepEqual(paths([]), ["/"]);
  });
});
