/* eslint-disable @typescript-eslint/no-explicit-any -- merges arbitrary model JSON */
import { PATIENT_CASE_SCHEMA, type ValidationIssue } from "../patient-case/validate";
import { patientCaseFormatRules } from "./format-rules";

/**
 * Targeted correction. When the only problems are missing intervieweeKnowledge
 * or missing history areas, the next attempt asks the model for a small patch
 * instead of a whole new case. The patch is merged in code, which can only ADD:
 * it fills a missing intervieweeKnowledge (and its unknownAnswer) or appends a
 * new fact. It never edits or removes an existing fact, so valid medical
 * information is preserved. The merged case then goes through the normal
 * repair, validation, completeness and preference checks, and counts as one of
 * the bounded attempts. Code never invents clinical content: every added value
 * comes from the model and is validated.
 */

export type PatchKind = "interviewee_knowledge" | "missing_facts";

const KNOWLEDGE_PATH = /^\/medical\/facts\/(\d+)\/intervieweeKnowledge$/;
const LAY_PATH = /^\/medical\/facts\/(\d+)\/layPhrasing$/;

/** Which patch, if any, can fix these issues. Anything else needs a full retry. */
export function patchKindFor(outcome: string, issues: ValidationIssue[]): PatchKind | undefined {
  if (outcome === "incomplete_history") return "missing_facts";
  if (
    outcome === "invalid_case" &&
    issues.length > 0 &&
    issues.every((i) => KNOWLEDGE_PATH.test(i.path) || (LAY_PATH.test(i.path) && /interviewee/i.test(i.message)))
  ) {
    return "interviewee_knowledge";
  }
  return undefined;
}

let cachedSchema: Record<string, unknown> | undefined;

/** The patch the model returns: knowledge for existing facts, and/or new facts (B1 fact shape). */
export function patchResponseSchema(): Record<string, unknown> {
  if (!cachedSchema) {
    cachedSchema = {
      $defs: (PATIENT_CASE_SCHEMA as any).$defs,
      type: "object",
      additionalProperties: false,
      properties: {
        intervieweeKnowledge: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["factId", "value"],
            properties: {
              factId: { type: "string" },
              value: { enum: ["direct", "observed", "unknown"] },
              unknownAnswer: { type: "string", minLength: 1 },
            },
          },
        },
        addFacts: { type: "array", items: { $ref: "#/$defs/fact" } },
      },
    };
  }
  return cachedSchema;
}

export function buildPatchPrompt(
  kind: PatchKind,
  issues: ValidationIssue[],
  doc: unknown,
  extraMissingAreas?: ValidationIssue[]
): { system: string; user: string } {
  const rawDoc = (doc ?? {}) as Record<string, any>;
  const facts: any[] = rawDoc?.medical?.facts ?? [];
  const system = [
    "You repair one problem in an existing patient case for a history-taking simulator.",
    "Return ONLY a JSON patch in the given schema, never the whole case. Do not change, remove or contradict existing facts.",
    "",
    patientCaseFormatRules(),
  ].join("\n");

  let task: string;
  let contextDoc: unknown = doc;

  if (kind === "interviewee_knowledge") {
    const ids = [...new Set(issues.map((i) => facts[Number((KNOWLEDGE_PATH.exec(i.path) ?? LAY_PATH.exec(i.path))?.[1])]?.id).filter(Boolean))];
    const parts = [
      `The interviewee is not the patient. These facts need intervieweeKnowledge: ${ids.join(", ")}.`,
      'For each, return {"factId", "value"} with value "direct" (the interviewee experienced it), "observed" (they saw it from outside) or "unknown" (they cannot report it).',
      'For "unknown", also give unknownAnswer: what the interviewee says, in their own words. Judge from the case; do not change the facts.',
    ];
    if (extraMissingAreas && extraMissingAreas.length > 0) {
      parts.push(
        "",
        "The case is also missing these history areas:",
        ...extraMissingAreas.map((i) => `- ${i.message}`),
        'Return addFacts: one or more facts for each missing area, consistent with the rest of the case, positive or a relevant negative (finding "absent"), each with a new unique id and intervieweeKnowledge.'
      );
    }
    task = parts.join("\n");
    // Send only the fields needed to judge intervieweeKnowledge / missing facts, cutting input tokens.
    contextDoc = {
      profile: rawDoc.profile,
      interviewee: rawDoc.interviewee,
      medical: {
        intendedDiagnosis: rawDoc.medical?.intendedDiagnosis,
        facts: facts.map((f) => ({
          id: f?.id,
          category: f?.category,
          groundTruth: f?.groundTruth,
          layPhrasing: f?.layPhrasing,
          ...(f?.intervieweeKnowledge !== undefined ? { intervieweeKnowledge: f.intervieweeKnowledge } : {}),
        })),
      },
    };
  } else {
    task = [
      "The case is missing these history areas:",
      ...issues.map((i) => `- ${i.message}`),
      'Return addFacts: one or more facts for each missing area, consistent with the rest of the case, positive or a relevant negative (finding "absent"), each with a new unique id.',
      "If the interviewee is not the patient, give each new fact intervieweeKnowledge.",
    ].join("\n");
  }

  return { system, user: `${task}\n\nExisting case (do not repeat it):\n${JSON.stringify(contextDoc)}` };
}

export interface PatchResult {
  doc: unknown;
  applied: string[];
  ignored: string[];
}

/** Merges a patch by adding only. Never edits or removes an existing fact. */
export function applyPatch(doc: unknown, patch: unknown): PatchResult {
  const merged: any = structuredClone(doc);
  const applied: string[] = [];
  const ignored: string[] = [];
  const facts: any[] = merged?.medical?.facts;
  const p: any = patch ?? {};
  if (!Array.isArray(facts)) return { doc: merged, applied, ignored: ["case has no facts list"] };
  const ids = new Set(facts.map((f) => f?.id));

  for (const entry of Array.isArray(p.intervieweeKnowledge) ? p.intervieweeKnowledge : []) {
    const fact = facts.find((f) => f?.id === entry?.factId);
    if (!fact) {
      ignored.push(`intervieweeKnowledge for unknown fact ${String(entry?.factId)}`);
    } else if (fact.intervieweeKnowledge !== undefined) {
      ignored.push(`intervieweeKnowledge for ${fact.id}: already set`);
    } else if (!["direct", "observed", "unknown"].includes(entry?.value)) {
      ignored.push(`intervieweeKnowledge for ${fact.id}: invalid value ${String(entry?.value)}`);
    } else {
      fact.intervieweeKnowledge = entry.value;
      applied.push(`${fact.id}.intervieweeKnowledge = ${entry.value}`);
      if (entry.value === "unknown" && typeof entry.unknownAnswer === "string" && entry.unknownAnswer.trim() && fact.layPhrasing && !fact.layPhrasing.unknownAnswer) {
        fact.layPhrasing.unknownAnswer = entry.unknownAnswer.trim();
        applied.push(`${fact.id}.layPhrasing.unknownAnswer`);
      }
    }
  }

  for (const fact of Array.isArray(p.addFacts) ? p.addFacts : []) {
    if (!fact || typeof fact !== "object" || typeof fact.id !== "string") {
      ignored.push("added fact without an id");
    } else if (ids.has(fact.id)) {
      ignored.push(`added fact ${fact.id}: id already exists`);
    } else {
      facts.push(structuredClone(fact));
      ids.add(fact.id);
      applied.push(`added fact ${fact.id}`);
    }
  }

  return { doc: merged, applied, ignored };
}
