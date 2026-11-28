import type { FactCategory, PatientCaseV1 } from "../patient-case/types";
import type { ValidationIssue } from "../patient-case/validate";

/**
 * Medical history completeness. Every case must address each history area
 * with at least one fact. A fact can be an explicit negative (finding "absent")
 * or unknown to the speaker (awareness "unknown_to_patient"). What is not
 * required is a number of facts or any particular medical content.
 *
 * This is a deterministic check on fact categories only. It needs no LLM call.
 */
export interface HistoryArea {
  name: string;
  categories: FactCategory[];
}

export const HISTORY_AREAS: HistoryArea[] = [
  { name: "chief complaint", categories: ["chief_complaint"] },
  { name: "symptom history (onset, timing, severity, modifying factors)", categories: ["onset", "timing", "severity", "aggravating_factor", "relieving_factor"] },
  { name: "associated symptoms or relevant negatives", categories: ["associated_symptom", "symptom", "review_of_systems"] },
  { name: "past medical or surgical history", categories: ["past_medical_history", "surgical_history"] },
  { name: "current medication", categories: ["medication"] },
  { name: "allergies", categories: ["allergy"] },
  { name: "family history", categories: ["family_history"] },
  { name: "social history or lifestyle", categories: ["social_history", "lifestyle"] },
];

export interface AreaCoverage {
  area: string;
  factIds: string[];
}

export function historyCoverage(doc: PatientCaseV1): AreaCoverage[] {
  return HISTORY_AREAS.map((area) => ({
    area: area.name,
    factIds: doc.medical.facts.filter((f) => area.categories.includes(f.category)).map((f) => f.id),
  }));
}

export function checkHistoryCompleteness(doc: PatientCaseV1): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  historyCoverage(doc).forEach((coverage, i) => {
    if (coverage.factIds.length > 0) return;
    const categories = HISTORY_AREAS[i].categories.join(" or ");
    issues.push({
      path: "/medical/facts",
      message: `no fact covers ${coverage.area}: add a fact with category ${categories}. If nothing is relevant, add an explicit negative (finding "absent"); use awareness "unknown_to_patient" only if the speaker cannot know`,
    });
  });
  if (!doc.medical.facts.some((f) => f.groundTruth.finding === "absent")) {
    issues.push({
      path: "/medical/facts",
      message: 'no relevant negative finding: add at least one fact with finding "absent" for a symptom or history item a clinician would ask about',
    });
  }
  return issues;
}
