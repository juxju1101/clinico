import type { PatientCaseV1 } from "../patient-case/types";
import type { ValidationIssue } from "../patient-case/validate";

/**
 * Structural difficulty. The score reads only the case's structure: how many
 * facts there are, how much must be asked for, how many follow-ups it takes,
 * how many facts the interviewee cannot report, how guarded the personalities
 * are, and whether someone else is answering. It never reads age or personality
 * type, so those cannot change difficulty on their own.
 */

export const DIFFICULTY_TOLERANCE = 2;

/** Weights sum to 1. Each component is in [0, 1]. */
const WEIGHTS = {
  factCount: 0.2,
  hiddenShare: 0.15,
  askedShare: 0.15,
  unknownShare: 0.15,
  prerequisites: 0.1,
  guardedness: 0.15,
  intervieweeAnswers: 0.1,
} as const;

export interface DifficultyMeasure {
  /** 1 to 10. */
  score: number;
  components: Record<keyof typeof WEIGHTS, number>;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export function measureDifficulty(doc: PatientCaseV1): DifficultyMeasure {
  const facts = doc.medical.facts;
  const n = facts.length;
  const share = (count: number) => (n === 0 ? 0 : count / n);

  const hidden = facts.filter((f) => f.disclosure.strategy !== "volunteer").length;
  const asked = facts.filter(
    (f) => f.disclosure.strategy === "when_pressed" || f.disclosure.strategy === "explicit_only"
  ).length;
  const unknown = facts.filter(
    (f) => f.awareness === "unknown_to_patient" || f.intervieweeKnowledge === "unknown"
  ).length;
  const prerequisites = facts.reduce((sum, f) => sum + (f.disclosure.afterFactIds?.length ?? 0), 0);
  const guardedness =
    doc.personalities.reduce((sum, p) => {
      const value = { guarded: 1, neutral: 0.5, forthcoming: 0 }[p.behaviour.disclosureWillingness];
      return sum + value;
    }, 0) / doc.personalities.length;
  const intervieweeAnswers = doc.interviewee && doc.interviewee.relationship !== "self" ? 1 : 0;

  const components = {
    factCount: clamp01((n - 2) / 6),
    hiddenShare: share(hidden),
    askedShare: share(asked),
    unknownShare: share(unknown),
    prerequisites: clamp01(prerequisites / 3),
    guardedness,
    intervieweeAnswers,
  };

  const weighted = (Object.keys(WEIGHTS) as (keyof typeof WEIGHTS)[]).reduce(
    (sum, key) => sum + WEIGHTS[key] * components[key],
    0
  );
  const score = Math.min(10, Math.max(1, 1 + 9 * weighted));
  return { score: Math.round(score * 10) / 10, components };
}

export function checkDifficulty(
  doc: PatientCaseV1,
  requested: number,
  tolerance: number = DIFFICULTY_TOLERANCE
): ValidationIssue[] {
  const { score } = measureDifficulty(doc);
  if (Math.abs(score - requested) <= tolerance) return [];
  return [
    {
      path: "/difficulty",
      message: `structural difficulty is ${score} but ${requested} was requested (allowed ±${tolerance}). Adjust the number of facts, how many need asking for, unknown answers, prerequisites, or guardedness.`,
    },
  ];
}

/**
 * Guidance for the generator prompt. These are targets for the model, not the
 * acceptance test. The acceptance test is checkDifficulty.
 */
export function difficultyTargets(difficulty: number): {
  factCount: string;
  askedShare: string;
  band: string;
} {
  const facts = Math.round(2 + (difficulty - 1) * 0.7);
  const asked = Math.round(((difficulty - 1) / 9) * 80);
  const band =
    difficulty <= 3
      ? "clear, typical symptoms; a cooperative, forthcoming patient; few relevant complications; most facts volunteered or easy to elicit"
      : difficulty <= 6
        ? "some atypical or overlapping features; a moderately guarded or distracted patient; several facts that must be asked for; one follow-up needed for some answers"
        : difficulty <= 8
          ? "ambiguous or atypical presentation; a guarded or indirect patient; important facts only revealed after several follow-ups; some prerequisite questions; incomplete recall"
          : "complex, multi-factorial history; a highly guarded, tangential, or emotionally challenging patient; key facts hidden until explicitly asked; partial or unreliable recall; several prerequisites";
  return {
    factCount: `about ${facts} facts (acceptable range ${Math.max(2, facts - 1)}-${facts + 2})`,
    askedShare: `about ${asked}% of facts should need a specific question (when_pressed or explicit_only)`,
    band,
  };
}
