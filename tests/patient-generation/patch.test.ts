/* eslint-disable @typescript-eslint/no-explicit-any -- tests build arbitrary case JSON */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { applyPatch, buildPatchPrompt, patchKindFor } from "../../src/modules/patient-generation/patch";
import { generatePatientCase } from "../../src/modules/patient-generation/generate";
import { baseCase } from "../helpers/case-factory";
import { caseJson, mockLlm, withCompleteHistory, withInterviewee } from "../helpers/mock-llm";

const caregiverCase = () => {
  const d: any = baseCase();
  withCompleteHistory(d);
  withInterviewee(d, "parent", "observed");
  return d;
};

describe("which failures get a targeted patch", () => {
  const k = (i: number) => ({ path: `/medical/facts/${i}/intervieweeKnowledge`, message: "Required when the interviewee is not the patient" });

  test("missing history areas → add missing facts", () => {
    assert.equal(patchKindFor("incomplete_history", [{ path: "/medical/facts", message: "no fact covers allergies" }]), "missing_facts");
  });

  test("only missing intervieweeKnowledge (and its unknownAnswer) → interviewee knowledge", () => {
    assert.equal(patchKindFor("invalid_case", [k(1), k(4)]), "interviewee_knowledge");
    assert.equal(
      patchKindFor("invalid_case", [k(1), { path: "/medical/facts/2/layPhrasing", message: "An interviewee who cannot report this fact needs layPhrasing.unknownAnswer" }]),
      "interviewee_knowledge"
    );
  });

  test("any other problem in the mix → full retry", () => {
    assert.equal(patchKindFor("invalid_case", [k(1), { path: "/profile", message: "must have required property 'name'" }]), undefined);
    assert.equal(patchKindFor("preference_mismatch", [k(1)]), undefined);
    assert.equal(patchKindFor("invalid_case", []), undefined);
  });
});

describe("the add-only merge", () => {
  test("fills missing knowledge, with an unknownAnswer for 'unknown', and leaves the facts themselves untouched", () => {
    const d = caregiverCase();
    delete d.medical.facts[1].intervieweeKnowledge;
    delete d.medical.facts[3].intervieweeKnowledge;
    const before = structuredClone(d.medical.facts);
    const { doc, applied } = applyPatch(d, {
      intervieweeKnowledge: [
        { factId: "fact-b", value: "observed" },
        { factId: "fact-onset", value: "unknown", unknownAnswer: "I wasn't there when it started." },
      ],
    }) as any;
    assert.equal(doc.medical.facts[1].intervieweeKnowledge, "observed");
    assert.equal(doc.medical.facts[3].intervieweeKnowledge, "unknown");
    assert.equal(doc.medical.facts[3].layPhrasing.unknownAnswer, "I wasn't there when it started.");
    for (const [i, f] of doc.medical.facts.entries()) {
      assert.deepEqual(f.groundTruth, before[i].groundTruth);
      assert.equal(f.layPhrasing.answer, before[i].layPhrasing.answer);
    }
    assert.equal(applied.length, 3);
  });

  test("never overwrites existing knowledge; unknown ids and invalid values are ignored and reported", () => {
    const d = caregiverCase();
    const { doc, applied, ignored } = applyPatch(d, {
      intervieweeKnowledge: [
        { factId: "fact-a", value: "unknown" },
        { factId: "no-such-fact", value: "direct" },
        { factId: "fact-b", value: "guessed" },
      ],
    }) as any;
    assert.equal(doc.medical.facts[0].intervieweeKnowledge, "observed", "unchanged");
    assert.equal(applied.length, 0);
    assert.equal(ignored.length, 3);
  });

  test("appends new facts; a duplicate id is ignored; nothing existing is removed", () => {
    const d: any = baseCase();
    const extra = JSON.parse(caseJson()).medical.facts.slice(3);
    const { doc, applied, ignored } = applyPatch(d, { addFacts: [...extra, { ...extra[0] }, { ...d.medical.facts[0] }] }) as any;
    assert.equal(doc.medical.facts.length, 3 + extra.length);
    assert.deepEqual(doc.medical.facts.slice(0, 3), baseCase().medical.facts);
    assert.equal(applied.length, extra.length);
    assert.equal(ignored.length, 2);
  });

  test("does not modify the input", () => {
    const d = caregiverCase();
    const snapshot = JSON.stringify(d);
    applyPatch(d, { addFacts: [{ id: "new-fact" }] });
    assert.equal(JSON.stringify(d), snapshot);
  });
});

