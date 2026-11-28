/* eslint-disable @typescript-eslint/no-explicit-any -- tests deliberately mutate arbitrary JSON to build invalid cases */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { validatePatientCase } from "../../src/modules/patient-case/validate";
import {
  AWARENESS,
  AUDIBLE_CUES,
  CREATION_SOURCES,
  INTERVIEWEE_KNOWLEDGE,
  DEPARTMENTS,
  DISCLOSURE_STRATEGIES,
  EMOTIONS,
  FACT_CATEGORIES,
  FINDINGS,
  LEARNING_AREAS,
  REVIEW_STATUSES,
  URGENCIES,
} from "../../src/modules/patient-case/types";
import { voiceImpressionsFor } from "../helpers/case-factory";

// Randomised cases from a fixed seed. Valid by construction, so any rejection is a
// validator bug. The seed makes any failure reproducible.

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rng = () => number;

const TOPICS = ["alpha_topic", "beta_topic", "gamma_topic", "delta_topic", "epsilon_topic"];

function makeHelpers(rng: Rng) {
  const int = (lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));
  const pick = <T>(items: readonly T[]): T => items[Math.floor(rng() * items.length)];
  const chance = (p: number) => rng() < p;
  return { int, pick, chance };
}

/**
 * A disclosure rule. Prerequisites only point to lower-index facts, so the
 * prerequisite graph is acyclic by construction.
 */
function randomDisclosure(rng: Rng, index: number): any {
  const { int, pick, chance } = makeHelpers(rng);
  const strategy = pick(DISCLOSURE_STRATEGIES);
  const rule: any = { strategy };
  if (strategy !== "volunteer") {
    const first = pick(TOPICS);
    const second = pick(TOPICS);
    rule.topics = first === second ? [first] : [first, second];
  }
  if (strategy === "when_pressed") rule.minProbes = int(1, 3);
  if (index > 0 && chance(0.3)) rule.afterFactIds = [`gen-fact-${int(0, index - 1)}`];
  if (chance(0.2)) rule.minTrust = int(0, 100);
  if (chance(0.2)) rule.requiresEmpathy = chance(0.5);
  return rule;
}

export function randomCase(rng: Rng): any {
  const { int, pick, chance } = makeHelpers(rng);
  const facts: any[] = [];
  const factCount = int(2, 8);
  for (let i = 0; i < factCount; i++) {
    const awareness = pick(AWARENESS);
    facts.push({
      id: `gen-fact-${i}`,
      category: i === 0 ? "chief_complaint" : pick(FACT_CATEGORIES),
      topics: [pick(TOPICS)],
      groundTruth: { finding: pick(FINDINGS), description: `Synthetic truth ${i}.` },
      awareness,
      layPhrasing:
        awareness === "knows"
          ? { answer: `Synthetic answer ${i}.` }
          : { unknownAnswer: `Synthetic unknown ${i}.` },
      _intervieweeKnowledge: pick(INTERVIEWEE_KNOWLEDGE),
      disclosure: i === 0 ? { strategy: "volunteer" } : randomDisclosure(rng, i),
      reviewStatus: "illustrative",
    });
  }

  const personalityCount = int(1, 4);
  const personalities: any[] = [];
  for (let p = 0; p < personalityCount; p++) {
    const overrides: any[] = [];
    for (let i = 0; i < factCount; i++) {
      if (chance(0.4)) overrides.push({ factId: `gen-fact-${i}`, disclosure: randomDisclosure(rng, i) });
    }
    personalities.push({
      id: `gen-persona-${p}`,
      type: `tag_${int(1, 999)}`,
      label: `Synthetic persona ${p}`,
      openingLine: `Synthetic opening ${p}.`,
      behaviour: {
        speakingStyle: { verbosity: pick(["terse", "moderate", "verbose"]), register: pick(["plain", "colloquial", "formal"]) },
        emotionalBaseline: pick(EMOTIONS),
        disclosureWillingness: pick(["guarded", "neutral", "forthcoming"]),
        typicalReactions: [
          { trigger: `trigger_${int(1, 99)}`, emotion: pick(EMOTIONS), description: "Synthetic reaction." },
        ],
      },
      ...(overrides.length > 0 ? { disclosureOverrides: overrides } : {}),
      voice: {
        profile: {
          timbre: pick(["low", "medium", "high"]),
          speakingRate: int(5, 15) / 10,
          locale: pick(["en-GB", "en-US", "de-DE"]),
          ageImpression: pick(["child", "adolescent", "young_adult", "adult", "middle_aged", "older_adult"]),
        },
        emotionalExpression: {
          intensity: int(0, 10) / 10,
          audibleCues: AUDIBLE_CUES.filter(() => chance(0.2)),
        },
      },
    });
  }

  const essential = Array.from({ length: factCount }, (_, i) => `gen-fact-${i}`).filter(() => chance(0.5));
  const department = pick(DEPARTMENTS);
  const metadata: any = {
    id: `gen-case-${int(1, 999999)}`,
    title: "Synthetic generated case",
    creationSource: pick(CREATION_SOURCES),
    department,
    createdAt: "2026-11-28T09:00:00Z",
    revision: int(1, 5),
    medicalReview: { status: "illustrative" },
  };
  if (department === "specialist") metadata.specialty = "synthetic-specialty";
  if (chance(0.5)) metadata.generation = { generator: "random-test", seed: "seed" };

  const age = int(0, 120);
  // Infants always need a caregiver; older patients sometimes do.
  const withCaregiver = age < 2 || chance(0.2);
  // The heard voice must fit the speaker's age, and generated cases state every sex.
  const caregiverAge = age < 60 ? age + int(18, 40) : int(25, 60);
  const sexes = metadata.generation ? (["female", "male", "intersex"] as const) : (["female", "male", "intersex", "unspecified"] as const);
  if (!withCaregiver) for (const p of personalities) p.voice.profile.ageImpression = pick(voiceImpressionsFor(age));
  const facts2 = facts.map(({ _intervieweeKnowledge, ...fact }) => {
    if (!withCaregiver) return fact;
    const knowledge = _intervieweeKnowledge;
    return {
      ...fact,
      intervieweeKnowledge: knowledge,
      layPhrasing: { ...fact.layPhrasing, unknownAnswer: fact.layPhrasing.unknownAnswer ?? "I'm not sure about that." },
    };
  });

  return {
    schemaVersion: "1.0.0",
    metadata,
    ...(withCaregiver
      ? {
          interviewee: {
            relationship: age < 60 ? pick(["parent", "caregiver", "guardian"] as const) : pick(["caregiver", "guardian"] as const),
            name: "Synthetic Relative",
            age: caregiverAge,
            sex: pick(sexes),
            behaviour: structuredClone(personalities[0].behaviour),
            voice: {
              profile: { timbre: "medium", speakingRate: 1, locale: "en-GB", ageImpression: pick(voiceImpressionsFor(caregiverAge)) },
              emotionalExpression: { intensity: 0.3 },
            },
          },
        }
      : {}),
    profile: {
      name: `Synthetic Person ${int(1, 999)}`,
      age,
      sex: pick(sexes),
      occupation: "Synthetic occupation",
      personalBackground: "Synthetic background.",
      preferredLanguage: "en",
    },
    difficulty: int(1, 10),
    studentBrief: { setting: "Synthetic setting", referralReason: "Synthetic reason." },
    learningObjectives: Array.from({ length: int(1, 3) }, (_, i) => ({
      id: `gen-objective-${i}`,
      area: pick(LEARNING_AREAS),
      skill: `skill_${i}`,
      description: "Synthetic objective.",
    })),
    medical: {
      facts: facts2,
      clinicalAssessment: {
        expectedDiagnosis: "Synthetic diagnosis",
        differentialDiagnoses: Array.from({ length: int(1, 3) }, (_, i) => `Differential ${i}`),
        correctNextStep: { description: "Synthetic next step.", urgency: pick(URGENCIES) },
        essentialFactIds: essential.length > 0 ? essential : ["gen-fact-0"],
        redFlags: chance(0.5) ? [{ factId: "gen-fact-0", rationale: "Synthetic rationale." }] : [],
        reviewStatus: pick(REVIEW_STATUSES.filter((s) => s === "illustrative")),
      },
    },
    personalities,
    defaultPersonalityId: personalities[0].id,
  };
}

