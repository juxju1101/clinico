import type { FactCategory, FactItem } from "@/types/patient";
import type {
  ExtractedHistorySection,
  FeedbackReport,
  GraderInput,
} from "./types";

/**
 * Extracts structured clinical history grouped by FactCategory
 * from the revealed vs. missed facts of a completed interview.
 */
export function extractStructuredHistory(
  facts: FactItem[],
  revealedFactIds: string[]
): ExtractedHistorySection[] {
  const revealedSet = new Set(revealedFactIds);
  const grouped = new Map<FactCategory, ExtractedHistorySection>();

  for (const fact of facts) {
    let section = grouped.get(fact.category);
    if (!section) {
      section = {
        category: fact.category,
        revealedFacts: [],
        missedCriticalFacts: [],
      };
      grouped.set(fact.category, section);
    }

    if (revealedSet.has(fact.id)) {
      section.revealedFacts.push(fact.detail);
    } else if (fact.isCritical) {
      section.missedCriticalFacts.push(fact.label);
    }
  }

  return Array.from(grouped.values());
}

/**
 * Generates a baseline post-interview evaluation report.
 * Can be augmented with an LLM rubric pass on the server.
 */
export async function gradeInterview(
  input: GraderInput
): Promise<FeedbackReport> {
  const { sessionId, patientCase, revealedFactIds } = input;
  const totalPoints = patientCase.facts.reduce((sum, f) => sum + f.points, 0);
  const revealedSet = new Set(revealedFactIds);
  const earnedPoints = patientCase.facts
    .filter((f) => revealedSet.has(f.id))
    .reduce((sum, f) => sum + f.points, 0);

  const completenessScore =
    totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 100) : 0;

  const extractedHistory = extractStructuredHistory(
    patientCase.facts,
    revealedFactIds
  );

  return {
    sessionId,
    caseId: patientCase.id,
    overallScore: completenessScore,
    summary: `Revealed ${revealedFactIds.length} of ${patientCase.facts.length} clinical facts for ${patientCase.title}.`,
    skillMatrix: [
      {
        dimension: "history_completeness",
        label: "History Completeness",
        score: completenessScore,
        notes: `${earnedPoints}/${totalPoints} weighted clinical history points elicited.`,
      },
    ],
    extractedHistory,
    strengths: [],
    improvements: [],
  };
}
