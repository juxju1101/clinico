import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { listProductionCases, normalizeGeneratePayload } from "../../src/lib/patient-engine-server";
import { buildSurpriseMeOptions, filterPrebuiltCasesForRole, PERSONALITY_OPTIONS } from "../../src/lib/patient-engine-client";
import { validateGenerationRequest } from "../../src/modules/patient-generation/request";
import { buildGenerationPrompt } from "../../src/modules/patient-generation/prompt";
import {
  CaseCustomizerPanel,
  INITIAL_CUSTOMIZER_STATE,
  SHOW_SEX_PICKER,
} from "../../src/components/dashboard/CaseCustomizerPanel";

describe("normalizeGeneratePayload", () => {
  test("omits blank, null, and 'Any' optional fields so generator chooses freely", () => {
    const normalized = normalizeGeneratePayload({
      department: "GP",
      difficulty: null,
      age: "",
      sex: "Any",
      personality: "Any",
      chiefComplaint: "   ",
    });

    assert.deepEqual(normalized, { department: "GP" });

    const validated = validateGenerationRequest({ mode: "student", ...(normalized as object) });
    assert.ok(validated.ok);
    assert.equal(validated.request.difficulty, undefined);
    assert.equal(validated.request.age, undefined);
    assert.equal(validated.request.sex, undefined);
    assert.equal(validated.request.behaviours, undefined);
    assert.equal(validated.request.promptHint, undefined);
  });

  test("maps age, sex, personality, difficulty, specialty, and chiefComplaint into GenerationRequest", () => {
    const normalized = normalizeGeneratePayload({
      department: "specialist",
      specialty: "Cardiology",
      difficulty: "7",
      age: "62",
      sex: "Female",
      personality: "Guarded",
      chiefComplaint: "Exertional chest tightness",
    });

    assert.deepEqual(normalized, {
      department: "specialist",
      specialty: "Cardiology",
      difficulty: 7,
      age: 62,
      sex: "female",
      behaviours: ["guarded"],
      promptHint: "Exertional chest tightness",
    });

    const validated = validateGenerationRequest({ mode: "student", ...(normalized as object) });
    assert.ok(validated.ok);
    assert.equal(validated.request.department, "specialist");
    assert.equal(validated.request.specialty, "Cardiology");
    assert.equal(validated.request.difficulty, 7);
    assert.equal(validated.request.age, 62);
    assert.equal(validated.request.sex, "female");
    assert.deepEqual(validated.request.behaviours, ["guarded"]);
    assert.equal(validated.request.promptHint, "Exertional chest tightness");

    const prompt = buildGenerationPrompt(validated.request);
    assert.match(prompt.user, /Specialty \(required\): Cardiology\./);
    assert.match(prompt.user, /Clinical focus \/ chief complaint hint: Exertional chest tightness\./);
  });

  test("preserves invalid values so validateGenerationRequest rejects them", () => {
    const normalized = normalizeGeneratePayload({
      age: 150,
      difficulty: 12,
      sex: "unknown",
    });
    const validated = validateGenerationRequest({ mode: "student", ...(normalized as object) });
    assert.ok(!validated.ok);
    const paths = validated.issues.map((i) => i.path).sort();
    assert.deepEqual(paths, ["/age", "/difficulty", "/sex"]);
  });
});

describe("buildSurpriseMeOptions", () => {
  test("produces valid randomized parameters within specialty bounds", () => {
    const allowedPersonalities = new Set<string>(PERSONALITY_OPTIONS.filter((p) => p !== "Any"));
    for (let i = 0; i < 20; i += 1) {
      const adult = buildSurpriseMeOptions("cardiologist");
      assert.ok(typeof adult.difficulty === "number" && adult.difficulty >= 1 && adult.difficulty <= 10);
      assert.ok(typeof adult.age === "number" && adult.age >= 18 && adult.age <= 85);
      assert.ok(adult.sex === "female" || adult.sex === "male");
      assert.ok(adult.personality && allowedPersonalities.has(adult.personality));

      const peds = buildSurpriseMeOptions("pediatrician");
      assert.ok(typeof peds.age === "number" && peds.age >= 2 && peds.age <= 17);
    }
  });
});

describe("CaseCustomizerPanel sex picker feature flag", () => {
  test("hides sex picker behind SHOW_SEX_PICKER and defaults sex to female", () => {
    assert.equal(SHOW_SEX_PICKER, false);
    assert.equal(INITIAL_CUSTOMIZER_STATE.sex, "female");

    const html = renderToStaticMarkup(
      createElement(CaseCustomizerPanel, {
        idPrefix: "test-customizer",
        state: INITIAL_CUSTOMIZER_STATE,
        onChange: () => {},
        availableCases: [],
        isLaunching: false,
        launchKind: null,
        onStartConsultation: () => {},
        onSurpriseMe: () => {},
      })
    );

    assert.equal(html.includes('aria-label="Patient sex"'), false);
    assert.equal(html.includes('role="radiogroup"'), false);
  });
});

test("prebuilt cases match the selected specialty and Pediatrics excludes adult ER cases", () => {
  const catalog = listProductionCases();
  const pediatricCases = filterPrebuiltCasesForRole(catalog, "pediatrician");
  assert.ok(pediatricCases.some((entry) => entry.caseId === "gp-infant-ear-caregiver"));
  assert.ok(pediatricCases.every((entry) => entry.age < 18 && entry.department !== "ER"));
  const emergencyCases = filterPrebuiltCasesForRole(catalog, "emergency-physician");
  assert.ok(emergencyCases.some((entry) => entry.caseId === "er-ankle-injury-minimal"));
  assert.ok(emergencyCases.every((entry) => entry.department === "ER"));
  const specialistCases = filterPrebuiltCasesForRole(catalog, "psychiatrist");
  assert.ok(specialistCases.length > 0);
  assert.ok(specialistCases.every((entry) => entry.specialty?.toLowerCase() === "psychiatry"));
});
