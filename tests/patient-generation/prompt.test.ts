import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { buildGenerationPrompt, GENERATION_PROMPT_VERSION } from "../../src/modules/patient-generation/prompt";
import { difficultyGuideline } from "../../src/modules/patient-generation/difficulty";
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
    assert.ok(p.user.includes("Age: not specified"));
    assert.ok(p.user.includes("Patient behaviour: not specified"));
    assert.ok(p.user.includes("Interviewee: not specified"));
    assert.ok(p.user.includes("Everything not listed above is the generator's choice."));
  });

  test("an empty request leaves department and difficulty to the generator", () => {
    const p = buildGenerationPrompt({ mode: "student" });
    assert.ok(p.user.includes("Department: not specified. Choose ER, GP or specialist"));
    assert.ok(p.user.includes("Difficulty: not specified. Choose a level from 1 to 10"));
    assert.ok(p.user.includes("Guide: 1-3 typical symptoms"));
    assert.ok(!p.user.includes("(required)"), "nothing is marked required when nothing was asked");
  });

  test("explicit preferences are marked required and passed through verbatim", () => {
    const p = buildGenerationPrompt({
      mode: "teacher",
      department: "specialist",
      difficulty: 8,
      age: 71,
      behaviours: ["Conspiracy-minded", "poor historian"],
      condition: "atrial fibrillation",
      symptoms: ["palpitations"],
      history: ["hypertension"],
      learningObjectives: ["ask about alcohol"],
      intervieweeRelationship: "spouse_partner",
      additionalInstructions: "Keep the patient in their seventies.",
    });
    assert.ok(p.user.includes("Patient age (required): 71."));
    assert.ok(!p.user.includes("Age group"), "no separate age-group line");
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
    assert.ok(system.includes("caregivers report what they observed"));
    assert.ok(system.includes("Do not infer communication ability from age alone"));
  });

  test("the system prompt stays short (at most about 775 tokens)", () => {
    // Measured ratio for this prompt style: 8,016 characters = 1,980 tokens.
    // The budget was 600; Fix 4 (condition-specific history, paediatric observations,
    // history-only reasoning) raised it to 700. Patient sex, caregiver demographics and
    // voice/age consistency (voice/avatar compatibility) raised it to 775. Keep any further growth deliberate.
    const estimatedTokens = buildGenerationPrompt(student).system.length / (8016 / 1980);
    assert.ok(estimatedTokens <= 775, `estimated ${Math.round(estimatedTokens)} tokens`);
  });
});

describe("caching-friendly prompt structure", () => {
  test("the system prompt is byte-identical for every request; only the user part changes", () => {
    const a = buildGenerationPrompt({ mode: "student", department: "GP", difficulty: 9, age: 40 });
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

describe("medical history instructions", () => {
  const system = buildGenerationPrompt(student).system;

  test("the history is built around the diagnosis, difficulty and learning objectives", () => {
    assert.ok(system.includes("Build the history around the intended diagnosis, difficulty and learning objectives"));
  });

  test("every fact has a clinical purpose, not every fact points to the diagnosis, and there is no filler", () => {
    assert.ok(system.includes("facts that separate differentials, gauge severity, show risk factors and decide the next step"));
    assert.ok(system.includes("not every fact points to the diagnosis; no filler."));
  });

  test("condition-specific history goes beyond the general areas (Fix 4)", () => {
    assert.ok(system.includes("Add the condition-specific history a clinician would take"));
    assert.ok(system.includes("Findings may be positive or negative"));
  });

  test("children get relevant caregiver observations (Fix 4)", () => {
    assert.ok(system.includes("For children, include caregiver observations of appetite and fluid intake, and of sleep and activity where relevant."));
  });

  test("the next step follows from the facts, and objectives fit what history alone can show (Fix 4)", () => {
    assert.ok(system.includes("History alone often cannot confirm the diagnosis."));
    assert.ok(system.includes("correctNextStep must follow from the facts"));
    assert.ok(system.includes("if exams or tests are needed, learning objectives include identifying them, not a definitive diagnosis"));
  });

  test("a caregiver case requires intervieweeKnowledge on every fact", () => {
    assert.ok(system.includes("caregivers report what they observed. Then EVERY fact needs intervieweeKnowledge."));
  });

  test("the prompt version was incremented for patient sex and caregiver demographics", async () => {
    const { GENERATION_PROMPT_VERSION } = await import("../../src/modules/patient-generation/prompt");
    assert.equal(GENERATION_PROMPT_VERSION, "b2-prompt-9");
  });

  test("clue clarity follows difficulty without making the history less complete", () => {
    assert.ok(system.includes("Easier: clear clues. Harder: subtle, ambiguous ones."));
    assert.ok(system.includes("not how complete it is"));
  });

  test("teacher-provided history is binding and passed through verbatim", () => {
    assert.ok(system.includes("Requested values, including given history, are mandatory."));
    const p = buildGenerationPrompt({ mode: "teacher", department: "GP", difficulty: 2, history: ["type 2 diabetes for 10 years"], symptoms: ["night sweats"] });
    assert.ok(p.user.includes('Medical history that must be present (required): "type 2 diabetes for 10 years".'));
    assert.ok(p.user.includes('Symptoms that must be present (required): "night sweats".'));
  });

  test("the prompt carries no medical content of its own", () => {
    for (const word of ["diabetes", "asthma", "angina", "pneumonia", "migraine"]) {
      assert.ok(!system.toLowerCase().includes(word), `system prompt mentions ${word}`);
    }
  });
});

describe("difficulty guidance", () => {
  test("three qualitative bands: 1-3, 4-6, 7-10", () => {
    for (const d of [1, 2, 3]) assert.ok(difficultyGuideline(d).startsWith("typical symptoms"), `d${d}`);
    for (const d of [4, 5, 6]) assert.ok(difficultyGuideline(d).startsWith("some ambiguity"), `d${d}`);
    for (const d of [7, 8, 9, 10]) assert.ok(difficultyGuideline(d).startsWith("complex or atypical"), `d${d}`);
  });

  test("the prompt carries the band for the requested difficulty", () => {
    assert.ok(buildGenerationPrompt({ ...student, difficulty: 2 }).user.includes("At this level: typical symptoms"));
    assert.ok(buildGenerationPrompt({ ...student, difficulty: 9 }).user.includes("At this level: complex or atypical"));
  });

  test("no fixed fact counts or disclosure percentages are sent", () => {
    for (const d of [1, 5, 10]) {
      const p = buildGenerationPrompt({ ...student, difficulty: d });
      const text = p.system + p.user;
      assert.ok(!/\d+%/.test(text), `difficulty ${d} contains a percentage`);
      assert.ok(!/about \d+ facts|acceptable range/.test(text), `difficulty ${d} contains a fact-count target`);
    }
  });

  test("lower difficulty never asks for a less complete history", () => {
    const system = buildGenerationPrompt({ ...student, difficulty: 1 }).system;
    assert.ok(system.includes("not how complete it is"));
    assert.ok(system.includes("always write a complete, realistic history"));
  });

  test("requested age and behaviour are binding at every level", () => {
    assert.ok(buildGenerationPrompt(student).system.includes("Requested age and behaviour apply at every level"));
    for (const d of [1, 10]) {
      const p = buildGenerationPrompt({ mode: "teacher", department: "GP", difficulty: d, age: 8, behaviours: ["reserved"] });
      assert.ok(p.user.includes("Patient age (required): 8."));
      assert.ok(p.user.includes('"reserved"'));
    }
  });
});
