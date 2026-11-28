import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  buildDeterministicDirectedHint,
  deriveFactTopicLabel,
  hasWrongPatientPronouns,
  isHintAlignedWithTargets,
  resolvePatientPronouns,
  selectRankedUnrevealedFindings,
  type CoachHintFact,
} from "../../src/lib/coach-hint";
import { POST as coachHintPost } from "../../src/app/api/voice/coach-hint/route";
import { listProductionCases, loadProductionCaseV1 } from "../../src/lib/patient-engine-server";

describe("Voice coach-hint pronoun & zero-dead-end hardening", () => {
  test("hasWrongPatientPronouns catches caregiver wrong-pronoun bugs including opposite-sex caregiver + child", () => {
    const femaleViaParent = resolvePatientPronouns("female", "parent");
    assert.equal(
      hasWrongPatientPronouns(
        "Have you asked the parent when his fever started?",
        femaleViaParent
      ),
      true
    );
    assert.equal(
      hasWrongPatientPronouns(
        "Have you asked the parent when her fever started?",
        femaleViaParent
      ),
      false
    );

    const femaleViaMother = resolvePatientPronouns("female", "mother");
    assert.equal(
      hasWrongPatientPronouns(
        "Have you asked the mother if he has any allergies?",
        femaleViaMother
      ),
      true
    );

    // Opposite-sex caregiver (mother + male child): mother's observations can use "her",
    // but patient-directed patterns must still match the male child ("his fever", "he has")
    const maleViaMother = resolvePatientPronouns("male", "mother");
    assert.equal(
      hasWrongPatientPronouns(
        "Have you asked his mother about her observations of his fever?",
        maleViaMother
      ),
      false
    );
    assert.equal(
      hasWrongPatientPronouns(
        "Have you asked his mother when her fever started?",
        maleViaMother
      ),
      true
    );
    assert.equal(
      hasWrongPatientPronouns(
        "Have you asked the mother whether she started coughing yesterday?",
        maleViaMother
      ),
      true
    );

    // Opposite-sex caregiver (father + female child)
    const femaleViaFather = resolvePatientPronouns("female", "father");
    assert.equal(
      hasWrongPatientPronouns(
        "Have you asked her father when his symptoms started?",
        femaleViaFather
      ),
      true
    );
    assert.equal(
      hasWrongPatientPronouns(
        "Have you asked her father when her symptoms started?",
        femaleViaFather
      ),
      false
    );

    // Neutral sex rejects both gendered pronoun sets even with caregiver
    const neutralViaParent = resolvePatientPronouns("unspecified", "parent");
    assert.equal(
      hasWrongPatientPronouns(
        "Have you asked the parent when his fever started?",
        neutralViaParent
      ),
      true
    );
    assert.equal(
      hasWrongPatientPronouns(
        "Have you asked the parent when her fever started?",
        neutralViaParent
      ),
      true
    );
  });

  test("dead-end guards reject surgical_history for chronic pmh, smoking for occupation social_history, and unlisted symptoms", () => {
    const malePronouns = resolvePatientPronouns("male");

    const chronicPmhOnly: CoachHintFact[] = [
      {
        id: "f-htn",
        category: "pmh",
        label: "Essential hypertension diagnosed 5 years ago",
        isCritical: true,
        finding: "present",
        topics: ["hypertension", "blood_pressure"],
      },
      {
        id: "f-occ",
        category: "social_history",
        label: "Works as an accountant under high deadline stress",
        isCritical: false,
        finding: "present",
        topics: ["occupation", "stress"],
      },
    ];

    // Chronic PMH must NOT allow a surgical_history hint
    assert.equal(
      isHintAlignedWithTargets(
        "Have you asked him whether he has ever had any surgeries or operations?",
        chronicPmhOnly,
        { pronouns: malePronouns }
      ),
      false
    );

    // Occupation-only social_history must NOT allow a smoking/alcohol hint
    assert.equal(
      isHintAlignedWithTargets(
        "Have you asked him about his smoking or alcohol habits?",
        chronicPmhOnly,
        { pronouns: malePronouns }
      ),
      false
    );

    // Unlisted symptom domains (fever, cough, nausea, radiation) must be rejected
    assert.equal(
      isHintAlignedWithTargets(
        "Have you asked him whether he has had a fever or cough?",
        chronicPmhOnly,
        { pronouns: malePronouns }
      ),
      false
    );
    assert.equal(
      isHintAlignedWithTargets(
        "Have you asked him about any nausea or vomiting?",
        chronicPmhOnly,
        { pronouns: malePronouns }
      ),
      false
    );

    // Valid chronic PMH hint passes
    assert.equal(
      isHintAlignedWithTargets(
        "Have you asked him about any relevant past medical conditions or chronic diagnoses?",
        chronicPmhOnly,
        { pronouns: malePronouns }
      ),
      true
    );
  });

  test("granular tags[0] categories (surgical_history, vaccination, pregnancy, associated_symptom) produce exact topic labels and hints", () => {
    const femalePronouns = resolvePatientPronouns("female");

    const collapsedFacts: CoachHintFact[] = [
      {
        id: "f-surg",
        category: "pmh",
        label: "Appendectomy in 2018",
        topics: ["appendectomy"],
        tags: ["surgical_history", "appendectomy"],
      },
      {
        id: "f-vacc",
        category: "pmh",
        label: "Tetanus booster 8 years ago",
        topics: ["tetanus", "vaccination"],
        tags: ["past_medical_history", "tetanus"],
      },
      {
        id: "f-preg",
        category: "hpi",
        label: "Last menstrual period 2 weeks ago, not pregnant",
        topics: ["pregnancy", "lmp"],
        tags: ["associated_symptom", "pregnancy"],
      },
      {
        id: "f-assoc",
        category: "hpi",
        label: "Mild nausea without vomiting",
        topics: ["nausea"],
        tags: ["associated_symptom", "nausea"],
      },
    ];

    assert.equal(deriveFactTopicLabel(collapsedFacts[0]), "Surgical History");
    assert.equal(
      deriveFactTopicLabel(collapsedFacts[1]),
      "Immunization & Vaccination History"
    );
    assert.equal(
      deriveFactTopicLabel(collapsedFacts[2]),
      "Obstetric & Pregnancy History"
    );
    assert.equal(deriveFactTopicLabel(collapsedFacts[3]), "Associated Symptoms");

    const surgHint = buildDeterministicDirectedHint([collapsedFacts[0]], femalePronouns);
    assert.match(surgHint.hint, /surger|operation/i);
    assert.match(surgHint.hint, /\bshe\b/i);

    const vaccHint = buildDeterministicDirectedHint([collapsedFacts[1]], femalePronouns);
    assert.match(vaccHint.hint, /vaccin|immuniz/i);

    const pregHint = buildDeterministicDirectedHint([collapsedFacts[2]], femalePronouns);
    assert.match(pregHint.hint, /pregnan|menstrual/i);
  });

  test("POST /api/voice/coach-hint normalizes empty patientSex='' to doc.profile.sex and returns wrap-up when 0 unrevealed facts remain", async () => {
    const prevDeepSeek = process.env.DEEPSEEK_API_KEY;
    const prevGemini = process.env.GEMINI_API_KEY;
    delete process.env.DEEPSEEK_API_KEY;
    delete process.env.GEMINI_API_KEY;

    try {
      const prodCases = listProductionCases();
      const targetEntry = prodCases[0];
      assert.ok(targetEntry, "Expected at least one production case");
      const doc = loadProductionCaseV1(targetEntry.key);
      assert.ok(doc, "Expected PatientCaseV1 doc");

      const req = new Request("http://localhost/api/voice/coach-hint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caseKey: targetEntry.key,
          patientSex: "",
          transcript: [{ speaker: "student", text: "What brings you in today?" }],
          revealedFactIds: [],
        }),
      });
      const res = await coachHintPost(req);
      assert.equal(res.status, 200);
      const data = (await res.json()) as { hint: string; targetTopic: string };
      const expectedPronouns = resolvePatientPronouns(
        doc.profile.sex,
        doc.interviewee?.relationship
      );
      assert.equal(hasWrongPatientPronouns(data.hint, expectedPronouns), false);

      // All facts revealed -> returns wrap-up
      const allFactIds = doc.medical.facts.map((f) => f.id);
      const wrapReq = new Request("http://localhost/api/voice/coach-hint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caseKey: targetEntry.key,
          patientSex: "",
          transcript: [{ speaker: "student", text: "Anything else?" }],
          revealedFactIds: allFactIds,
        }),
      });
      const wrapRes = await coachHintPost(wrapReq);
      assert.equal(wrapRes.status, 200);
      const wrapData = (await wrapRes.json()) as {
        hint: string;
        targetTopic: string;
        allDiscovered?: boolean;
      };
      assert.equal(wrapData.allDiscovered, true);
      assert.equal(wrapData.targetTopic, "Consultation Wrap-Up");
      assert.equal(
        selectRankedUnrevealedFindings(
          doc.medical.facts.map((f) => ({
            id: f.id,
            category: f.category,
            label: f.groundTruth.description,
          })),
          allFactIds
        ).length,
        0
      );
    } finally {
      if (prevDeepSeek !== undefined) process.env.DEEPSEEK_API_KEY = prevDeepSeek;
      if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
    }
  });
});
