import { createHash } from "node:crypto";
import type { DeepReadonly, PatientCaseV1 } from "./types";
import { validatePatientCase, type ValidationIssue } from "./validate";

/**
 * Server-side loading for a session. Uses node:crypto, so do not re-export
 * this module from index.ts or import it into client bundles.
 */

export type LoadResult =
  | {
      ok: true;
      patientCase: DeepReadonly<PatientCaseV1>;
      medicalDigest: string;
    }
  | { ok: false; issues: ValidationIssue[] };

/**
 * Validates and returns a deep-frozen copy of the case, plus the digest of its
 * medical ground truth. The caller's input is never frozen or modified.
 *
 * A session should store medicalDigest when it starts and compare it later to
 * prove the facts did not change during the interview.
 */
export function loadPatientCase(input: unknown): LoadResult {
  const result = validatePatientCase(input);
  if (!result.ok) return { ok: false, issues: result.issues };

  const copy = structuredClone(result.patientCase);
  deepFreeze(copy);
  return {
    ok: true,
    patientCase: copy,
    medicalDigest: computeMedicalDigest(copy),
  };
}

/**
 * SHA-256 of the canonical JSON of the `medical` block only. Changes to
 * personalities, studentBrief, profile or metadata do not change it.
 */
export function computeMedicalDigest(patientCase: { medical: unknown }): string {
  return createHash("sha256")
    .update(canonicalJson(patientCase.medical))
    .digest("hex");
}

/** JSON with object keys sorted at every level, so key order never matters. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(record)
        .sort()
        .map((key) => [key, sortKeys(record[key])])
    );
  }
  return value;
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) {
      deepFreeze(child);
    }
  }
  return value;
}
