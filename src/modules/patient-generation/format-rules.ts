import { PATIENT_CASE_SCHEMA } from "../patient-case/validate";

/**
 * Plain-language statements of every B1 rule that the Gemini response schema
 * cannot carry. The converter reports these constraints (see llm/schema.ts),
 * and every one must be stated here. Tests enforce that. Regex strings are read
 * from the B1 schema, so the text cannot drift from the validator.
 */

/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- reads a JSON Schema by key */
type Json = Record<string, any>;
const schema = PATIENT_CASE_SCHEMA as Json;

const pattern = {
  id: schema.$defs.id.pattern as string,
  topicTag: schema.$defs.tag.pattern as string,
  freeTag: schema.$defs.freeTag.pattern as string,
  languageTag: schema.$defs.languageTag.pattern as string,
  timestamp: schema.$defs.timestamp.pattern as string,
  bloodPressure: schema.$defs.studentBrief.properties.vitals.properties.bp.pattern as string,
};

export interface FormatRule {
  /** Short name, used in tests and logs. */
  name: string;
  /** Regex strings from the B1 schema that this rule covers. */
  patterns?: string[];
  /** Schema keywords the converter drops that this rule covers. */
  keywords?: string[];
  /** One short line for the prompt. */
  text: string;
  /**
   * "code" when TypeScript sets or repairs the value itself (stampProvenance,
   * repairModelOutput), so the prompt does not need to mention it.
   */
  handledBy?: "prompt" | "code";
  /** Valid values, checked against `patterns` by the tests. */
  validExamples?: { pattern: string; values: string[] }[];
}

export const FORMAT_RULES: FormatRule[] = [
  {
    name: "ids",
    patterns: [pattern.id],
    text: 'ids: lowercase, digits, "-", "_"; references use existing ids.',
    validExamples: [{ pattern: pattern.id, values: ["fact-pain-onset", "objective-1"] }],
  },
  {
    name: "tags",
    patterns: [pattern.topicTag, pattern.freeTag],
    text: 'topics, skills, personality types, triggers: lowercase snake_case (e.g. "chest_pain").',
    validExamples: [
      { pattern: pattern.topicTag, values: ["chest_pain"] },
      { pattern: pattern.freeTag, values: ["poor_historian"] },
    ],
  },
  {
    name: "formats",
    patterns: [pattern.languageTag, pattern.bloodPressure],
    text: 'language tags like "en" or "en-GB"; blood pressure like "120/80".',
    validExamples: [
      { pattern: pattern.languageTag, values: ["en", "en-GB"] },
      { pattern: pattern.bloodPressure, values: ["120/80"] },
    ],
  },
  {
    name: "timestamps",
    patterns: [pattern.timestamp],
    text: "timestamps are set by the generator.",
    handledBy: "code",
    validExamples: [{ pattern: pattern.timestamp, values: ["2026-11-28T09:00:00Z"] }],
  },
  {
    name: "disclosure",
    keywords: ["allOf", "if", "then", "else", "not"],
    text: "every strategy except volunteer needs topics; only when_pressed has minProbes (at least 1).",
  },
  {
    name: "lay-phrasing",
    keywords: ["allOf", "if", "then"],
    text: 'awareness "knows" needs layPhrasing.answer; "unknown_to_patient" needs unknownAnswer.',
  },
  {
    name: "interviewee",
    keywords: ["if", "then", "not"],
    text: "non-self interviewee: needs age, sex and voice, and intervieweeKnowledge on every fact (unknown needs unknownAnswer); under-2s need one; parents 15+ years older.",
  },
  {
    name: "required-content",
    keywords: ["contains", "minContains", "if", "then"],
    text: "a chief_complaint fact; specialist needs metadata.specialty.",
  },
  {
    name: "structure",
    keywords: ["uniqueItems", "additionalProperties"],
    text: "no afterFactIds loops, duplicate list entries or extra fields.",
  },
];

/** Renders the short rules section. Rules handled by code are not sent. */
export function patientCaseFormatRules(): string {
  const lines = FORMAT_RULES.filter((r) => r.handledBy !== "code").map((r, i) => `${i + 1}. ${r.text}`);
  return ["Rules the validator enforces:", ...lines].join("\n");
}
