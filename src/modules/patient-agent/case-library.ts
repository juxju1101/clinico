/**
 * B4.2: server-only access to patient cases for the session harness.
 *
 * Lists, loads and generates cases and turns them into session payloads. Uses
 * node:fs and the LLM keys, so it must only be imported by route handlers,
 * never by client components (it is not exported from ./index).
 *
 * What leaves the server: the session payload (whose systemPrompt necessarily
 * holds the case, because the browser opens the realtime voice connection),
 * the presentation summary and compatibility notes. Never the PatientCaseV1
 * itself, and list labels never show the diagnosis or medical facts.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadPatientCase } from "../patient-case/load";
import type { DeepReadonly, PatientCaseV1 } from "../patient-case/types";
import { createLlmFromEnv } from "../llm";
import { generatePatientCase, toRequestRecord, validateGenerationRequest } from "../patient-generation";
import type { AvatarStyle } from "./presentation";
import { toSessionPayload, type SessionPayloadResult } from "./session-payload";

const avatarStyleOf = (value: unknown): AvatarStyle => (value === "realistic" ? "realistic" : "stylized");

type Env = Record<string, string | undefined>;

/** The harness routes expose full system prompts, so they are off in production unless explicitly enabled. */
export function devRoutesEnabled(env: Env = process.env): boolean {
  return env.NODE_ENV !== "production" || env.VIP_ENABLE_DEV_ROUTES === "1";
}

/** Where cases are read from: the generator's save folder, plus any VIP_CASE_DIRS (":"-separated). */
export function caseDirectories(env: Env = process.env): string[] {
  // Runtime-configured local folders: not part of the server bundle (turbopackIgnore).
  const debugDir = resolve(/*turbopackIgnore: true*/ env.VIP_DEBUG_DIR ?? ".vip-debug");
  const extra = (env.VIP_CASE_DIRS ?? "")
    .split(":")
    .map((d) => d.trim())
    .filter(Boolean)
    .map((d) => resolve(/*turbopackIgnore: true*/ d));
  return [join(debugDir, "cases"), ...extra];
}

export interface CaseListEntry {
  /** Opaque key: "<directory index>:<file name>". Only keys from this listing are accepted. */
  key: string;
  /** Student-safe: name, age, sex, interviewee, department, difficulty. */
  label: string;
}

export interface CaseListing {
  cases: CaseListEntry[];
  /** Files that were skipped because they do not validate. */
  invalid: number;
}

function studentSafeLabel(doc: DeepReadonly<PatientCaseV1>): string {
  const via = doc.interviewee && doc.interviewee.relationship !== "self" ? `, via ${doc.interviewee.relationship}` : "";
  return `${doc.profile.name}, ${doc.profile.age} ${doc.profile.sex}${via} · ${doc.metadata.department} · difficulty ${doc.difficulty}`;
}

function readCase(path: string) {
  try {
    return loadPatientCase(JSON.parse(readFileSync(path, "utf8")));
  } catch {
    return undefined;
  }
}

export function listCases(env: Env = process.env): CaseListing {
  const cases: CaseListEntry[] = [];
  let invalid = 0;
  caseDirectories(env).forEach((dir, index) => {
    if (!existsSync(dir)) return;
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
      const loaded = readCase(join(dir, file));
      if (loaded?.ok) cases.push({ key: `${index}:${file}`, label: studentSafeLabel(loaded.patientCase) });
      else invalid += 1;
    }
  });
  return { cases, invalid };
}

export type SessionCase = Omit<SessionPayloadResult, "personalityId"> & { key: string; label: string; personalityId: string };

/** Validates the case again on every load: a file edited on disk can never bypass validation. */
export function loadSessionCase(key: string, env: Env = process.env, avatarStyle?: unknown): SessionCase | { error: string } {
  // Only keys from the listing: no paths, no traversal.
  if (!listCases(env).cases.some((c) => c.key === key)) return { error: "unknown case" };
  const [index, file] = [Number(key.slice(0, key.indexOf(":"))), key.slice(key.indexOf(":") + 1)];
  const loaded = readCase(join(caseDirectories(env)[index], file));
  if (!loaded?.ok) return { error: "the case no longer validates" };
  return { key, label: studentSafeLabel(loaded.patientCase), ...toSessionPayload(loaded.patientCase, { avatarStyle: avatarStyleOf(avatarStyle) }) };
}

/**
 * Generates a case (the one LLM call of this flow), saves it like the CLI's [s]
 * save, and returns its session payload. Presentation mapping stays offline.
 */
export async function generateSessionCase(
  input: unknown,
  env: Env = process.env
): Promise<SessionCase | { error: string; issues?: { path: string; message: string }[] }> {
  // Student mode unless "teacher" is asked for; teacher-only fields are rejected in student mode.
  const { avatarStyle, ...preferences } = (input ?? {}) as Record<string, unknown>;
  const request = validateGenerationRequest({ mode: "student", ...preferences });
  if (!request.ok) return { error: "invalid preferences", issues: request.issues };

  const llm = createLlmFromEnv(env);
  const result = await generatePatientCase(request.request, { llm: llm.client, generator: `${llm.provider}:${llm.model}` });
  if (!result.ok) return { error: `generation failed (${result.reason})`, issues: result.issues.slice(0, 10) };

  const dir = caseDirectories(env)[0];
  mkdirSync(dir, { recursive: true });
  // The debug folder ignores itself, as the CLI does, so saved cases are never committed.
  writeFileSync(join(resolve(dir, ".."), ".gitignore"), "*\n");
  const file = `${result.patientCase.metadata.id}.json`;
  writeFileSync(join(dir, file), JSON.stringify(result.patientCase, null, 2) + "\n");
  const runsDir = join(resolve(dir, ".."), "runs");
  mkdirSync(runsDir, { recursive: true });
  writeFileSync(
    join(runsDir, `${result.patientCase.metadata.id}.run.json`),
    JSON.stringify(
      {
        savedAt: new Date().toISOString(),
        request: toRequestRecord(result.request),
        generator: result.generator,
        promptVersion: result.promptVersion,
        medicalDigest: result.medicalDigest,
        latencyMs: result.latencyMs,
        attempts: result.attempts.length,
      },
      null,
      2
    ) + "\n"
  );
  return {
    key: `0:${file}`,
    label: studentSafeLabel(result.patientCase),
    ...toSessionPayload(result.patientCase, { avatarStyle: avatarStyleOf(avatarStyle) }),
  };
}
