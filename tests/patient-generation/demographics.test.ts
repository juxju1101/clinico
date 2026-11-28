/* eslint-disable @typescript-eslint/no-explicit-any -- tests build arbitrary case JSON */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { generatePatientCase, type GenerationOptions } from "../../src/modules/patient-generation/generate";
import { buildGenerationPrompt } from "../../src/modules/patient-generation/prompt";
import { validateGenerationRequest } from "../../src/modules/patient-generation/request";
import { checkPreferences } from "../../src/modules/patient-generation/preferences";
import { validatePatientCase } from "../../src/modules/patient-case/validate";
import { computeMedicalDigest } from "../../src/modules/patient-case/load";
import { buildConversationPrompt } from "../../src/modules/patient-agent";
import { baseCase } from "../helpers/case-factory";
import { caseJson, mockLlm, withInterviewee, type Scripted } from "../helpers/mock-llm";
import { loadFixture } from "../helpers/fixtures";

// Patient sex, caregiver demographics and voice consistency. The model is mocked.

const NOW = new Date("2026-11-28T12:00:00Z");
function options(script: Scripted[]): { llm: ReturnType<typeof mockLlm>; opts: GenerationOptions } {
  const llm = mockLlm(script);
  return { llm, opts: { llm, now: () => NOW, makeId: () => "gen-demo-1", sleep: async () => {} } };
}
const issuesOf = (doc: any) => {
  const r = validatePatientCase(doc);
  return r.ok ? [] : r.issues;
};
const generated = (doc: any) => {
  doc.metadata.generation = { generator: "test" };
  return doc;
};

describe("sex as an optional request preference", () => {
  test("sex is accepted in both modes and recorded in provenance", () => {
    for (const mode of ["student", "teacher"]) {
      const r = validateGenerationRequest({ mode, sex: "male" });
      assert.ok(r.ok && r.request.sex === "male", mode);
    }
  });

  test("unspecified or unknown values are refused before any API call", () => {
    for (const sex of ["unspecified", "M", "other", 1]) {
      const r = validateGenerationRequest({ sex });
      assert.ok(!r.ok && r.issues.some((i) => i.path === "/sex"), String(sex));
    }
  });

  test("the prompt states a requested sex, or asks for a medically appropriate one", () => {
    assert.ok(buildGenerationPrompt({ mode: "student", sex: "female" }).user.includes("Patient sex (required): female."));
    assert.ok(buildGenerationPrompt({ mode: "student" }).user.includes("Sex: not specified. Choose a sex that is medically appropriate"));
    assert.ok(buildGenerationPrompt({ mode: "student" }).system.includes("profile.sex is never unspecified"));
  });

  test("an explicit sex is binding: a mismatch is a preference failure", () => {
    const doc: any = baseCase(); // female
    assert.deepEqual(checkPreferences({ mode: "student", sex: "female" }, doc), []);
    const issues = checkPreferences({ mode: "student", sex: "male" }, doc);
    assert.deepEqual(issues, [{ path: "/profile/sex", message: "requested sex male, got female" }]);
    assert.deepEqual(checkPreferences({ mode: "student" }, doc), [], "no preference, no check");
  });

  test("explicit sex is respected end to end: a wrong answer is retried", async () => {
    const { opts } = options([caseJson((d) => (d.profile.sex = "female")), caseJson((d) => (d.profile.sex = "male"))]);
    const result = await generatePatientCase({ mode: "student", sex: "male" }, opts);
    assert.ok(result.ok, JSON.stringify(result.ok ? [] : result.issues));
    assert.equal(result.patientCase.profile.sex, "male");
    assert.equal(result.patientCase.metadata.generation?.requested?.sex, "male");
    assert.deepEqual(result.attempts.map((a) => a.outcome), ["preference_mismatch", "ok"]);
  });
});

describe("generated cases always have patient demographics", () => {
  test("Surprise Me (empty request): a case with unspecified sex is retried, a complete one is accepted", async () => {
    const { llm, opts } = options([caseJson((d) => (d.profile.sex = "unspecified")), caseJson((d) => (d.profile.sex = "intersex"))]);
    const result = await generatePatientCase({}, opts);
    assert.ok(result.ok, JSON.stringify(result.ok ? [] : result.issues));
    assert.equal(typeof result.patientCase.profile.age, "number");
    assert.equal(result.patientCase.profile.sex, "intersex");
    assert.deepEqual(result.attempts[0].issues.map((i) => i.path), ["/profile/sex"]);
    assert.equal(llm.calls.length, 2);
  });

  test("age and sex are required by the schema", () => {
    for (const field of ["age", "sex"]) {
      const doc: any = baseCase();
      delete doc.profile[field];
      assert.ok(issuesOf(doc).some((i) => i.path === "/profile"), field);
    }
  });

  test("unspecified sex is rejected only for generated cases", () => {
    const doc: any = baseCase();
    doc.profile.sex = "unspecified";
    assert.deepEqual(issuesOf(doc), [], "hand-written cases may leave it unspecified");
    assert.deepEqual(issuesOf(generated(doc)).map((i) => i.path), ["/profile/sex"]);
  });
});

