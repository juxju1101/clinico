import Ajv2020, { type ErrorObject } from "ajv/dist/2020";
import patientCaseSchema from "../../../schemas/patient-case/patient-case.v1.schema.json" with { type: "json" };
import type { DisclosureRule, PatientCaseV1 } from "./types";

export const PATIENT_CASE_SCHEMA = patientCaseSchema;

export interface ValidationIssue {
  /** JSON pointer to the offending value, e.g. /medical/facts/3/id */
  path: string;
  message: string;
}

export type ValidationResult =
  | { ok: true; patientCase: PatientCaseV1 }
  | { ok: false; issues: ValidationIssue[] };

// strict catches typos in the schema itself. allowUnionTypes is needed for
// groundTruth.value, which is a string, number or boolean.
const ajv = new Ajv2020({ allErrors: true, strict: true, allowUnionTypes: true });
const validateAgainstSchema = ajv.compile<PatientCaseV1>(patientCaseSchema);

/**
 * Validates an unknown value as a patient case v1.
 *
 * Step 1 checks the JSON Schema (structure, enums, ranges, conditional rules).
 * Step 2 checks cross-field rules the JSON Schema cannot express. Step 2 only
 * runs when step 1 passes, so its paths are always valid.
 */
export function validatePatientCase(input: unknown): ValidationResult {
  if (!validateAgainstSchema(input)) {
    return {
      ok: false,
      issues: (validateAgainstSchema.errors ?? []).map(toIssue),
    };
  }

  const patientCase = input as PatientCaseV1;
  const issues = checkCrossFieldRules(patientCase);
  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, patientCase };
}

function toIssue(error: ErrorObject): ValidationIssue {
  return { path: error.instancePath || "/", message: error.message ?? "invalid" };
}

/** Rules that need more than one field, or more than one object, to check. */
export function checkCrossFieldRules(doc: PatientCaseV1): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const facts = doc.medical.facts;
  const assessment = doc.medical.clinicalAssessment;

  // Unique identifiers within each list.
  const factIds = uniqueIds(
    facts.map((f) => f.id),
    "/medical/facts",
    issues
  );
  const personalityIds = uniqueIds(
    doc.personalities.map((p) => p.id),
    "/personalities",
    issues
  );
  uniqueIds(
    doc.learningObjectives.map((o) => o.id),
    "/learningObjectives",
    issues
  );

  if (!personalityIds.has(doc.defaultPersonalityId)) {
    issues.push({
      path: "/defaultPersonalityId",
      message: `No personality with id "${doc.defaultPersonalityId}"`,
    });
  }

  // References from the hidden assessment to facts.
  assessment.essentialFactIds.forEach((id, i) => {
    if (!factIds.has(id)) {
      issues.push({
        path: `/medical/clinicalAssessment/essentialFactIds/${i}`,
        message: `Unknown fact id "${id}"`,
      });
    }
  });
  assessment.redFlags.forEach((flag, i) => {
    if (!factIds.has(flag.factId)) {
      issues.push({
        path: `/medical/clinicalAssessment/redFlags/${i}/factId`,
        message: `Unknown fact id "${flag.factId}"`,
      });
    }
  });

  // Disclosure prerequisites on base facts.
  facts.forEach((fact, i) => {
    checkAfterFactIds(
      fact.disclosure,
      fact.id,
      factIds,
      `/medical/facts/${i}/disclosure`,
      issues
    );
  });

  // Per-personality overrides: each must target a real fact, at most once.
  doc.personalities.forEach((personality, p) => {
    const overridden = new Set<string>();
    (personality.disclosureOverrides ?? []).forEach((override, o) => {
      const base = `/personalities/${p}/disclosureOverrides/${o}`;
      if (!factIds.has(override.factId)) {
        issues.push({
          path: `${base}/factId`,
          message: `Unknown fact id "${override.factId}"`,
        });
      }
      if (overridden.has(override.factId)) {
        issues.push({
          path: `${base}/factId`,
          message: `Duplicate override for fact "${override.factId}" in personality "${personality.id}"`,
        });
      }
      overridden.add(override.factId);
      checkAfterFactIds(
        override.disclosure,
        override.factId,
        factIds,
        `${base}/disclosure`,
        issues
      );
    });
  });

  // Prerequisite graphs must be acyclic for every personality, or the
  // affected facts could never be revealed.
  for (const personality of doc.personalities) {
    const cycle = findPrerequisiteCycle(facts.map((f) => f.id), (factId) => {
      const override = personality.disclosureOverrides?.find(
        (o) => o.factId === factId
      );
      const rule =
        override?.disclosure ??
        facts.find((f) => f.id === factId)?.disclosure;
      return rule?.afterFactIds ?? [];
    });
    if (cycle) {
      issues.push({
        path: `/personalities/${doc.personalities.indexOf(personality)}`,
        message: `Prerequisite cycle in personality "${personality.id}": ${cycle.join(" -> ")}`,
      });
    }
  }

  // A review status of "approved" means every medical block is approved.
  if (doc.metadata.medicalReview.status === "approved") {
    facts.forEach((fact, i) => {
      if (fact.reviewStatus !== "approved") {
        issues.push({
          path: `/medical/facts/${i}/reviewStatus`,
          message: `Metadata is approved but this fact is "${fact.reviewStatus}"`,
        });
      }
    });
    if (assessment.reviewStatus !== "approved") {
      issues.push({
        path: "/medical/clinicalAssessment/reviewStatus",
        message: `Metadata is approved but the clinical assessment is "${assessment.reviewStatus}"`,
      });
    }
  }

  issues.push(...checkIntervieweeRules(doc));
  return issues;
}

