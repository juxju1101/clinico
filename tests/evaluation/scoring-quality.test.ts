import assert from "node:assert/strict";
import test from "node:test";
import {
  evaluateConsultationSession,
  SessionEvaluationResultSchema,
} from "@/lib/session-evaluation";
import {
  listProductionCases,
  loadProductionCase,
} from "@/lib/patient-engine-server";
import type { PatientCaseV1 } from "@/modules/patient-case/types";

const ACS_CASE_FIXTURE: PatientCaseV1 = {
  schemaVersion: "1.0.0",
  metadata: {
    id: "fixture-acs-chest-pain",
    title: "Acute Chest Tightness in 58y Mechanic",
    creationSource: "predefined",
    department: "ER",
    specialty: "Emergency Medicine",
    createdAt: "2026-11-28T00:00:00.000Z",
    revision: 1,
    medicalReview: { status: "approved" },
  },
  profile: {
    name: "Frank Miller",
    age: 58,
    sex: "male",
    occupation: "Retired mechanic",
    personalBackground: "Lives with wife, long-term smoker.",
    preferredLanguage: "en-US",
  },
  difficulty: 7,
  studentBrief: {
    setting: "Emergency Department",
    referralReason: "Substernal chest tightness for 2 hours",
    vitals: { bp: "152/94", hr: 98, rr: 20, tempC: 36.8, spo2: 96 },
  },
  learningObjectives: [
    {
      id: "lo-1",
      area: "information_gathering",
      skill: "ACS Red-Flag Screening",
      description: "Identify radiation, diaphoresis, and dyspnea.",
    },
  ],
  medical: {
    facts: [
      {
        id: "fact-onset",
        category: "onset",
        topics: ["onset", "duration", "started", "hours"],
        groundTruth: {
          finding: "present",
          description: "Chest tightness started 2 hours ago while walking uphill",
        },
        awareness: "knows",
        layPhrasing: {
          answer: "It started about two hours ago when I walked up the hill.",
        },
        disclosure: { strategy: "when_asked" },
        reviewStatus: "approved",
      },
      {
        id: "fact-rf-radiation",
        category: "associated_symptom",
        topics: ["radiation", "left arm", "shoulder", "jaw"],
        groundTruth: {
          finding: "present",
          description: "Pain radiates to left shoulder and jaw",
        },
        awareness: "knows",
        layPhrasing: {
          answer: "My left shoulder and jaw started aching too.",
        },
        disclosure: { strategy: "when_asked" },
        reviewStatus: "approved",
      },
      {
        id: "fact-rf-diaphoresis",
        category: "associated_symptom",
        topics: ["sweat", "cold sweat", "diaphoresis", "shortness of breath"],
        groundTruth: {
          finding: "present",
          description: "Cold sweats and mild shortness of breath",
        },
        awareness: "knows",
        layPhrasing: {
          answer: "I broke out in a cold sweat and felt short of breath.",
        },
        disclosure: { strategy: "when_asked" },
        reviewStatus: "approved",
      },
      {
        id: "fact-meds",
        category: "medication",
        topics: ["medication", "blood pressure", "lisinopril", "allergies"],
        groundTruth: {
          finding: "present",
          description: "Takes lisinopril for hypertension; no drug allergies",
        },
        awareness: "knows",
        layPhrasing: {
          answer: "I take lisinopril for blood pressure and have no allergies.",
        },
        disclosure: { strategy: "when_asked" },
        reviewStatus: "approved",
      },
      {
        id: "fact-smoking",
        category: "social_history",
        topics: ["smoke", "smoking", "cigarettes", "tobacco"],
        groundTruth: {
          finding: "present",
          description: "Smokes 1 pack of cigarettes daily for 30 years",
        },
        awareness: "knows",
        layPhrasing: {
          answer: "I still smoke about a pack a day.",
        },
        disclosure: { strategy: "when_asked" },
        reviewStatus: "approved",
      },
    ],
    clinicalAssessment: {
      expectedDiagnosis: "Acute Coronary Syndrome (NSTEMI / Unstable Angina)",
      differentialDiagnoses: [
        "Acute Coronary Syndrome",
        "Pulmonary Embolism",
        "Aortic Dissection",
      ],
      correctNextStep: {
        description: "Immediate 12-lead ECG, serial troponins, and aspirin",
        urgency: "immediate",
      },
      essentialFactIds: ["fact-onset", "fact-meds", "fact-smoking"],
      redFlags: [
        {
          factId: "fact-rf-radiation",
          rationale: "Left arm/jaw radiation strongly increases likelihood of myocardial ischemia.",
        },
        {
          factId: "fact-rf-diaphoresis",
          rationale: "Diaphoresis with dyspnea signals high-risk acute coronary presentation.",
        },
      ],
      reviewStatus: "approved",
    },
  },
  personalities: [
    {
      id: "stoic",
      type: "stoic",
      label: "Stoic",
      openingLine: "It's probably just indigestion from breakfast, doc.",
      behaviour: {
        speakingStyle: { verbosity: "terse", register: "plain" },
        emotionalBaseline: "neutral",
        disclosureWillingness: "guarded",
        typicalReactions: [],
      },
      voice: {
        profile: {
          timbre: "low",
          speakingRate: 1,
          locale: "en-US",
          ageImpression: "middle_aged",
        },
        emotionalExpression: { intensity: 0.4 },
      },
    },
  ],
  defaultPersonalityId: "stoic",
};