/** Applies one targeted corruption and returns the path it must be reported at. */
function corrupt(doc: any, kind: number): string {
  switch (kind % 6) {
    case 0:
      delete doc.profile.name;
      return "/profile";
    case 1:
      doc.medical.clinicalAssessment.essentialFactIds = ["no-such-fact"];
      return "/medical/clinicalAssessment/essentialFactIds/0";
    case 2:
      doc.medical.facts[1].id = doc.medical.facts[0].id;
      return "/medical/facts/1/id";
    case 3:
      doc.medical.facts[0].category = "not_a_category";
      return "/medical/facts/0/category";
    case 4:
      // Cycle: fact 0 and fact 1 depend on each other. Persona 0 must have no overrides.
      doc.personalities[0].disclosureOverrides = [];
      doc.medical.facts[0].disclosure.afterFactIds = [doc.medical.facts[1].id];
      doc.medical.facts[1].disclosure.afterFactIds = [doc.medical.facts[0].id];
      return "/personalities/0";
    default:
      doc.metadata.medicalReview.status = "approved";
      return "/medical/facts/0/reviewStatus";
  }
}

const SEED = 20261128;
const COUNT = 100;

describe("generated cases", () => {
  test(`${COUNT} random valid cases all validate`, () => {
    const rng = mulberry32(SEED);
    for (let n = 0; n < COUNT; n++) {
      const doc = randomCase(rng);
      const result = validatePatientCase(doc);
      assert.equal(
        result.ok,
        true,
        `case ${n} (seed ${SEED}): ${JSON.stringify(result.ok ? [] : result.issues)}`
      );
    }
  });

  test("the generator produces varied cases, not one repeated shape", () => {
    const rng = mulberry32(SEED);
    const shapes = new Set<string>();
    for (let n = 0; n < COUNT; n++) {
      const doc = randomCase(rng);
      shapes.add(`${doc.medical.facts.length}/${doc.personalities.length}/${doc.metadata.department}`);
    }
    assert.ok(shapes.size > 10, `only ${shapes.size} distinct shapes`);
  });

  test(`${COUNT} corrupted cases are each rejected at the expected path`, () => {
    const rng = mulberry32(SEED + 1);
    for (let n = 0; n < COUNT; n++) {
      const doc = randomCase(rng);
      const expectPath = corrupt(doc, Math.floor(rng() * 6));
      const result = validatePatientCase(doc);
      assert.equal(result.ok, false, `case ${n} should be rejected (${expectPath})`);
      const issues = result.ok ? [] : result.issues;
      assert.ok(
        issues.some((i) => i.path === expectPath || i.path.startsWith(`${expectPath}/`)),
        `case ${n}: expected issue at ${expectPath}, got ${JSON.stringify(issues)}`
      );
    }
  });
});
