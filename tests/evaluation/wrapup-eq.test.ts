import assert from "node:assert/strict";
import test from "node:test";
import {
  evaluateConsultationSession,
  SessionEvaluationResultSchema,
} from "@/lib/session-evaluation";
import { resolveDiscoveredFactIds } from "@/hooks/useResultSession";
import type { PatientCaseV1 } from "@/modules/patient-case/types";
import type { FactItem } from "@/types/patient";

const ORTHO_CASE_FIXTURE: PatientCaseV1 = {
  schemaVersion: "1.0.0",
  metadata: {
    id: "fixture-ortho-heel-pain",
    title: "Chronic Heel Pain in 42y Nurse",
    creationSource: "predefined",
    department: "GP",
    specialty: "Family Medicine",
    createdAt: "2026-11-28T00:00:00.000Z",
    revision: 1,
    medicalReview: { status: "approved" },
  },
  profile: {
    name: "Elena Bauer",
    age: 42,
    sex: "female",
    occupation: "Ward nurse",
    personalBackground: "Works 12-hour shifts on her feet.",
    preferredLanguage: "en-US",
  },
  difficulty: 4,
  studentBrief: {
    setting: "Primary Care Clinic",
    referralReason: "Right heel pain worse with first steps in the morning",
    vitals: { bp: "120/76", hr: 72, rr: 14, tempC: 36.6, spo2: 99 },
  },
  learningObjectives: [
    {
      id: "lo-ortho-1",
      area: "clinical_reasoning",
      skill: "Plantar Fasciitis Assessment & Referral",
      description: "Recognize plantar fasciitis and arrange orthotics/referral.",
    },
  ],
  medical: {
    facts: [
      {
        id: "fact-morning-pain",
        category: "timing",
        topics: ["morning", "first steps", "heel", "pain"],
        groundTruth: {
          finding: "present",
          description: "Sharp heel pain worst on first steps out of bed",
        },
        awareness: "knows",
        layPhrasing: {
          answer: "The first few steps out of bed in the morning are sharp and awful.",
        },
        disclosure: { strategy: "when_asked" },
        reviewStatus: "approved",
      },
      {
        id: "fact-standing-shifts",
        category: "social_history",
        topics: ["work", "standing", "shifts", "shoes"],
        groundTruth: {
          finding: "present",
          description: "Stands 12 hours daily in worn-out sneakers",
        },
        awareness: "knows",
        layPhrasing: {
          answer: "I stand for twelve hours a shift in old flat sneakers.",
        },
        disclosure: { strategy: "when_asked" },
        reviewStatus: "approved",
      },
      {
        id: "fact-no-numbness",
        category: "associated_symptom",
        topics: ["numbness", "tingling", "swelling", "fever"],
        groundTruth: {
          finding: "absent",
          description: "No numbness, swelling, or fever",
        },
        awareness: "knows",
        layPhrasing: {
          answer: "No numbness, tingling, or fever—just the sole of my heel.",
        },
        disclosure: { strategy: "when_asked" },
        reviewStatus: "approved",
      },
    ],
    clinicalAssessment: {
      expectedDiagnosis: "Plantar Fasciitis",
      differentialDiagnoses: [
        "Plantar Fasciitis",
        "Calcaneal Stress Fracture",
        "Achilles Tendinopathy",
      ],
      correctNextStep: {
        description:
          "Orthopedics referral for custom shoe insoles/orthotics and stretching physiotherapy",
        urgency: "routine",
      },
      essentialFactIds: ["fact-morning-pain", "fact-standing-shifts"],
      redFlags: [],
      reviewStatus: "approved",
    },
  },
  personalities: [
    {
      id: "anxious",
      type: "anxious",
      label: "Anxious",
      openingLine:
        "I'm worried my heel pain means I won't be able to work my nursing shifts.",
      behaviour: {
        speakingStyle: { verbosity: "moderate", register: "plain" },
        emotionalBaseline: "anxious",
        disclosureWillingness: "forthcoming",
        typicalReactions: [],
      },
      voice: {
        profile: {
          timbre: "medium",
          speakingRate: 1,
          locale: "en-US",
          ageImpression: "adult",
        },
        emotionalExpression: { intensity: 0.6 },
      },
    },
  ],
  defaultPersonalityId: "anxious",
};

