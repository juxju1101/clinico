import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  buildAllDiscoveredWrapUpHint,
  buildDeterministicDirectedHint,
  deriveFactTopicLabel,
  hasWrongPatientPronouns,
  isHintAlignedWithTargets,
  resolvePatientPronouns,
  selectNextHintTarget,
  selectRankedUnrevealedFindings,
  type CoachHintFact,
} from "../../src/lib/coach-hint";
import { POST as coachHintPost } from "../../src/app/api/voice/coach-hint/route";

const CASE_FACTS_NO_FAMILY_HISTORY: CoachHintFact[] = [
  {
    id: "f-onfile-allergy",
    category: "allergies",
    label: "NKDA",
    isCritical: false,
    onFile: true,
    finding: "absent",
    topics: ["allergies"],
  },
  {
    id: "f-absent-breath",
    category: "hpi",
    label: "Denies shortness of breath",
    isCritical: false,
    finding: "absent",
    topics: ["shortness_of_breath"],
  },
  {
    id: "f-med-adherence",
    category: "medications",
    label: "Self-discontinued lisinopril 2 weeks ago",
    isCritical: false,
    finding: "present",
    topics: ["medications", "adherence"],
  },
  {
    id: "f-onset",
    category: "onset",
    label: "Started at rest this morning",
    isCritical: true,
    finding: "present",
    topics: ["onset", "timing"],
  },
  {
    id: "f-redflag-rad",
    category: "red_flag",
    label: "Pain radiates to left jaw and shoulder",
    isCritical: true,
    finding: "present",
    topics: ["radiation", "jaw", "left_arm"],
  },
];

