import { loadPatientCase } from "../patient-case/load";
import type { DeepReadonly, PatientCaseV1 } from "../patient-case/types";
import type { ValidationIssue } from "../patient-case/validate";
import { measureDifficulty, type DifficultyMeasure } from "./difficulty";
import { completeWithRetry, LlmError, type LlmClient, type LlmResponse, type LlmUsage } from "../llm";
import { repairModelOutput, type Repair } from "./normalize";
import { applyPatch, buildPatchPrompt, patchKindFor, patchResponseSchema, type PatchKind } from "./patch";
import { patientCaseResponseSchema } from "./response-schema";
import type { RetryContext } from "./feedback";
import { checkHistoryCompleteness } from "./completeness";
import { checkPreferences } from "./preferences";
import { stampProvenance } from "./provenance";
import { toStudentView, type StudentView } from "./projection";
import { buildCompactGenerationPrompt, buildGenerationPrompt, GENERATION_PROMPT_VERSION } from "./prompt";
import { validateGenerationRequest, type GenerationRequest } from "./request";

/**
 * The generation loop. Every step is bounded:
 *  - transient API failures retry with backoff (maxTransportRetries per attempt),
 *  - a response that fails validation is sent back to the model with the exact
 *    problems listed (maxAttempts in total).
 * Non-transient API failures (bad key, refusal, bad request) stop at once.
 */

export type AttemptOutcome =
  | "ok"
  | "api_error"
  | "not_json"
  | "invalid_case"
  | "preference_mismatch"
  | "incomplete_history"
  | "truncated";

export interface Attempt {
  number: number;
  outcome: AttemptOutcome;
  latencyMs: number;
  promptVersion: string;
  systemPrompt: string;
  userPrompt: string;
  model?: string;
  httpStatus?: number;
  rawResponse?: string;
  issues: ValidationIssue[];
  /** Why the model stopped, e.g. STOP or MAX_TOKENS. */
  finishReason?: string;
  usage?: LlmUsage;
  /** Formatting repairs applied before validation. Empty when none were needed. */
  repairs?: Repair[];
  /** "patch" when this attempt asked only for a targeted correction of the previous case. */
  mode?: "full" | "patch";
  /** What a patch attempt added, and what it ignored. */
  patch?: { applied: string[]; ignored: string[] };
}

export interface GenerationProgressEvent {
  step: number;
  totalSteps: number;
  label: string;
  elapsedMs: number;
  attempt?: number;
  mode?: "full" | "patch";
}

export const GENERATION_TOTAL_STEPS = 4;

export interface GenerationOptions {
  llm: LlmClient;
  /** Validation attempts in total. Default 3. */
  maxAttempts?: number;
  /** Retries of a transient API failure within one attempt. Default 2. */
  maxTransportRetries?: number;
  now?: () => Date;
  makeId?: () => string;
  sleep?: (ms: number) => Promise<void>;
  generator?: string;
  seed?: string;
  /** Called as soon as each attempt finishes, before the next one starts. */
  onAttempt?: (attempt: Attempt) => void;
  /** Called at each generation stage for live UI progress streaming. */
  onProgress?: (event: GenerationProgressEvent) => void;
  /** Use the compact low-latency prompt for fast retry synthesis. */
  compactPrompt?: boolean;
}

export type GenerationResult =
  | {
      ok: true;
      request: GenerationRequest;
      patientCase: DeepReadonly<PatientCaseV1>;
      medicalDigest: string;
      studentView: StudentView;
      difficulty: DifficultyMeasure;
      attempts: Attempt[];
      latencyMs: number;
      corrections: string[];
      /** Formatting repairs that were applied to the accepted answer. */
      repairs: Repair[];
      generator: string;
      promptVersion: string;
    }
  | {
      ok: false;
      reason: "invalid_request" | "api_failed" | "attempts_exhausted";
      issues: ValidationIssue[];
      attempts: Attempt[];
      latencyMs: number;
      request?: GenerationRequest;
    };

export const DEFAULT_GENERATOR_LABEL = "patient-case-generator/b2";

