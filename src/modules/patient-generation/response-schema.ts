/* eslint-disable @typescript-eslint/no-explicit-any -- trims code-populated keys from a cloned JSON Schema */
import { PATIENT_CASE_SCHEMA } from "../patient-case/validate";

/**
 * The structured-output schema for B2. Starts from the B1 schema and strips
 * meta keys plus fields that `stampProvenance()` always sets in code (id,
 * timestamps, schemaVersion, reviewStatus, generation provenance) and verbose
 * optional fields not needed for single-personality generation. The B1
 * validator is still the authority on every response after stamping.
 */
let cached: Record<string, unknown> | undefined;

export function patientCaseResponseSchema(): Record<string, unknown> {
  if (!cached) {
    const copy: Record<string, any> = structuredClone(PATIENT_CASE_SCHEMA);
    delete copy.$schema;
    delete copy.$id;
    delete copy.title;

    // Top-level fields owned by stampProvenance or unused at generation time.
    delete copy.properties.$schema;
    delete copy.properties.schemaVersion;
    delete copy.properties.extensions;
    copy.required = (copy.required as string[]).filter((k) => k !== "schemaVersion");

    // Emit a single personality per generated case.
    if (copy.properties.personalities) {
      copy.properties.personalities.maxItems = 1;
    }

    // Metadata fields owned by stampProvenance (model only supplies title, department, specialty).
    const metadata = copy.$defs?.metadata;
    if (metadata?.properties) {
      for (const key of ["id", "creationSource", "createdAt", "createdBy", "revision", "medicalReview", "generation"]) {
        delete metadata.properties[key];
      }
      metadata.required = ["title", "department"];
    }

    // reviewStatus is always stamped to "illustrative" by stampProvenance.
    const fact = copy.$defs?.fact;
    if (fact?.properties) {
      delete fact.properties.reviewStatus;
      fact.required = (fact.required as string[]).filter((k) => k !== "reviewStatus");
      if (fact.properties.groundTruth?.properties) {
        delete fact.properties.groundTruth.properties.value;
        delete fact.properties.groundTruth.properties.unit;
      }
    }

    // Omit verbose optional authoring note on disclosure rules.
    const disclosure = copy.$defs?.disclosure;
    if (disclosure?.properties) {
      delete disclosure.properties.note;
    }

    // reviewStatus is stamped in code; clinicalPearls is optional verbose prose.
    const assessment = copy.$defs?.clinicalAssessment;
    if (assessment?.properties) {
      delete assessment.properties.reviewStatus;
      delete assessment.properties.clinicalPearls;
      assessment.required = (assessment.required as string[]).filter((k) => k !== "reviewStatus");
    }

    // Require structured priorHistory in studentBrief for newly generated cases.
    const studentBrief = copy.$defs?.studentBrief;
    if (studentBrief?.properties) {
      studentBrief.required = ["setting", "referralReason", "priorHistory"];
    }

    // With 1 personality, per-personality disclosureOverrides are redundant with fact.disclosure.
    const personality = copy.$defs?.personality;
    if (personality?.properties) {
      delete personality.properties.disclosureOverrides;
      if (personality.properties.behaviour?.properties?.speakingStyle?.properties) {
        delete personality.properties.behaviour.properties.speakingStyle.properties.description;
      }
    }

    cached = copy;
  }
  return cached;
}