describe("the patch prompt", () => {
  test("names the facts that need knowledge, includes the case, and asks for a patch only", () => {
    const d = caregiverCase();
    const p = buildPatchPrompt("interviewee_knowledge", [{ path: "/medical/facts/1/intervieweeKnowledge", message: "x" }], d);
    assert.ok(p.user.includes("These facts need intervieweeKnowledge: fact-b."));
    assert.ok(p.user.includes("Existing case (do not repeat it):"));
    assert.ok(p.system.includes("Return ONLY a JSON patch"));
    assert.ok(p.system.includes("Do not change, remove or contradict existing facts."));
  });

  test("lists the missing history areas", () => {
    const p = buildPatchPrompt("missing_facts", [{ path: "/medical/facts", message: "no fact covers allergies: add a fact" }], baseCase());
    assert.ok(p.user.includes("- no fact covers allergies"));
    assert.ok(p.user.includes("Return addFacts"));
  });
});

describe("in the generation loop", () => {
  const caregiverRequest = { mode: "teacher", department: "ER", difficulty: 3, intervieweeRelationship: "parent" };

  test("missing caregiver knowledge is fixed by a patch; valid facts are preserved", async () => {
    const broken = caregiverCase();
    delete broken.medical.facts[1].intervieweeKnowledge;
    delete broken.medical.facts[4].intervieweeKnowledge;
    const llm = mockLlm([
      JSON.stringify(broken),
      JSON.stringify({ intervieweeKnowledge: [{ factId: "fact-b", value: "observed" }, { factId: "fact-meds", value: "direct" }] }),
    ]);
    const result = await generatePatientCase(caregiverRequest, { llm, sleep: async () => {} });
    assert.ok(result.ok, JSON.stringify(result.ok ? [] : result.issues));
    assert.deepEqual(result.attempts.map((a) => `${a.outcome}/${a.mode}`), ["invalid_case/full", "ok/patch"]);
    assert.equal(llm.calls[1].schemaName, "patient_case_patch");
    assert.deepEqual(result.attempts[1].patch?.applied, ["fact-b.intervieweeKnowledge = observed", "fact-meds.intervieweeKnowledge = direct"]);
    assert.equal(result.patientCase.medical.facts[1].groundTruth.description, broken.medical.facts[1].groundTruth.description);
  });

  test("a patch that does not fix it is retried, still within three attempts", async () => {
    const broken = caregiverCase();
    delete broken.medical.facts[1].intervieweeKnowledge;
    const llm = mockLlm([JSON.stringify(broken), JSON.stringify({}), JSON.stringify({})]);
    const result = await generatePatientCase(caregiverRequest, { llm, sleep: async () => {} });
    assert.equal(result.ok, false);
    assert.equal(llm.calls.length, 3);
    assert.deepEqual(result.attempts.map((a) => a.mode), ["full", "patch", "patch"]);
  });

  test("a problem a patch cannot fix gets a full retry, as before", async () => {
    const llm = mockLlm([caseJson((d) => delete d.profile.name), caseJson()]);
    const result = await generatePatientCase({ mode: "student" }, { llm, sleep: async () => {} });
    assert.ok(result.ok);
    assert.equal(llm.calls[1].schemaName, "patient_case");
    assert.deepEqual(result.attempts.map((a) => a.mode), ["full", "full"]);
  });
});