describe("Gender-aware, finding-directed coach hints", () => {
  test("resolvePatientPronouns produces female, male, neutral, and caregiver-aware pronoun sets", () => {
    const female = resolvePatientPronouns("female", "self");
    assert.equal(female.subject, "she");
    assert.equal(female.object, "her");
    assert.equal(female.possessive, "her");
    assert.equal(female.reflexive, "herself");
    assert.equal(female.label, "she/her");
    assert.equal(female.isCaregiverInterview, false);

    const male = resolvePatientPronouns("M", undefined);
    assert.equal(male.subject, "he");
    assert.equal(male.object, "him");
    assert.equal(male.possessive, "his");
    assert.equal(male.reflexive, "himself");
    assert.equal(male.label, "he/him");
    assert.equal(male.isCaregiverInterview, false);

    const neutral = resolvePatientPronouns("non-binary");
    assert.equal(neutral.subject, "they");
    assert.equal(neutral.object, "them");
    assert.equal(neutral.possessive, "their");
    assert.equal(neutral.reflexive, "themselves");
    assert.equal(neutral.label, "they/them");
    assert.equal(neutral.isCaregiverInterview, false);

    const caregiver = resolvePatientPronouns("male", "parent");
    assert.equal(caregiver.subject, "he");
    assert.equal(caregiver.possessive, "his");
    assert.equal(caregiver.isCaregiverInterview, true);
    assert.equal(caregiver.intervieweeLabel, "the parent");
    assert.match(caregiver.label, /he\/him/);
    assert.match(caregiver.label, /parent/);
  });

  test("selectRankedUnrevealedFindings excludes onFile and revealed facts and ranks red_flag -> critical present -> non-critical present -> absent", () => {
    const ranked = selectRankedUnrevealedFindings(
      CASE_FACTS_NO_FAMILY_HISTORY,
      []
    );
    assert.deepEqual(
      ranked.map((f) => f.id),
      ["f-redflag-rad", "f-onset", "f-med-adherence", "f-absent-breath"]
    );

    const afterRedFlagRevealed = selectRankedUnrevealedFindings(
      CASE_FACTS_NO_FAMILY_HISTORY,
      ["f-redflag-rad"]
    );
    assert.deepEqual(
      afterRedFlagRevealed.map((f) => f.id),
      ["f-onset", "f-med-adherence", "f-absent-breath"]
    );
  });

  test("deterministic directed hints use exact gender/caregiver phrasing and never suggest dead-end topics like family history", () => {
    const ranked = selectRankedUnrevealedFindings(
      CASE_FACTS_NO_FAMILY_HISTORY,
      []
    );

    const femaleHint = buildDeterministicDirectedHint(
      ranked,
      resolvePatientPronouns("female")
    );
    assert.match(femaleHint.hint, /\bher\b/i);
    assert.doesNotMatch(femaleHint.hint, /\b(him|his|he|family history)\b/i);

    const maleHint = buildDeterministicDirectedHint(
      ranked,
      resolvePatientPronouns("male")
    );
    assert.match(maleHint.hint, /\b(him|his)\b/i);
    assert.doesNotMatch(maleHint.hint, /\b(she|her|family history)\b/i);

    const neutralHint = buildDeterministicDirectedHint(
      ranked,
      resolvePatientPronouns("unspecified")
    );
    assert.match(neutralHint.hint, /\b(them|their)\b/i);
    assert.doesNotMatch(neutralHint.hint, /\b(she|he|family history)\b/i);

    const caregiverHint = buildDeterministicDirectedHint(
      ranked,
      resolvePatientPronouns("male", "parent")
    );
    assert.match(caregiverHint.hint, /\bthe parent\b/i);
    assert.match(caregiverHint.hint, /\bhis\b/i);
  });

  test("previousHintTopics cycles through unrevealed topics without repeating", () => {
    const ranked = selectRankedUnrevealedFindings(
      CASE_FACTS_NO_FAMILY_HISTORY,
      []
    );
    const seen: string[] = [];

    const first = buildDeterministicDirectedHint(
      ranked,
      resolvePatientPronouns("female"),
      seen
    );
    seen.push(first.targetTopic);

    const second = buildDeterministicDirectedHint(
      ranked,
      resolvePatientPronouns("female"),
      seen
    );
    seen.push(second.targetTopic);

    const third = buildDeterministicDirectedHint(
      ranked,
      resolvePatientPronouns("female"),
      seen
    );
    seen.push(third.targetTopic);

    assert.notEqual(first.targetTopic, second.targetTopic);
    assert.notEqual(second.targetTopic, third.targetTopic);
    assert.equal(new Set(seen).size, 3);
  });

  test("selectNextHintTarget cycles cleanly across multiple full rounds ([T1, T2] -> T1 -> T2 -> T1 -> T2)", () => {
    const twoFindings: CoachHintFact[] = [
      {
        id: "f-redflag",
        category: "red_flag",
        label: "Pain radiates to jaw",
        isCritical: true,
        finding: "present",
        topics: ["radiation"],
      },
      {
        id: "f-meds",
        category: "medications",
        label: "Stopped lisinopril",
        isCritical: false,
        finding: "present",
        topics: ["medications"],
      },
    ];
    const ranked = selectRankedUnrevealedFindings(twoFindings, []);
    const history: string[] = [];
    const sequence: string[] = [];

    for (let i = 0; i < 4; i++) {
      const target = selectNextHintTarget(ranked, history);
      assert.ok(target);
      const topic = deriveFactTopicLabel(target);
      sequence.push(topic);
      history.push(topic);
    }

    assert.deepEqual(sequence, [
      "Radiation & Red-Flag Symptoms",
      "Medications & Adherence",
      "Radiation & Red-Flag Symptoms",
      "Medications & Adherence",
    ]);
  });

  test("returns all-discovered wrap-up hint when 0 unrevealed findings remain", () => {
    const allIds = CASE_FACTS_NO_FAMILY_HISTORY.map((f) => f.id);
    const ranked = selectRankedUnrevealedFindings(
      CASE_FACTS_NO_FAMILY_HISTORY,
      allIds
    );
    assert.equal(ranked.length, 0);

    const wrapUp = buildAllDiscoveredWrapUpHint(
      resolvePatientPronouns("female"),
      "Elena"
    );
    assert.equal(wrapUp.allDiscovered, true);
    assert.equal(wrapUp.targetTopic, "Consultation Wrap-Up");
    assert.match(wrapUp.hint, /\bshe\b/i);
    assert.match(wrapUp.hint, /\bher\b/i);
    assert.doesNotMatch(wrapUp.hint, /family history/i);
  });

  test("isHintAlignedWithTargets catches dead-end topics, wrong gender pronouns, and Fog-of-War spoilers", () => {
    const ranked = selectRankedUnrevealedFindings(
      CASE_FACTS_NO_FAMILY_HISTORY,
      []
    );
    const malePronouns = resolvePatientPronouns("male");

    // Dead-end topic (family history is NOT in CASE_FACTS_NO_FAMILY_HISTORY)
    assert.equal(
      isHintAlignedWithTargets(
        "Have you asked him about any relevant family history?",
        ranked,
        { pronouns: malePronouns }
      ),
      false
    );

    // Wrong gender pronoun (female pronoun for male patient)
    assert.equal(hasWrongPatientPronouns("Have you asked her where the pain radiates?", malePronouns), true);
    assert.equal(
      isHintAlignedWithTargets(
        "Have you asked her whether her pain radiates to her jaw or arm?",
        ranked,
        { pronouns: malePronouns }
      ),
      false
    );

    // Fog-of-War diagnosis leak
    assert.equal(
      isHintAlignedWithTargets(
        "Could he be having an acute coronary syndrome with pain radiating to his arm?",
        ranked,
        {
          pronouns: malePronouns,
          forbiddenTerms: ["Acute Coronary Syndrome"],
        }
      ),
      false
    );

    // Properly aligned, Fog-of-War safe, gender-matched hint
    assert.equal(
      isHintAlignedWithTargets(
        "Have you asked him whether his discomfort radiates anywhere else?",
        ranked,
        {
          pronouns: malePronouns,
          forbiddenTerms: ["Acute Coronary Syndrome"],
        }
      ),
      true
    );

    // selectNextHintTarget picks top-priority topic
    const topTarget = selectNextHintTarget(ranked, []);
    assert.ok(topTarget);
    assert.equal(deriveFactTopicLabel(topTarget), "Radiation & Red-Flag Symptoms");
  });

  test("POST /api/voice/coach-hint returns gender-aware finding-directed hints and wrap-up without dead-end topics", async () => {
    const prevGemini = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    try {
      // 1. Female patient with unrevealed findings -> uses she/her, avoids family history
      const req1 = new Request("http://localhost/api/voice/coach-hint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript: [{ speaker: "student", text: "What brings you in today?" }],
          patientSex: "female",
          patientName: "Elena Weber",
          revealedFactIds: [],
          facts: CASE_FACTS_NO_FAMILY_HISTORY,
        }),
      });
      const res1 = await coachHintPost(req1);
      assert.equal(res1.status, 200);
      const data1 = (await res1.json()) as {
        hint: string;
        targetTopic: string;
      };
      assert.match(data1.hint, /\bher\b/i);
      assert.doesNotMatch(data1.hint, /\b(him|his|he|family history)\b/i);
      assert.equal(data1.targetTopic, "Radiation & Red-Flag Symptoms");

      // 2. All non-onFile facts revealed -> returns wrap-up hint, never dead-end generic topic
      const req2 = new Request("http://localhost/api/voice/coach-hint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript: [{ speaker: "student", text: "Tell me more." }],
          patientSex: "male",
          intervieweeRelationship: "parent",
          patientName: "Oskar",
          revealedFactIds: [
            "f-absent-breath",
            "f-med-adherence",
            "f-onset",
            "f-redflag-rad",
          ],
          facts: CASE_FACTS_NO_FAMILY_HISTORY,
        }),
      });
      const res2 = await coachHintPost(req2);
      assert.equal(res2.status, 200);
      const data2 = (await res2.json()) as {
        hint: string;
        targetTopic: string;
        allDiscovered?: boolean;
      };
      assert.equal(data2.allDiscovered, true);
      assert.equal(data2.targetTopic, "Consultation Wrap-Up");
      assert.match(data2.hint, /\bthe parent\b/i);
      assert.doesNotMatch(data2.hint, /family history/i);
    } finally {
      if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
    }
  });

  test("POST /api/voice/coach-hint uses Gemini gemini-3.5-flash-lite when GEMINI_API_KEY is configured", async () => {
    const prevGemini = process.env.GEMINI_API_KEY;
    const prevFetch = globalThis.fetch;
    process.env.GEMINI_API_KEY = "AIza-test-coach-key";

    let seenUrl = "";
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      seenUrl = String(input);
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      hint: "Have you asked her whether the pain radiates to her jaw or left arm?",
                      targetTopic: "Radiation & Red-Flag Symptoms",
                    }),
                  },
                ],
              },
              finishReason: "STOP",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    try {
      const req = new Request("http://localhost/api/voice/coach-hint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript: [{ speaker: "student", text: "What brings you in today?" }],
          patientSex: "female",
          patientName: "Elena Weber",
          revealedFactIds: [],
          facts: CASE_FACTS_NO_FAMILY_HISTORY,
        }),
      });
      const res = await coachHintPost(req);
      assert.equal(res.status, 200);
      const data = (await res.json()) as {
        hint: string;
        targetTopic: string;
        model: string;
      };
      assert.ok(seenUrl.includes("/models/gemini-3.5-flash-lite:generateContent"));
      assert.equal(data.model, "gemini-3.5-flash-lite");
      assert.equal(data.targetTopic, "Radiation & Red-Flag Symptoms");
      assert.match(data.hint, /radiates/i);
    } finally {
      globalThis.fetch = prevFetch;
      if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
      else delete process.env.GEMINI_API_KEY;
    }
  });
});
