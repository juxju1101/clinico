import type { PatientCaseV1 } from "../patient-case/types";
import type { ValidationIssue } from "../patient-case/validate";
import type { GenerationRequest } from "./request";

/**
 * Checks that the generated case honours every preference the user set
 * explicitly. Optional preferences that were left out are not checked: the
 * generator chose them. Text matches are deliberately lenient (word coverage,
 * not exact strings) because the model paraphrases.
 */

const STOPWORDS = new Set([
  "the", "and", "with", "for", "from", "that", "this", "has", "had", "are", "was",
  "not", "but", "her", "his", "she", "him", "they", "their", "have", "who", "what",
  "when", "where", "into", "about", "over", "some", "any", "a", "an", "of", "to", "in",
  "on", "by", "is", "be", "or", "as", "at",
]);

/** Minimum share of key words that must appear for a text requirement to count as covered. */
const COVERAGE = 0.6;

export function normalizeText(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function keyWords(text: string): string[] {
  return normalizeText(text)
    .split(" ")
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
}

/** Share of the key words in `phrase` that appear as whole words in `text`. */
export function coverage(phrase: string, text: string): number {
  const words = keyWords(phrase);
  if (words.length === 0) return 1;
  const present = new Set(normalizeText(text).split(" "));
  return words.filter((w) => present.has(w)).length / words.length;
}

export function checkPreferences(request: GenerationRequest, doc: PatientCaseV1): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const fail = (path: string, message: string) => issues.push({ path, message });

  if (request.department !== undefined && doc.metadata.department !== request.department) {
    fail("/metadata/department", `requested ${request.department}, got ${doc.metadata.department}`);
  }

  if (request.specialty && normalizeText(doc.metadata.specialty ?? "") !== normalizeText(request.specialty)) {
    fail("/metadata/specialty", `requested ${request.specialty}, got ${doc.metadata.specialty ?? "no specialty"}`);
  }

  if (request.age !== undefined && doc.profile.age !== request.age) {
    fail("/profile/age", `requested age ${request.age}, got ${doc.profile.age}`);
  }

  if (request.sex !== undefined && doc.profile.sex !== request.sex) {
    fail("/profile/sex", `requested sex ${request.sex}, got ${doc.profile.sex}`);
  }

  if (request.behaviours && request.behaviours.length > 0) {
    const personality = doc.personalities.find((p) => p.id === doc.defaultPersonalityId);
    const described = normalizeText(`${personality?.type ?? ""} ${personality?.label ?? ""}`);
    for (const behaviour of request.behaviours) {
      if (!described.includes(normalizeText(behaviour))) {
        fail(
          `/personalities/${doc.personalities.findIndex((p) => p.id === doc.defaultPersonalityId)}`,
          `requested behaviour "${behaviour}" is not reflected in the default personality's type or label`
        );
      }
    }
  }

  if (request.condition) {
    const diagnosis = doc.medical.clinicalAssessment.expectedDiagnosis;
    if (coverage(request.condition, diagnosis) < COVERAGE) {
      fail("/medical/clinicalAssessment/expectedDiagnosis", `requested condition "${request.condition}" is not the expected diagnosis`);
    }
  }

  const factText = (f: PatientCaseV1["medical"]["facts"][number]) =>
    [f.topics.join(" "), f.groundTruth.description, f.layPhrasing.answer ?? "", f.layPhrasing.unknownAnswer ?? ""].join(" ");

  for (const symptom of request.symptoms ?? []) {
    const covered = doc.medical.facts.some((f) => coverage(symptom, factText(f)) >= COVERAGE);
    if (!covered) fail("/medical/facts", `requested symptom "${symptom}" is not represented by any fact`);
  }

  for (const item of request.history ?? []) {
    const covered = doc.medical.facts.some((f) => coverage(item, factText(f)) >= COVERAGE);
    if (!covered) fail("/medical/facts", `requested history item "${item}" is not represented by any fact`);
  }

  for (const objective of request.learningObjectives ?? []) {
    const covered = doc.learningObjectives.some(
      (o) => coverage(objective, `${o.skill} ${o.description}`) >= COVERAGE
    );
    if (!covered) fail("/learningObjectives", `requested learning objective "${objective}" is not covered`);
  }

  if (request.intervieweeRelationship !== undefined) {
    const actual = doc.interviewee?.relationship ?? "self";
    if (actual !== request.intervieweeRelationship) {
      fail("/interviewee/relationship", `requested interviewee ${request.intervieweeRelationship}, got ${actual}`);
    }
  }

  return issues;
}
