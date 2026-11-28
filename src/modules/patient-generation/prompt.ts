import { difficultyGuideline } from "./difficulty";
import { patientCaseFormatRules } from "./format-rules";
import { formatRetryFeedback, type RetryContext } from "./feedback";
import { AGE_GROUP_RANGES, type GenerationRequest } from "./request";

/**
 * Prompt for generating a patient CASE (the hidden ground truth plus the
 * personalities that portray it). This is separate from the conversational
 * patient-agent prompt, which will be written in B3 to play the case.
 */

export const GENERATION_PROMPT_VERSION = "b2-prompt-6";

export interface GenerationPrompt {
  system: string;
  user: string;
  version: string;
}

const SYSTEM_PROMPT = `Write one patient case for a history-taking simulator as JSON.

Medicine
- Build the history around the intended diagnosis, difficulty and learning objectives; keep it plausible and consistent.
- medical.facts is the ground truth: groundTruth is the clinical fact, layPhrasing is how the speaker says it. Medical details belong in facts, not personalBackground.
- Cover every history area: chief complaint and its history, associated symptoms, past medical/surgical history, medication, allergies, family history, social history/lifestyle.
- Each fact has a clinical purpose: diagnostic clue, risk factor, differential, relevant negative (finding "absent") or plausible background. Not every fact points to the diagnosis; no filler. Use awareness "unknown_to_patient" only when the speaker cannot know.
- essentialFactIds, redFlags and learning objectives rest on these facts.

Disclosure
- when_pressed: only after minProbes follow-ups. explicit_only: only when the topic is named directly.

Speakers
- A personality changes how the patient speaks, reacts and discloses, never the facts. Use clinically relevant behaviour. Requested behaviours appear in the default personality's type.
- If someone else answers, add an interviewee with own behaviour; caregivers report what they observed.
- Match vocabulary to the speaker's age. Do not infer communication ability from age alone.

Difficulty
- Difficulty changes how hard the history is to obtain, not how complete it is: always write a complete, realistic history. Easier: clear clues. Harder: subtle, ambiguous ones. Requested age and behaviour apply at every level.

Requested values, including given history, are mandatory. No real people or organisations.`;

export function buildGenerationPrompt(
  request: GenerationRequest,
  retry?: RetryContext
): GenerationPrompt {
  const lines: string[] = [];

  lines.push(`Mode: ${request.mode}`);
  lines.push(`Department (required): ${request.department}`);
  lines.push(`Difficulty (required): ${request.difficulty} of 10`);
  lines.push(`  At this level: ${difficultyGuideline(request.difficulty)}.`);

  if (request.ageGroup !== undefined) {
    const [low, high] = AGE_GROUP_RANGES[request.ageGroup];
    lines.push(`Age group (required): ${request.ageGroup}, ages ${low}-${high}.`);
  } else {
    lines.push("Age group: not specified. Choose an age that suits the scenario.");
  }
  if (request.age !== undefined) {
    lines.push(`Exact age (required): ${request.age}.`);
  }

  if (request.behaviours && request.behaviours.length > 0) {
    lines.push(
      `Patient behaviour (required): ${request.behaviours.map((b) => `"${b}"`).join(", ")}. The default personality's type or label must contain each of these words.`
    );
  } else {
    lines.push("Patient behaviour: not specified. Choose clinically relevant communication behaviour(s) that suit the scenario.");
  }

  if (request.intervieweeRelationship !== undefined) {
    lines.push(`Interviewee (required): ${request.intervieweeRelationship}.`);
  } else {
    lines.push("Interviewee: not specified. Use a caregiver if the patient cannot give their own history; otherwise choose what suits the scenario.");
  }

  if (request.condition) lines.push(`Medical condition (required): ${request.condition}.`);
  if (request.symptoms?.length) {
    lines.push(`Symptoms that must be present (required): ${request.symptoms.map((s) => `"${s}"`).join("; ")}.`);
  }
  if (request.history?.length) {
    lines.push(`Medical history that must be present (required): ${request.history.map((h) => `"${h}"`).join("; ")}.`);
  }
  if (request.learningObjectives?.length) {
    lines.push(`Learning objectives to cover (required): ${request.learningObjectives.map((o) => `"${o}"`).join("; ")}.`);
  }
  if (request.additionalInstructions) {
    lines.push(`Additional instructions from the teacher: ${request.additionalInstructions}`);
  }
  if (request.mode === "student") {
    lines.push("Everything not listed above is the generator's choice.");
  } else {
    lines.push("Anything not listed above is the generator's choice.");
  }

  const feedbackBlock = retry ? `\n\n${formatRetryFeedback(retry)}` : "";

  return {
    system: `${SYSTEM_PROMPT}\n\n${patientCaseFormatRules()}`,
    user: `${lines.join("\n")}${feedbackBlock}`,
    version: GENERATION_PROMPT_VERSION,
  };
}
