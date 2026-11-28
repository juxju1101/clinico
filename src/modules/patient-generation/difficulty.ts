import type { PatientCaseV1 } from "../patient-case/types";

/**
 * Structural difficulty, for DEBUGGING ONLY. It never accepts or rejects a
 * case and never replaces the requested difficulty.
 *
 * Structural difficulty. The score reads only the case's structure: how many
 * facts there are, how much must be asked for, how many follow-ups it takes,
 * how many facts the interviewee cannot report, how guarded the personalities
 * are, and whether someone else is answering. It never reads age or personality
 * type, so those cannot change difficulty on their own.
 */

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

/**
 * Qualitative guidance for the generator prompt. It describes how hard the
 * history is to obtain, never how complete it is: every case keeps a complete,
 * realistic history. There are no fact-count or percentage targets.
 */
export function difficultyGuideline(difficulty: number): string {
  if (difficulty <= 3) return "typical symptoms, clear descriptions, straightforward communication";
  if (difficulty <= 6) return "some ambiguity, additional medical history, follow-up questions needed";
  return "complex or atypical presentation, communication challenges, incomplete or indirect answers";
}

/**
 * Maps a requested difficulty (1-10 or null/undefined for auto) to a fitting
 * default personalityId when no explicit personalityId was provided.
 */
export function personalityForDifficulty(difficulty?: number | null): string {
  if (difficulty === undefined || difficulty === null) {
    return "cooperative";
  }
  const level = Math.min(10, Math.max(1, Math.round(difficulty)));
  if (level <= 3) {
    return level === 2 ? "talkative" : "cooperative";
  }
  if (level <= 6) {
    return level === 4 ? "anxious" : "guarded-minimalist";
  }
  if (level >= 9) return "evasive";
  if (level === 8) return "guarded";
  return "defensive";
}

/**
 * Maps an explicit difficulty (1-10) to a single-word behaviour hint compatible
 * with prompt/preference checking, or undefined when difficulty is auto.
 */
export function behaviourForDifficulty(difficulty?: number | null): string | undefined {
  if (difficulty === undefined || difficulty === null) {
    return undefined;
  }
  const id = personalityForDifficulty(difficulty);
  return id === "guarded-minimalist" ? "guarded" : id;
}
