import type { PatientCaseV1, VoiceAgeImpression } from "../../src/modules/patient-case/types";
import { VOICE_AGE_RANGES } from "../../src/modules/patient-case/validate";

/** Voice age impressions the validator accepts for a speaker of this age. */
export function voiceImpressionsFor(age: number): VoiceAgeImpression[] {
  return (Object.keys(VOICE_AGE_RANGES) as VoiceAgeImpression[]).filter(
    (k) => age >= VOICE_AGE_RANGES[k][0] && age <= VOICE_AGE_RANGES[k][1]
  );
}

/**
 * Builds a neutral, valid patient case for structural tests.
 *
 * Nothing here is a clinical example. IDs and text are synthetic, so tests
 * built on this factory stay valid whatever fixtures exist. Each call returns
 * a fresh object, so tests can mutate freely.
 *
 * Layout:
 *   facts:   fact-a (chief complaint, volunteered)
 *            fact-b (absent finding, when_asked)
 *            fact-c (unknown to patient, when_asked)
 *   persona-1: no overrides
 *   persona-2: overrides fact-b with when_pressed (minProbes 2)
 */
export function baseCase(): PatientCaseV1 {
  return {
    schemaVersion: "1.0.0",
    metadata: {
      id: "synthetic-case-alpha",
      title: "Synthetic case alpha",
      creationSource: "predefined",
      department: "ER",
      createdAt: "2026-11-28T09:00:00Z",
      revision: 1,
      medicalReview: { status: "illustrative" },
    },
    profile: {
      name: "Synthetic Person",
      age: 40,
      sex: "female",
      occupation: "Test subject",
      personalBackground: "Neutral synthetic background.",
      preferredLanguage: "en",
    },
    difficulty: 3,
    studentBrief: {
      setting: "Synthetic test bay",
      referralReason: "Synthetic referral reason.",
    },
    learningObjectives: [
      {
        id: "objective-one",
        area: "information_gathering",
        skill: "open_questions",
        description: "Asks open questions.",
      },
    ],
    medical: {
      facts: [
        {
          id: "fact-a",
          category: "chief_complaint",
          topics: ["symptom_alpha"],
          groundTruth: { finding: "present", description: "Synthetic finding A." },
          awareness: "knows",
          layPhrasing: { answer: "Synthetic answer A." },
          disclosure: { strategy: "volunteer" },
          reviewStatus: "illustrative",
        },
        {
          id: "fact-b",
          category: "associated_symptom",
          topics: ["symptom_beta"],
          groundTruth: { finding: "absent", description: "Synthetic denial B." },
          awareness: "knows",
          layPhrasing: { answer: "No, synthetic B." },
          disclosure: { strategy: "when_asked", topics: ["symptom_beta"] },
          reviewStatus: "illustrative",
        },
        {
          id: "fact-c",
          category: "past_medical_history",
          topics: ["history_gamma"],
          groundTruth: {
            finding: "present",
            description: "Synthetic history C.",
            value: 4.8,
            unit: "units",
          },
          awareness: "unknown_to_patient",
          layPhrasing: { unknownAnswer: "I do not know that." },
          disclosure: { strategy: "when_asked", topics: ["history_gamma"] },
          reviewStatus: "illustrative",
        },
      ],
      clinicalAssessment: {
        expectedDiagnosis: "Synthetic diagnosis",
        differentialDiagnoses: ["Synthetic differential"],
        correctNextStep: { description: "Synthetic next step.", urgency: "routine" },
        essentialFactIds: ["fact-a"],
        redFlags: [{ factId: "fact-b", rationale: "Synthetic rationale." }],
        reviewStatus: "illustrative",
      },
    },
    personalities: [
      {
        id: "persona-1",
        type: "neutral_style",
        label: "Neutral",
        openingLine: "Synthetic opening line.",
        behaviour: {
          speakingStyle: { verbosity: "moderate", register: "plain" },
          emotionalBaseline: "neutral",
          disclosureWillingness: "neutral",
          typicalReactions: [
            { trigger: "direct_question", emotion: "neutral", description: "Answers." },
          ],
        },
        voice: {
          profile: {
            timbre: "medium",
            speakingRate: 1,
            locale: "en-GB",
            ageImpression: "adult",
          },
          emotionalExpression: { intensity: 0.2 },
        },
      },
      {
        id: "persona-2",
        type: "guarded_style",
        label: "Guarded",
        openingLine: "Synthetic guarded opening.",
        behaviour: {
          speakingStyle: { verbosity: "terse", register: "colloquial" },
          emotionalBaseline: "defensive",
          disclosureWillingness: "guarded",
          typicalReactions: [
            { trigger: "hard_question", emotion: "defensive", description: "Deflects." },
          ],
        },
        disclosureOverrides: [
          {
            factId: "fact-b",
            disclosure: {
              strategy: "when_pressed",
              topics: ["symptom_beta"],
              minProbes: 2,
            },
          },
        ],
        voice: {
          profile: {
            timbre: "low",
            speakingRate: 0.9,
            locale: "en-GB",
            ageImpression: "middle_aged",
          },
          emotionalExpression: { intensity: 0.5, audibleCues: ["sighing"] },
        },
      },
    ],
    defaultPersonalityId: "persona-1",
  };
}