describe("caregivers need their own age, sex and voice", () => {
  for (const field of ["age", "sex", "voice"]) {
    test(`a non-self interviewee without ${field} is invalid`, () => {
      const doc: any = baseCase();
      withInterviewee(doc, "parent");
      delete doc.interviewee[field];
      assert.ok(issuesOf(doc).some((i) => i.path === "/interviewee" && i.message.includes(field)), JSON.stringify(issuesOf(doc)));
    });
  }

  test("a self interviewee needs none of them", () => {
    const doc: any = baseCase();
    doc.interviewee = { relationship: "self", behaviour: structuredClone(doc.personalities[0].behaviour) };
    assert.deepEqual(issuesOf(doc), []);
  });

  test("a generated case may not leave the caregiver's sex unspecified", () => {
    const doc: any = baseCase();
    withInterviewee(doc, "guardian");
    doc.interviewee.sex = "unspecified";
    assert.deepEqual(issuesOf(doc), []);
    assert.deepEqual(issuesOf(generated(doc)).map((i) => i.path), ["/interviewee/sex"]);
  });

  test("the infant fixture's mother has her own demographics and voice", () => {
    const doc = loadFixture("infant-caregiver-interview.json");
    assert.deepEqual([doc.interviewee.age, doc.interviewee.sex, doc.interviewee.voice.profile.ageImpression], [33, "female", "young_adult"]);
    assert.deepEqual(issuesOf(doc), []);
  });
});

describe("the heard voice fits the speaker's age", () => {
  test("a self-interview checks every personality voice against the patient's age", () => {
    const doc: any = baseCase(); // age 40, voices adult and middle_aged
    assert.deepEqual(issuesOf(doc), []);
    doc.personalities[1].voice.profile.ageImpression = "child";
    assert.deepEqual(issuesOf(doc).map((i) => i.path), ["/personalities/1/voice/profile/ageImpression"]);
  });

  test("a caregiver interview checks the caregiver's voice against the caregiver's age, not the patient's", () => {
    const doc: any = baseCase();
    doc.profile.age = 4;
    withInterviewee(doc, "parent"); // aged 29, adult voice; personality voices are adult but not heard
    assert.deepEqual(issuesOf(doc), []);
    doc.interviewee.voice.profile.ageImpression = "older_adult";
    assert.deepEqual(issuesOf(doc).map((i) => i.path), ["/interviewee/voice/profile/ageImpression"]);
  });

  test("a voice mismatch from the model is retried with the path named", async () => {
    const { opts } = options([
      caseJson((d) => (d.personalities[0].voice.profile.ageImpression = "child")),
      caseJson(),
    ]);
    const result = await generatePatientCase({ mode: "student" }, opts);
    assert.ok(result.ok);
    assert.deepEqual(result.attempts.map((a) => a.outcome), ["invalid_case", "ok"]);
    assert.equal(result.attempts[0].issues[0].path, "/personalities/0/voice/profile/ageImpression");
  });
});

describe("speaker attributes never change medical content", () => {
  test("caregiver sex and voice change neither the medical digest nor the facts and disclosure rules in the prompt", () => {
    const a: any = baseCase();
    withInterviewee(a, "parent");
    const b: any = structuredClone(a);
    b.interviewee.sex = "male";
    b.interviewee.voice = { profile: { timbre: "low", speakingRate: 0.8, locale: "en-US", ageImpression: "middle_aged" }, emotionalExpression: { intensity: 0.9 } };
    assert.equal(computeMedicalDigest(a), computeMedicalDigest(b));
    const facts = (doc: any) => {
      const text = buildConversationPrompt(validatePatientCase(doc).ok ? doc : assert.fail(JSON.stringify(issuesOf(doc))));
      return text.slice(text.indexOf("WHAT YOU KNOW"));
    };
    assert.equal(facts(a), facts(b));
  });
});