test("semantic scoring discriminates thorough vs rushed vs off-topic consultations", async () => {
  const thoroughResult = await evaluateConsultationSession(
    {
      patientCaseV1: ACS_CASE_FIXTURE,
      transcript: [
        {
          speaker: "patient",
          text: "It's probably just indigestion from breakfast, doc. Just some chest tightness.",
        },
        {
          speaker: "doctor",
          text: "I'm sorry you're dealing with that, Frank, and I'm glad you came in. Can you tell me more about when the tightness started and how severe it feels?",
        },
        {
          speaker: "patient",
          text: "It started about two hours ago when I walked up the hill. Feels like a heavy pressure, maybe 7 out of 10.",
        },
        {
          speaker: "doctor",
          text: "Does the pain radiate to your left arm, shoulder, or jaw, and have you had any cold sweats or shortness of breath?",
        },
        {
          speaker: "patient",
          text: "Yes, my left shoulder and jaw ached, and I broke out in a cold sweat with mild shortness of breath.",
        },
        {
          speaker: "doctor",
          text: "Thank you for sharing that. Do you take any medications for blood pressure or heart conditions, have any drug allergies, or smoke?",
        },
        {
          speaker: "patient",
          text: "I take lisinopril for blood pressure, have no allergies, and still smoke a pack a day.",
        },
        {
          speaker: "doctor",
          text: "Because of the chest pressure, radiation, and sweating, I want to make sure you are safe. We will do an immediate 12-lead ECG and troponin blood tests right now.",
        },
      ],
    },
    { env: {} }
  );

  const rushedResult = await evaluateConsultationSession(
    {
      patientCaseV1: ACS_CASE_FIXTURE,
      transcript: [
        {
          speaker: "patient",
          text: "It's probably just indigestion from breakfast, doc. Just some chest tightness.",
        },
        {
          speaker: "doctor",
          text: "Okay, when did the indigestion start?",
        },
        {
          speaker: "patient",
          text: "About two hours ago after walking.",
        },
        {
          speaker: "doctor",
          text: "Probably acid reflux. Take some antacids and see how it goes.",
        },
      ],
    },
    { env: {} }
  );

  const offTopicResult = await evaluateConsultationSession(
    {
      patientCaseV1: ACS_CASE_FIXTURE,
      transcript: [
        {
          speaker: "patient",
          text: "It's probably just indigestion from breakfast, doc. Just some chest tightness.",
        },
        {
          speaker: "doctor",
          text: "Hello! Nice weather outside today, right?",
        },
        {
          speaker: "patient",
          text: "Uh, I guess so.",
        },
      ],
    },
    { env: {} }
  );

  for (const res of [thoroughResult, rushedResult, offTopicResult]) {
    assert.ok(SessionEvaluationResultSchema.safeParse(res).success);
  }

  // (a) Thorough, empathetic consultation covering red flags
  assert.ok(
    thoroughResult.overallScore >= 75,
    `Expected thorough score >= 75, got ${thoroughResult.overallScore}`
  );
  assert.equal(thoroughResult.factCoverage.redFlagsTotal, 2);
  assert.equal(thoroughResult.factCoverage.redFlagsElicited, 2);
  assert.ok(
    thoroughResult.skillsDemonstrated.length >= 3,
    `Expected >= 3 demonstrated skills, got ${thoroughResult.skillsDemonstrated.length}`
  );
  assert.ok(
    thoroughResult.skillsDemonstrated.some((s) =>
      /red-flag/i.test(s.skill)
    ),
    "Expected red-flag screening in skillsDemonstrated"
  );

  // (b) Rushed/incomplete consultation missing red flags
  assert.ok(
    rushedResult.overallScore <= thoroughResult.overallScore - 25,
    `Expected rushed (${rushedResult.overallScore}) to score at least 25 points lower than thorough (${thoroughResult.overallScore})`
  );
  assert.equal(rushedResult.factCoverage.redFlagsElicited, 0);
  assert.ok(
    rushedResult.skillsToWorkOn.some(
      (s) => s.priority === "high" && /red flag/i.test(s.skill)
    ),
    "Expected missed red flags explicitly listed with high priority in skillsToWorkOn"
  );

  // (c) Off-topic/minimal transcript
  assert.ok(
    offTopicResult.overallScore < 35,
    `Expected off-topic score < 35, got ${offTopicResult.overallScore}`
  );
  assert.equal(
    offTopicResult.skillsDemonstrated.length,
    0,
    "Expected zero hallucinated praise on off-topic transcript"
  );
  assert.ok(offTopicResult.skillsToWorkOn.length >= 2);
});

test("evaluates cleanly against a real production LoadedProductionCase", async () => {
  const cases = listProductionCases();
  assert.ok(cases.length > 0, "Expected at least one production case");
  const loaded = loadProductionCase(cases[0].key);
  assert.ok(!("error" in loaded), "Expected production case to load cleanly");

  const result = await evaluateConsultationSession(
    {
      loadedCase: loaded,
      transcript: [
        { speaker: "patient", text: loaded.openingLine },
        { speaker: "doctor", text: "Hello there, how is the weather?" },
      ],
    },
    { env: {} }
  );

  assert.ok(SessionEvaluationResultSchema.safeParse(result).success);
  assert.ok(result.overallScore < 35);
  assert.equal(result.skillsDemonstrated.length, 0);
});