export async function generatePatientCase(
  input: unknown,
  options: GenerationOptions
): Promise<GenerationResult> {
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);
  const emitProgress = (
    step: number,
    label: string,
    extra?: { attempt?: number; mode?: "full" | "patch" }
  ) => {
    options.onProgress?.({
      step,
      totalSteps: GENERATION_TOTAL_STEPS,
      label,
      elapsedMs: elapsed(),
      ...extra,
    });
  };

  const parsedRequest = validateGenerationRequest(input);
  if (!parsedRequest.ok) {
    return { ok: false, reason: "invalid_request", issues: parsedRequest.issues, attempts: [], latencyMs: elapsed() };
  }
  const request = parsedRequest.request;
  emitProgress(1, "Validating clinical parameters");

  const maxAttempts = options.maxAttempts ?? 3;
  const maxTransportRetries = options.maxTransportRetries ?? 2;
  const now = options.now ?? (() => new Date());
  const makeId = options.makeId ?? defaultId;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const generator = options.generator ?? DEFAULT_GENERATOR_LABEL;

  const attempts: Attempt[] = [];
  let retry: RetryContext | undefined;
  let nextPatch:
    | { kind: PatchKind; issues: ValidationIssue[]; doc: unknown; extraMissingAreas?: ValidationIssue[] }
    | undefined;
  let lastIssues: ValidationIssue[] = [];

  for (let number = 1; number <= maxAttempts; number++) {
    const activePatch = nextPatch;
    nextPatch = undefined;
    const mode: "full" | "patch" = activePatch ? "patch" : "full";
    emitProgress(
      2,
      activePatch
        ? "Refining clinical history"
        : number === 1
          ? "Synthesizing clinical vignette"
          : `Retrying clinical synthesis (attempt ${number})`,
      { attempt: number, mode }
    );
    const prompt = activePatch
      ? buildPatchPrompt(activePatch.kind, activePatch.issues, activePatch.doc, activePatch.extraMissingAreas)
      : options.compactPrompt
        ? buildCompactGenerationPrompt(request, retry)
        : buildGenerationPrompt(request, retry);
    const attemptStart = performance.now();
    const record = (outcome: AttemptOutcome, extra: Partial<Attempt> = {}) => {
      const attempt: Attempt = {
        number,
        outcome,
        latencyMs: Math.round(performance.now() - attemptStart),
        promptVersion: GENERATION_PROMPT_VERSION,
        systemPrompt: prompt.system,
        userPrompt: prompt.user,
        issues: [],
        mode,
        ...extra,
      };
      attempts.push(attempt);
      options.onAttempt?.(attempt);
    };

    let repairs: Repair[] = [];
    let response: LlmResponse;
    try {
      response = await completeWithRetry(
        options.llm,
        {
          system: prompt.system,
          user: prompt.user,
          schemaName: activePatch ? "patient_case_patch" : "patient_case",
          jsonSchema: activePatch ? patchResponseSchema() : patientCaseResponseSchema(),
        },
        { maxRetries: maxTransportRetries, sleep }
      );
    } catch (error) {
      const llmError = error instanceof LlmError ? error : new LlmError(describeUnknown(error), false);
      const issue = { path: "/", message: llmError.message };
      record("api_error", { issues: [issue], httpStatus: llmError.status });
      return { ok: false, reason: "api_failed", issues: [issue], attempts, latencyMs: elapsed(), request };
    }

    if (response.finishReason === "MAX_TOKENS") {
      // A cut-off answer is not parsed, repaired or guessed at. The model is asked for a shorter, complete one.
      lastIssues = [{ path: "/", message: "the answer was cut off at the output token limit before the JSON was complete; it was not read or repaired" }];
      record("truncated", { ...responseMeta(response), rawResponse: response.content, issues: lastIssues, repairs });
      retry = { kind: "truncated", issues: lastIssues };
      continue;
    }

    emitProgress(3, "Building anamnesis domains", { attempt: number, mode });

    let parsed: unknown;
    try {
      parsed = JSON.parse(response.content);
    } catch (error) {
      lastIssues = [{ path: "/", message: `response is not valid JSON: ${(error as Error).message}` }];
      record("not_json", { ...responseMeta(response), rawResponse: response.content, issues: lastIssues, repairs });
      retry = { kind: "json", issues: lastIssues, previousJson: response.content };
      continue;
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      lastIssues = [{ path: "/", message: "response must be a JSON object" }];
      record("invalid_case", { ...responseMeta(response), rawResponse: response.content, issues: lastIssues, repairs });
      retry = { kind: "json", issues: lastIssues, previousJson: response.content };
      continue;
    }

    // A patch is merged into the previous case (add-only); the result is checked like any case.
    let patchInfo: Attempt["patch"];
    if (activePatch) {
      const merged = applyPatch(activePatch.doc, parsed);
      parsed = merged.doc;
      patchInfo = { applied: merged.applied, ignored: merged.ignored };
    }
    // Lazy serialization: only stringify merged doc when a full retry actually needs previousJson.
    const getCandidateJson = () => (activePatch ? JSON.stringify(parsed) : response.content);

    const repaired = repairModelOutput(parsed);
    repairs = repaired.repairs;
    const stamped = stampProvenance(repaired.value, request, {
      id: makeId(),
      now: now(),
      generator,
      seed: options.seed,
    });

    const loaded = loadPatientCase(stamped.doc);
    if (!loaded.ok) {
      lastIssues = loaded.issues;
      record("invalid_case", { ...responseMeta(response), rawResponse: response.content, issues: lastIssues, repairs, patch: patchInfo });
      const kind = patchKindFor("invalid_case", lastIssues);
      if (kind === "interviewee_knowledge") {
        // Check preferences before patching: if preferences fail, a patch cannot fix them, so do a full retry.
        const earlyPrefIssues = checkPreferences(request, stamped.doc as PatientCaseV1);
        if (earlyPrefIssues.length > 0) {
          lastIssues = [...lastIssues, ...earlyPrefIssues];
          retry = { kind: "validation", issues: lastIssues, previousJson: getCandidateJson(), previousDoc: parsed };
        } else {
          // Combine missing history areas into the same patch round-trip if any exist.
          const earlyHistoryIssues = checkHistoryCompleteness(stamped.doc as PatientCaseV1);
          nextPatch = {
            kind,
            issues: lastIssues,
            doc: repaired.value,
            ...(earlyHistoryIssues.length > 0 ? { extraMissingAreas: earlyHistoryIssues } : {}),
          };
        }
      } else {
        // Surface any completeness or preference issues on the same full retry to avoid cascading round-trips.
        const raw = stamped.doc as unknown as Record<string, unknown> | undefined;
        const medical = raw?.medical as Record<string, unknown> | undefined;
        const earlyHistoryIssues = Array.isArray(medical?.facts)
          ? checkHistoryCompleteness(stamped.doc as PatientCaseV1)
          : [];
        const earlyPrefIssues = canCheckPreferences(raw)
          ? checkPreferences(request, stamped.doc as PatientCaseV1)
          : [];
        if (earlyHistoryIssues.length > 0 || earlyPrefIssues.length > 0) {
          lastIssues = [...lastIssues, ...earlyHistoryIssues, ...earlyPrefIssues];
        }
        retry = { kind: "validation", issues: lastIssues, previousJson: getCandidateJson(), previousDoc: parsed };
      }
      continue;
    }

    const historyIssues = checkHistoryCompleteness(stamped.doc);
    if (historyIssues.length > 0) {
      // Check preferences before scheduling a patch: a patch cannot fix preference mismatches.
      const prefIssues = checkPreferences(request, stamped.doc);
      if (prefIssues.length > 0) {
        lastIssues = [...historyIssues, ...prefIssues];
        record("preference_mismatch", { ...responseMeta(response), rawResponse: response.content, issues: lastIssues, repairs, patch: patchInfo });
        retry = { kind: "preference", issues: lastIssues, previousJson: getCandidateJson(), previousDoc: parsed };
        continue;
      }
      lastIssues = historyIssues;
      record("incomplete_history", { ...responseMeta(response), rawResponse: response.content, issues: lastIssues, repairs, patch: patchInfo });
      nextPatch = { kind: "missing_facts", issues: lastIssues, doc: repaired.value };
      continue;
    }

    const preferenceIssues = checkPreferences(request, stamped.doc);
    if (preferenceIssues.length > 0) {
      lastIssues = preferenceIssues;
      record("preference_mismatch", { ...responseMeta(response), rawResponse: response.content, issues: lastIssues, repairs, patch: patchInfo });
      retry = { kind: "preference", issues: lastIssues, previousJson: getCandidateJson(), previousDoc: parsed };
      continue;
    }

    emitProgress(4, "Calibrating voice & persona", { attempt: number, mode });
    record("ok", { ...responseMeta(response), rawResponse: response.content, repairs, patch: patchInfo });
    return {
      ok: true,
      request,
      patientCase: loaded.patientCase,
      medicalDigest: loaded.medicalDigest,
      studentView: toStudentView(stamped.doc),
      /** Structural score, for debugging only. The requested difficulty is kept in the case. */
      difficulty: measureDifficulty(stamped.doc),
      attempts,
      latencyMs: elapsed(),
      corrections: stamped.corrections,
      repairs,
      generator,
      promptVersion: GENERATION_PROMPT_VERSION,
    };
  }

  return { ok: false, reason: "attempts_exhausted", issues: lastIssues, attempts, latencyMs: elapsed(), request };
}


function responseMeta(response: LlmResponse): Partial<Attempt> {
  return { model: response.model, finishReason: response.finishReason, usage: response.usage };
}

function describeUnknown(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function canCheckPreferences(raw: Record<string, unknown> | undefined): boolean {
  if (!raw || typeof raw !== "object") return false;
  const metadata = raw.metadata as Record<string, unknown> | undefined;
  const profile = raw.profile as Record<string, unknown> | undefined;
  const medical = raw.medical as Record<string, unknown> | undefined;
  const assessment = medical?.clinicalAssessment as Record<string, unknown> | undefined;
  return Boolean(
    metadata && typeof metadata === "object" &&
    profile && typeof profile === "object" &&
    Array.isArray(raw.personalities) &&
    assessment && typeof assessment === "object" &&
    Array.isArray(medical?.facts) &&
    Array.isArray(raw.learningObjectives)
  );
}

function defaultId(): string {
  return `gen-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
