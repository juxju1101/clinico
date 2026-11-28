import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { buildGenerationPrompt, GENERATION_PROMPT_VERSION } from "../../src/modules/patient-generation/prompt";
import { difficultyTargets } from "../../src/modules/patient-generation/difficulty";
import type { GenerationRequest } from "../../src/modules/patient-generation/request";

const student: GenerationRequest = { mode: "student", department: "ER", difficulty: 5 };

describe("prompt construction", () => {
  test("has a version and separate system and user parts", () => {
    const p = buildGenerationPrompt(student);
    assert.equal(p.version, GENERATION_PROMPT_VERSION);
    assert.ok(p.system.length > 500);
    assert.ok(p.user.includes("Department (required): ER"));
    assert.ok(!p.user.includes("Rules the validator enforces") && p.system.includes("Rules the validator enforces"), "rules belong to the system prompt");
  });

  test("unspecified optional inputs are left to the generator", () => {
    const p = buildGenerationPrompt(student);
    assert.ok(p.user.includes("Age group: not specified"));
    assert.ok(p.user.includes("Patient behaviour: not specified"));
    assert.ok(p.user.includes("Interviewee: not specified"));
    assert.ok(p.user.includes("Everything not listed above is the generator's choice."));
  });

  test("explicit preferences are marked required and passed through verbatim", () => {
    const p = buildGenerationPrompt({
      mode: "teacher",
      department: "specialist",
      difficulty: 8,
      ageGroup: "older_adult",
      age: 71,
      behaviours: ["Conspiracy-minded", "poor historian"],
      condition: "atrial fibrillation",
      symptoms: ["palpitations"],
      history: ["hypertension"],
      learningObjectives: ["ask about alcohol"],
      intervieweeRelationship: "spouse_partner",
      additionalInstructions: "Keep the patient in their seventies.",
    });
    assert.ok(p.user.includes("Age group (required): older_adult, ages 65-120."));
    assert.ok(p.user.includes("Exact age (required): 71."));
    assert.ok(p.user.includes('"Conspiracy-minded", "poor historian"'));
    assert.ok(p.user.includes("Medical condition (required): atrial fibrillation."));
    assert.ok(p.user.includes("Interviewee (required): spouse_partner."));
    assert.ok(p.user.includes("Keep the patient in their seventies."));
  });

  test("feedback from a rejected attempt names each path and asks for a targeted fix", () => {
    const p = buildGenerationPrompt(student, {
      kind: "validation",
      issues: [
        { path: "/profile/age", message: "requested age group child" },
        { path: "/difficulty", message: "too easy" },
      ],
    });
    assert.ok(p.user.includes("Your previous attempt was rejected"));
    assert.ok(p.user.includes("- /profile/age: requested age group child."));
    assert.ok(p.user.includes("- /difficulty: too easy."));
    assert.ok(p.user.includes("Fix ONLY the locations listed above"));
  });

  test("no feedback block on the first attempt", () => {
    assert.ok(!buildGenerationPrompt(student).user.includes("previous attempt"));
  });

  test("the system prompt keeps the medical ground truth separate from subjective speech", () => {
    const system = buildGenerationPrompt(student).system;
    assert.ok(system.includes("ground truth"));
    assert.ok(system.includes("layPhrasing is how the speaker says it"));
    assert.ok(system.includes("never the facts"), "personality never changes facts");
    assert.ok(system.includes("Caregivers report what they observed"));
    assert.ok(system.includes("Do not infer communication ability from age alone"));
  });

  test("the system prompt stays short (about 400-600 tokens)", () => {
    // Measured ratio for this prompt style: 8,016 characters = 1,980 tokens.
    const estimatedTokens = buildGenerationPrompt(student).system.length / (8016 / 1980);
    assert.ok(estimatedTokens <= 600, `estimated ${Math.round(estimatedTokens)} tokens`);
  });
});

describe("caching-friendly prompt structure", () => {
  test("the system prompt is byte-identical for every request; only the user part changes", () => {
    const a = buildGenerationPrompt({ mode: "student", department: "GP", difficulty: 9, ageGroup: "adult" });
    const b = buildGenerationPrompt({ mode: "teacher", department: "ER", difficulty: 2, behaviours: ["anxious"], condition: "asthma" });
    const retry = buildGenerationPrompt(student, { kind: "validation", issues: [{ path: "/x", message: "bad" }] });
    assert.equal(a.system, b.system);
    assert.equal(a.system, retry.system, "retry feedback goes into the user part, not the system part");
    assert.notEqual(a.user, b.user);
  });

  test("the system prompt contains no request data", () => {
    const p = buildGenerationPrompt({ mode: "teacher", department: "specialist", difficulty: 7, condition: "uniquecondition123" });
    assert.ok(!p.system.includes("uniquecondition123"));
    assert.ok(p.user.includes("uniquecondition123"));
  });
});

describe("difficulty guidance", () => {
  test("bands get harder as difficulty rises", () => {
    const easy = difficultyTargets(1);
    const hard = difficultyTargets(10);
    assert.ok(easy.band.includes("clear"));
    assert.ok(hard.band.includes("highly guarded"));
    assert.notEqual(easy.factCount, hard.factCount);
  });

  test("the prompt carries the fact target for the requested difficulty", () => {
    const p = buildGenerationPrompt({ ...student, difficulty: 9 });
    assert.ok(p.user.includes(difficultyTargets(9).factCount));
  });
});
