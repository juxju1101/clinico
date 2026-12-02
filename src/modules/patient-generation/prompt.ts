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

const SYSTEM_PROMPT = `Write one patient case as compact single-line JSON (no indentation or extra whitespace).

Medicine
- Build the history around the intended diagnosis, difficulty and learning objectives; keep it plausible and consistent.
- medical.facts is the ground truth: groundTruth is the clinical fact, layPhrasing is how the speaker says it. Medical details belong in facts, not personalBackground.
- Cover all 8 areas (≥1 fact each): chief complaint, onset/timing/severity, associated symptoms, past medical/surgical history, medication, allergies (allergy), family history, social history.
- Emit 9–10 crisp facts (all 8 areas + 1–2 differentiators). Add the condition-specific history a clinician would take: facts that separate differentials, gauge severity, show risk factors and decide the next step. Findings may be positive or negative (finding "absent"); ≥1 absent; not every fact points to the diagnosis; no filler. Use "unknown_to_patient" only when the speaker cannot know.
- Keep description & answer ≤12 words, 1 topic tag, 2 differentials, 2 brief objectives; omit optional fields.
- studentBrief.priorHistory: 1–2 on-file diagnoses (e.g. "Hypertension"), [] if healthy/pediatric trauma.
- For children, include caregiver observations of appetite and fluid intake, and of sleep and activity where relevant.
- History alone often cannot confirm the diagnosis. correctNextStep must follow from the facts; if exams or tests are needed, learning objectives include identifying them, not a definitive diagnosis.
- essentialFactIds and redFlags rest on these facts.

Disclosure: when_pressed needs minProbes; explicit_only needs topic named.

Speakers
- Emit 1 personality (length 1, 1 brief reaction); changes tone/disclosure, never the facts. Requested behaviours go in its type.
- profile.sex is never unspecified; facts fit age/sex.
- Non-patient speaker: add interviewee (name, behaviour, voice); caregivers report what they observed. Then EVERY fact needs intervieweeKnowledge.
- Voice ageImpression & vocabulary fit age. Do not infer communication ability from age alone.

Difficulty
- Difficulty changes how hard the history is to obtain, not how complete it is: always write a complete, realistic history. Easier: clear clues. Harder: subtle, ambiguous ones. Requested age and behaviour apply at every level.

Requested values, including given history, are mandatory. No real people/orgs.`;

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
    lines.push("If the patient speaks for themselves, omit interviewee or omit interviewee.age. If the speaker is a proxy, use the proxy’s own plausible age and matching voice profile.");
    if (request.age > 80) {
      lines.push("For this older patient, prefer a self-interview when clinically appropriate. If a proxy is necessary, use an adult relative or caregiver rather than a parent.");
    }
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

const COMPACT_SYSTEM_PROMPT = `Write one patient case as ultra-compact single-line JSON (target ~700-1000 tokens, no whitespace).
- 8-9 facts covering all 8 areas (chief_complaint, onset/timing/severity, associated_symptom, past_medical_history, medication, allergy, family_history, social_history), >=1 absent finding.
- Keep every description & layPhrasing.answer <=8 words, 1 topic tag, 2 differentials, 2 short objectives, omit optional fields.
- studentBrief.priorHistory: 1-2 short items or [].
- 1 personality (length 1, 1 brief reaction). Requested behaviours go in type/label.
- profile.sex is never unspecified. Non-self interviewee needs age, sex, voice, and intervieweeKnowledge on every fact.
- Requested values are mandatory. No real people/orgs.`;

/**
 * Compact prompt used for fast low-latency retries when the primary generation
 * attempt times out or fails validation.
 */
export function buildCompactGenerationPrompt(
  request: GenerationRequest,
  retry?: RetryContext
): GenerationPrompt {
  const lines: string[] = [`Mode: ${request.mode}`];
  if (request.department !== undefined) lines.push(`Department (required): ${request.department}`);
  if (request.specialty) lines.push(`Specialty (required): ${request.specialty}`);
  if (request.difficulty !== undefined) lines.push(`Difficulty (required): ${request.difficulty}/10`);
  if (request.age !== undefined) lines.push(`Patient age (required): ${request.age}`);
  if (request.sex !== undefined) lines.push(`Patient sex (required): ${request.sex}`);
  if (request.behaviours?.length) {
    lines.push(`Patient behaviour (required): ${request.behaviours.map((b) => `"${b}"`).join(", ")}`);
  }
  if (request.intervieweeRelationship !== undefined) {
    lines.push(`Interviewee (required): ${request.intervieweeRelationship}`);
  }
  if (request.promptHint) lines.push(`Chief complaint focus: ${request.promptHint}`);
  if (request.condition) lines.push(`Condition (required): ${request.condition}`);
  if (request.symptoms?.length) lines.push(`Symptoms (required): ${request.symptoms.join("; ")}`);
  if (request.history?.length) lines.push(`History (required): ${request.history.join("; ")}`);
  if (request.learningObjectives?.length) {
    lines.push(`Objectives (required): ${request.learningObjectives.join("; ")}`);
  }
  if (request.additionalInstructions) lines.push(`Instructions: ${request.additionalInstructions}`);
  lines.push("Be ultra-concise (<=8 words per fact/answer) and valid JSON.");

  const feedbackBlock = retry ? `\n\n${formatRetryFeedback(retry)}` : "";
  return {
    system: `${COMPACT_SYSTEM_PROMPT}\n\n${patientCaseFormatRules()}`,
    user: `${lines.join("\n")}${feedbackBlock}`,
    version: GENERATION_PROMPT_VERSION,
  };
}
