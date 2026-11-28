import { PATIENT_CASE_SCHEMA } from "../patient-case/validate";

/**
 * The structured-output schema for B2. It is the B1 schema minus the meta keys.
 * The shared client converts it to Gemini's subset, and the B1 validator is
 * still the authority on every response.
 */
let cached: Record<string, unknown> | undefined;

export function patientCaseResponseSchema(): Record<string, unknown> {
  if (!cached) {
    const copy: Record<string, unknown> = { ...(PATIENT_CASE_SCHEMA as Record<string, unknown>) };
    delete copy.$schema;
    delete copy.$id;
    cached = copy;
  }
  return cached;
}
