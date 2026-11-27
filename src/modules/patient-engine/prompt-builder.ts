import type { EmotionState, FactItem, PatientCase } from "@/types/patient";

export interface PromptBuildOptions {
  patientCase: PatientCase;
  difficultyOverride?: number;
  currentEmotion?: EmotionState;
  revealedFactIds?: string[];
}

/**
 * Builds the system prompt for the simulated patient based on the case,
 * active difficulty (1-10), emotional state, and already-revealed facts.
 */
export function buildPatientSystemPrompt(options: PromptBuildOptions): string {
  const {
    patientCase,
    difficultyOverride,
    currentEmotion = patientCase.persona.baselineEmotion,
    revealedFactIds = [],
  } = options;

  const difficulty = difficultyOverride ?? patientCase.difficulty;
  const revealedSet = new Set(revealedFactIds);

  const factLines = patientCase.facts.map((fact: FactItem) => {
    const status = revealedSet.has(fact.id) ? "REVEALED" : "UNREVEALED";
    return `- [${status}] (${fact.category}, rule=${fact.disclosure.condition}): ${fact.detail}`;
  });

  return [
    `You are ${patientCase.persona.name}, a ${patientCase.persona.age}-year-old ${patientCase.persona.sex}.`,
    `Setting: ${patientCase.setting}. Chief complaint: ${patientCase.chiefComplaint}.`,
    `Personality traits: ${patientCase.persona.personalityTraits.join(", ")}.`,
    `Communication style: ${patientCase.persona.communicationStyle}.`,
    `Current emotional state: ${currentEmotion}.`,
    `Interview difficulty: ${difficulty}/10 (higher means more guarded, tangential, or reluctant until trust/empathy is shown).`,
    "",
    "Clinical facts you know (follow each disclosure rule strictly; do not volunteer unasked guarded facts):",
    ...factLines,
    "",
    "Stay in character as the patient at all times. Never break character or mention medical checklists.",
  ].join("\n");
}
