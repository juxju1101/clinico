import { difficultyTargets } from "./difficulty";
import { patientCaseFormatRules } from "./format-rules";
import { formatRetryFeedback, type RetryContext } from "./feedback";
import { AGE_GROUP_RANGES, type GenerationRequest } from "./request";

/**
 * Prompt for generating a patient CASE (the hidden ground truth plus the
 * personalities that portray it). This is separate from the conversational
 * patient-agent prompt, which will be written in B3 to play the case.
 */

export const GENERATION_PROMPT_VERSION = "b2-prompt-3";

export interface GenerationPrompt {
  system: string;
  user: string;
  version: string;
}

const SYSTEM_PROMPT = `Write one patient case for a medical history-taking simulator as JSON in the response schema (the case, not a conversation).

Medicine
- Make it plausible for the department and internally consistent: symptoms, timeline, history, medication, diagnosis and clinicalAssessment agree.
- medical.facts is the ground truth: groundTruth is the clinical fact, layPhrasing is how the speaker says it. List explicit denials as facts with finding "absent".

Disclosure
- volunteer: said unprompted. when_asked: told when asked about its topics. when_pressed: told only after minProbes follow-ups. explicit_only: told only when the topic is named directly.

Speakers
- A personality changes how the patient speaks, reacts and discloses, never the facts. Use clinically relevant behaviour (e.g. downplaying, anxious, poor historian, reluctant). Requested behaviours must appear in the default personality's type.
- awareness "unknown_to_patient": the patient cannot report the fact.
- If someone else answers (e.g. a parent of an infant), add an interviewee with their own behaviour. Caregivers report what they observed, not what the patient felt.
- Match vocabulary to the speaker's age. Do not infer communication ability from age alone.

Difficulty
- Show difficulty in the structure: more facts, more hidden or pressed facts, unknown answers, prerequisites (afterFactIds) and a more guarded speaker.

Requested values in the user message are mandatory; choose everything else realistically. Use no real names of people or organisations.`;

export function buildGenerationPrompt(
  request: GenerationRequest,
  retry?: RetryContext
): GenerationPrompt {
  const targets = difficultyTargets(request.difficulty);
  const lines: string[] = [];

  lines.push(`Mode: ${request.mode}`);
  lines.push(`Department (required): ${request.department}`);
  lines.push(`Difficulty (required): ${request.difficulty} of 10`);
  lines.push(`  Difficulty targets: ${targets.band}.`);
  lines.push(`  Structure: ${targets.factCount}; ${targets.askedShare}.`);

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