const URGENT_ACS_FIXTURE: PatientCaseV1 = {
  schemaVersion: "1.0.0",
  metadata: {
    id: "fixture-urgent-acs",
    title: "Urgent Chest Pressure",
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
    personalBackground: "Smoker",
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
      id: "lo-acs-1",
      area: "clinical_reasoning",
      skill: "ACS Triage",
      description: "Screen red flags and escalate immediately.",
    },
  ],
  medical: {
    facts: [
      {
        id: "rf-radiation",
        category: "associated_symptom",
        topics: ["radiation", "left arm", "shoulder", "jaw"],
        groundTruth: {
          finding: "present",
          description: "Pain radiates to left shoulder and jaw",
        },
        awareness: "knows",
        layPhrasing: { answer: "My left shoulder and jaw hurt too." },
        disclosure: { strategy: "when_asked" },
        reviewStatus: "approved",
      },
      {
        id: "rf-diaphoresis",
        category: "associated_symptom",
        topics: ["sweat", "diaphoresis", "shortness of breath"],
        groundTruth: {
          finding: "present",
          description: "Cold sweats and shortness of breath",
        },
        awareness: "knows",
        layPhrasing: {
          answer: "I broke out in a cold sweat and felt short of breath.",
        },
        disclosure: { strategy: "when_asked" },
        reviewStatus: "approved",
      },
      {
        id: "hx-smoking",
        category: "social_history",
        topics: ["smoke", "smoking", "cigarettes"],
        groundTruth: {
          finding: "present",
          description: "Smokes 1 pack/day for 30 years",
        },
        awareness: "knows",
        layPhrasing: { answer: "I smoke a pack a day." },
        disclosure: { strategy: "when_asked" },
        reviewStatus: "approved",
      },
    ],
    clinicalAssessment: {
      expectedDiagnosis: "Acute Coronary Syndrome (NSTEMI)",
      differentialDiagnoses: [
        "Acute Coronary Syndrome",
        "Pulmonary Embolism",
        "Aortic Dissection",
      ],
      correctNextStep: {
        description: "Immediate 12-lead ECG, serial troponins, and aspirin",
        urgency: "immediate",
      },
      essentialFactIds: ["hx-smoking"],
      redFlags: [
        {
          factId: "rf-radiation",
          rationale: "Shoulder/jaw radiation suggests myocardial ischemia.",
        },
        {
          factId: "rf-diaphoresis",
          rationale: "Diaphoresis with dyspnea indicates high-risk ACS.",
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

test("wrap-up grading rewards accurate diagnosis and niche specialist referral over wrong/unsafe discharge", async () => {
  const orthoTranscript = [
    {
      speaker: "patient" as const,
      text: "I'm worried my heel pain means I won't be able to work my nursing shifts.",
    },
    {
      speaker: "doctor" as const,
      text: "I understand how stressful that feels when you rely on being on your feet. Can you tell me more about when the heel pain is worst and how long it has lasted?",
    },
    {
      speaker: "patient" as const,
      text: "The first few steps out of bed in the morning are sharp and awful. I stand for twelve hours a shift in old flat sneakers.",
    },
    {
      speaker: "doctor" as const,
      text: "Have you had any numbness, tingling, swelling, or fever, and do you take any medications?",
    },
    {
      speaker: "patient" as const,
      text: "No numbness, tingling, or fever—just the sole of my heel.",
    },
    {
      speaker: "doctor" as const,
      text: "That pattern points strongly to plantar fasciitis. Let's arrange an orthopedics referral for custom shoe insoles and stretching exercises.",
    },
  ];

  const accurateOrtho = await evaluateConsultationSession(
    {
      patientCaseV1: ORTHO_CASE_FIXTURE,
      transcript: orthoTranscript,
      doctorWrapUp: {
        findingsKeywords: ["morning heel pain", "12-hour standing shifts", "worn sneakers"],
        suspectedDiagnosis: "Plantar Fasciitis",
        dispositionAction: "refer_specialist",
        dispositionNotes: "Orthopedics referral -> custom shoe insoles & stretching",
      },
    },
    { env: {} }
  );

  const unsafeAcsDischarge = await evaluateConsultationSession(
    {
      patientCaseV1: URGENT_ACS_FIXTURE,
      transcript: [
        {
          speaker: "patient",
          text: "It's probably just indigestion from breakfast, doc. Just some chest tightness.",
        },
        {
          speaker: "doctor",
          text: "Does it feel like heartburn after eating?",
        },
        {
          speaker: "patient",
          text: "Maybe, it started two hours ago.",
        },
        {
          speaker: "doctor",
          text: "Take some antacids and rest at home.",
        },
      ],
      doctorWrapUp: {
        findingsKeywords: ["heartburn", "indigestion"],
        suspectedDiagnosis: "Acid Reflux (GERD)",
        dispositionAction: "discharge_home",
        dispositionNotes: "Reassure and send home with antacids",
      },
    },
    { env: {} }
  );

  assert.ok(SessionEvaluationResultSchema.safeParse(accurateOrtho).success);
  assert.ok(SessionEvaluationResultSchema.safeParse(unsafeAcsDischarge).success);

  assert.ok(accurateOrtho.wrapUpEvaluation);
  assert.ok(
    accurateOrtho.wrapUpEvaluation.diagnosisScore >= 80,
    `Expected accurate diagnosisScore >= 80, got ${accurateOrtho.wrapUpEvaluation.diagnosisScore}`
  );
  assert.ok(
    accurateOrtho.wrapUpEvaluation.dispositionScore >= 80,
    `Expected niche specialist dispositionScore >= 80, got ${accurateOrtho.wrapUpEvaluation.dispositionScore}`
  );
  assert.equal(accurateOrtho.wrapUpEvaluation.prematureClosure.wasPremature, false);

  assert.ok(unsafeAcsDischarge.wrapUpEvaluation);
  assert.ok(
    unsafeAcsDischarge.wrapUpEvaluation.diagnosisScore <= 40,
    `Expected wrong diagnosisScore <= 40, got ${unsafeAcsDischarge.wrapUpEvaluation.diagnosisScore}`
  );
  assert.ok(
    unsafeAcsDischarge.wrapUpEvaluation.dispositionScore <= 20,
    `Expected unsafe discharge dispositionScore <= 20, got ${unsafeAcsDischarge.wrapUpEvaluation.dispositionScore}`
  );
  assert.ok(
    unsafeAcsDischarge.overallScore <= 45,
    `Expected unsafe ACS discharge overallScore <= 45, got ${unsafeAcsDischarge.overallScore}`
  );
});

test("premature closure detects ending after 1-2 turns with unscreened red flags as critical", async () => {
  const earlyClose = await evaluateConsultationSession(
    {
      patientCaseV1: URGENT_ACS_FIXTURE,
      transcript: [
        {
          speaker: "patient",
          text: "It's probably just indigestion from breakfast, doc.",
        },
        {
          speaker: "doctor",
          text: "When did your chest tightness start?",
        },
        {
          speaker: "patient",
          text: "About two hours ago.",
        },
      ],
      doctorWrapUp: {
        findingsKeywords: ["chest tightness"],
        suspectedDiagnosis: "Indigestion",
        dispositionAction: "discharge_home",
        dispositionNotes: "Follow up if it gets worse",
      },
    },
    { env: {} }
  );

  assert.ok(earlyClose.wrapUpEvaluation);
  assert.equal(earlyClose.wrapUpEvaluation.prematureClosure.wasPremature, true);
  assert.equal(earlyClose.wrapUpEvaluation.prematureClosure.severity, "critical");
  assert.ok(
    earlyClose.skillsToWorkOn.some(
      (s) => s.priority === "high" && /premature/i.test(s.skill)
    ),
    "Expected high-priority premature closure item in skillsToWorkOn"
  );
});

test("emotional intelligence heuristic distinguishes empathetic lay language from cold jargon-heavy questioning", async () => {
  const highEq = await evaluateConsultationSession(
    {
      patientCaseV1: ORTHO_CASE_FIXTURE,
      transcript: [
        {
          speaker: "patient",
          text: "I'm worried my heel pain means I won't be able to work my nursing shifts.",
        },
        {
          speaker: "doctor",
          text: "I'm sorry you're dealing with this—it makes total sense that you're worried about your shifts. Can you tell me more about how the pain feels first thing in the morning?",
        },
        {
          speaker: "patient",
          text: "The first few steps out of bed are sharp and awful.",
        },
        {
          speaker: "doctor",
          text: "Thank you for sharing that. We'll work step by step to get you comfortable again—do you have any questions about our plan for supportive shoe insoles?",
        },
      ],
    },
    { env: {} }
  );

  const lowEqJargon = await evaluateConsultationSession(
    {
      patientCaseV1: ORTHO_CASE_FIXTURE,
      transcript: [
        {
          speaker: "patient",
          text: "I'm worried my heel pain means I won't be able to work my nursing shifts.",
        },
        {
          speaker: "doctor",
          text: "Any paresthesia, cyanosis, diaphoresis, or dyspnea?",
        },
        {
          speaker: "patient",
          text: "Uh, I don't know what those words mean.",
        },
        {
          speaker: "doctor",
          text: "Take NSAIDs.",
        },
      ],
    },
    { env: {} }
  );

  assert.ok(highEq.emotionalIntelligence);
  assert.ok(lowEqJargon.emotionalIntelligence);
  assert.ok(
    highEq.emotionalIntelligence.score >= 75,
    `Expected high EQ score >= 75, got ${highEq.emotionalIntelligence.score}`
  );
  assert.ok(
    lowEqJargon.emotionalIntelligence.score <= highEq.emotionalIntelligence.score - 25,
    `Expected jargon-heavy cold interview (${lowEqJargon.emotionalIntelligence.score}) to score >= 25 points lower than high EQ (${highEq.emotionalIntelligence.score})`
  );
  assert.ok(
    highEq.emotionalIntelligence.highlights.length >= 1,
    "Expected concrete EQ highlights for empathetic consultation"
  );
  assert.ok(
    lowEqJargon.emotionalIntelligence.growthAreas.some((g) => /jargon/i.test(g)),
    "Expected jargon warning in EQ growthAreas"
  );
});

test("resolveDiscoveredFactIds syncs Fact sheet strictly to elicited facts from evaluation.factCoverage", () => {
  const facts: FactItem[] = [
    {
      id: "f1",
      category: "hpi",
      label: "Heavy menstrual bleeding",
      detail: "Soaking through pads",
      isCritical: true,
      points: 10,
      disclosure: { condition: "when_asked" },
    },
    {
      id: "f2",
      category: "red_flag",
      label: "Exertional dyspnea",
      detail: "Short of breath on stairs",
      isCritical: true,
      points: 15,
      disclosure: { condition: "when_asked" },
    },
    {
      id: "f3",
      category: "pmh",
      label: "No prior anemia",
      detail: "Never told I had anemia",
      isCritical: false,
      points: 5,
      disclosure: { condition: "when_asked" },
    },
  ];

  // Even if storedRevealedFactIds erroneously had all 3 facts, evaluation.factCoverage (1/3) is canonical
  const synced = resolveDiscoveredFactIds(
    facts,
    {
      elicited: [{ id: "f1", label: "Heavy menstrual bleeding", isRedFlag: false }],
      missed: [
        { id: "f2", label: "Exertional dyspnea", isRedFlag: true },
        { id: "f3", label: "No prior anemia", isRedFlag: false },
      ],
      redFlagsElicited: 0,
      redFlagsTotal: 1,
    },
    ["f1", "f2", "f3"]
  );

  assert.deepEqual(synced, ["f1"]);
});
