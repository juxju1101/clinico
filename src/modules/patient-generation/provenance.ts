import type { PatientCaseV1 } from "../patient-case/types";
import { toRequestRecord, type GenerationRequest } from "./request";

export interface ProvenanceOptions {
  id: string;
  now: Date;
  generator: string;
  seed?: string;
}

export interface StampResult {
  doc: PatientCaseV1;
  /** Things the model got wrong that the generator corrected itself. */
  corrections: string[];
}

/**
 * Sets the fields the generator owns, whatever the model wrote. Provenance,
 * the review status and the requested difficulty come from the request and the
 * clock, not from the model. Department and age are not overwritten: the
 * preference check rejects a mismatch, so the model is asked to fix it.
 *
 * Review status is always reset to illustrative. Generated content is never
 * medically approved automatically.
 */
export function stampProvenance(
  raw: unknown,
  request: GenerationRequest,
  options: ProvenanceOptions
): StampResult {
  const doc = structuredClone(raw) as PatientCaseV1;
  const corrections: string[] = [];

  if (typeof raw === "object" && raw !== null) {
    const status = (raw as PatientCaseV1).metadata?.medicalReview?.status;
    if (status !== undefined && status !== "illustrative") {
      corrections.push(`model set medicalReview.status to "${status}"; reset to "illustrative"`);
    }
  }

  doc.schemaVersion = "1.0.0";
  doc.metadata = {
    ...doc.metadata,
    id: options.id,
    creationSource: request.mode === "teacher" ? "teacher" : "student",
    createdAt: options.now.toISOString(),
    revision: 1,
    medicalReview: { status: "illustrative" },
    generation: {
      requested: toRequestRecord(request),
      generator: options.generator,
      generatedAt: options.now.toISOString(),
      ...(options.seed ? { seed: options.seed } : {}),
    },
  };
  // A requested difficulty is binding. If none was requested, the model's own choice is kept
  // (and the B1 validator still requires it to be an integer from 1 to 10).
  if (request.difficulty !== undefined) doc.difficulty = request.difficulty;

  if (Array.isArray(doc.medical?.facts)) {
    for (const fact of doc.medical.facts) fact.reviewStatus = "illustrative";
  }
  if (doc.medical?.clinicalAssessment) {
    doc.medical.clinicalAssessment.reviewStatus = "illustrative";
  }

  return { doc, corrections };
}
