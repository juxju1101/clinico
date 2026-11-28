import { difficultyGuideline } from "./difficulty";
import { patientCaseFormatRules } from "./format-rules";
import { formatRetryFeedback, type RetryContext } from "./feedback";
import type { GenerationRequest } from "./request";

/**
 * Prompt for generating a patient CASE (the hidden ground truth plus the
 * personalities that portray it). This is separate from the conversational
 * patient-agent prompt, which will be written in B3 to play the case.
 */

export const GENERATION_PROMPT_VERSION = "b2-prompt-9";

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
- Add the condition-specific history a clinician would take: facts that separate differentials, gauge severity, show risk factors and decide the next step. Findings may be positive or negative (finding "absent"); include at least one absent finding; not every fact points to the diagnosis; no filler. Use awareness "unknown_to_patient" only when the speaker cannot know.
- For children, include caregiver observations of appetite and fluid intake, and of sleep and activity where relevant.
- History alone often cannot confirm the diagnosis. correctNextStep must follow from the facts; if exams or tests are needed, learning objectives include identifying them, not a definitive diagnosis.
- essentialFactIds and redFlags rest on these facts.

Disclosure
- when_pressed: only after minProbes follow-ups. explicit_only: only when the topic is named directly.

Speakers
- A personality changes how the patient speaks, reacts and discloses, never the facts. Use clinically relevant behaviour. Requested behaviours appear in the default personality's type.
- profile.sex is never unspecified. Facts and background fit the patient's age and sex.
- If someone else answers, add an interviewee with own name, behaviour and voice; caregivers report what they observed. Then EVERY fact needs intervieweeKnowledge.
- Each voice's ageImpression fits its speaker's age (personality voices: the patient; interviewee.voice: the interviewee).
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
  if (request.department !== undefined) {
    lines.push(`Department (required): ${request.department}`);
  } else {
    lines.push("Department: not specified. Choose ER, GP or specialist (with a specialty) to suit the scenario.");
  }
  if (request.specialty) {
    lines.push(`Specialty (required): ${request.specialty}.`);
  }
  if (request.difficulty !== undefined) {
    lines.push(`Difficulty (required): ${request.difficulty} of 10`);
    lines.push(`  At this level: ${difficultyGuideline(request.difficulty)}.`);
  } else {
    lines.push("Difficulty: not specified. Choose a level from 1 to 10, set difficulty to it, and write the case to match it.");
    lines.push(`  Guide: 1-3 ${difficultyGuideline(1)}; 4-6 ${difficultyGuideline(5)}; 7-10 ${difficultyGuideline(8)}.`);
  }

  if (request.age !== undefined) {
    lines.push(`Patient age (required): ${request.age}.`);
  } else {
    lines.push("Age: not specified. Choose an age that suits the scenario.");
  }
  if (request.sex !== undefined) {
    lines.push(`Patient sex (required): ${request.sex}.`);
  } else {
    lines.push("Sex: not specified. Choose a sex that is medically appropriate for the scenario.");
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

  if (request.promptHint) {
    lines.push(`Clinical focus / chief complaint hint: ${request.promptHint}.`);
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
  lines.push("Keep all text fields concise (1-2 short sentences) and clinically focused; avoid filler prose.");

  const feedbackBlock = retry ? `\n\n${formatRetryFeedback(retry)}` : "";

  return {
    system: `${SYSTEM_PROMPT}\n\n${patientCaseFormatRules()}`,
    user: `${lines.join("\n")}${feedbackBlock}`,
    version: GENERATION_PROMPT_VERSION,
  };
}