/**
 * Rules for who answers the questions. Age is used only where it is a fact
 * about the interview itself (an infant cannot give a history), never to guess
 * communication ability.
 */
export function checkIntervieweeRules(doc: PatientCaseV1): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const interviewee = doc.interviewee;
  const isPatient = !interviewee || interviewee.relationship === "self";

  if (isPatient && doc.profile.age < 2) {
    issues.push({
      path: "/interviewee",
      message: "A patient under 2 cannot give their own history; set an interviewee (e.g. parent or caregiver)",
    });
  }

  if (interviewee && interviewee.relationship === "self" && interviewee.age !== undefined && interviewee.age !== doc.profile.age) {
    issues.push({
      path: "/interviewee/age",
      message: `Interviewee is the patient, so their age must match profile.age (${doc.profile.age})`,
    });
  }

  if (interviewee && interviewee.relationship === "parent" && interviewee.age !== undefined) {
    const gap = interviewee.age - doc.profile.age;
    if (gap < 15) {
      issues.push({
        path: "/interviewee/age",
        message: `A parent must be at least 15 years older than the patient (gap is ${gap})`,
      });
    }
  }

  if (!isPatient) {
    doc.medical.facts.forEach((fact, i) => {
      if (fact.intervieweeKnowledge === undefined) {
        issues.push({
          path: `/medical/facts/${i}/intervieweeKnowledge`,
          message: "Required when the interviewee is not the patient",
        });
      } else if (fact.intervieweeKnowledge === "unknown" && !fact.layPhrasing.unknownAnswer) {
        issues.push({
          path: `/medical/facts/${i}/layPhrasing`,
          message: "An interviewee who cannot report this fact needs layPhrasing.unknownAnswer",
        });
      }
    });
  }

  return issues;
}

/** Reports duplicate ids and returns the set of ids that are present. */
function uniqueIds(
  ids: string[],
  basePath: string,
  issues: ValidationIssue[]
): Set<string> {
  const seen = new Set<string>();
  ids.forEach((id, i) => {
    if (seen.has(id)) {
      issues.push({
        path: `${basePath}/${i}/id`,
        message: `Duplicate id "${id}"`,
      });
    }
    seen.add(id);
  });
  return seen;
}

function checkAfterFactIds(
  rule: DisclosureRule,
  ownerId: string,
  factIds: Set<string>,
  basePath: string,
  issues: ValidationIssue[]
): void {
  (rule.afterFactIds ?? []).forEach((id, j) => {
    if (id === ownerId) {
      issues.push({
        path: `${basePath}/afterFactIds/${j}`,
        message: `Fact "${ownerId}" cannot depend on itself`,
      });
    } else if (!factIds.has(id)) {
      issues.push({
        path: `${basePath}/afterFactIds/${j}`,
        message: `Unknown fact id "${id}"`,
      });
    }
  });
}

/**
 * Depth-first search for a cycle in the prerequisite graph. Self-references
 * and unknown ids are reported elsewhere, so they are skipped here.
 */
function findPrerequisiteCycle(
  nodes: string[],
  prerequisitesOf: (id: string) => string[]
): string[] | undefined {
  const known = new Set(nodes);
  const state = new Map<string, "visiting" | "done">();
  const stack: string[] = [];

  const visit = (node: string): string[] | undefined => {
    state.set(node, "visiting");
    stack.push(node);
    for (const next of prerequisitesOf(node)) {
      if (next === node || !known.has(next)) continue;
      const seen = state.get(next);
      if (seen === "visiting") {
        return [...stack.slice(stack.indexOf(next)), next];
      }
      if (seen === undefined) {
        const cycle = visit(next);
        if (cycle) return cycle;
      }
    }
    stack.pop();
    state.set(node, "done");
    return undefined;
  };

  for (const node of nodes) {
    if (state.has(node)) continue;
    const cycle = visit(node);
    if (cycle) return cycle;
  }
  return undefined;
}
