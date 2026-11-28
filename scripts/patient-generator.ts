/**
 * Interactive local CLI for the patient case generator (B2).
 *
 * Run:  npm run generate:case
 *
 * Everything it writes goes to .vip-debug/ (gitignored). That folder holds
 * complete medical cases, so never share it or commit it.
 * The API key is read from the environment and is never printed.
 */
import { createInterface } from "node:readline/promises";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadPatientCase } from "../src/modules/patient-case/load";
import { validatePatientCase } from "../src/modules/patient-case/validate";
import { DEPARTMENTS, INTERVIEWEE_RELATIONSHIPS, REQUESTABLE_SEXES, type PatientCaseV1 } from "../src/modules/patient-case/types";
import { convertWithReport, createLlmFromEnv, LlmConfigError, type ConfiguredLlm } from "../src/modules/llm";
import {
  buildGenerationPrompt,
  checkHistoryCompleteness,
  checkPreferences,
  formatCaseReport,
  generatePatientCase,
  measureDifficulty,
  patientCaseResponseSchema,
  toRequestRecord,
  toStudentView,
  validateGenerationRequest,
  requestFromRecord,
  type Attempt,
  type GenerationRequest,
  type GenerationResult,
} from "../src/modules/patient-generation";

const DEBUG_DIR = resolve(process.env.VIP_DEBUG_DIR ?? ".vip-debug");
const CASES_DIR = join(DEBUG_DIR, "cases");
const RUNS_DIR = join(DEBUG_DIR, "runs");
const PROMPTS_DIR = join(DEBUG_DIR, "prompts");

const rl = createInterface({ input: process.stdin, output: process.stdout });
const ask = async (question: string) => (await rl.question(question)).trim();
const say = (text = "") => console.log(text);

function ensureDebugDir() {
  for (const dir of [CASES_DIR, RUNS_DIR, PROMPTS_DIR]) mkdirSync(dir, { recursive: true });
  // Belt and braces: even if the root .gitignore changes, this folder ignores itself.
  writeFileSync(join(DEBUG_DIR, ".gitignore"), "*\n");
}

async function askChoice(label: string, options: readonly string[], fallback?: string): Promise<string | undefined> {
  for (;;) {
    const hint = fallback ? ` (${fallback})` : " (Enter to skip)";
    const answer = await ask(`${label} [${options.join("/")}]${hint}: `);
    if (answer === "") return fallback;
    if (options.includes(answer)) return answer;
    say(`  Please choose one of: ${options.join(", ")}`);
  }
}

async function askList(label: string, separator = ","): Promise<string[] | undefined> {
  const answer = await ask(`${label} (separate with "${separator}", Enter to skip): `);
  const items = answer.split(separator).map((s) => s.trim()).filter(Boolean);
  return items.length > 0 ? items : undefined;
}

async function askRequest(): Promise<GenerationRequest | undefined> {
  say("\n-- New patient request --");
  const mode = (await askChoice("Mode", ["student", "teacher"], "student")) as "student" | "teacher";
  const department = await askChoice("Department", DEPARTMENTS);
  const difficultyText = await ask("Difficulty 1-10 (Enter to let the generator choose): ");

  const ageText = await ask("Patient age 0-120 (Enter to let the generator choose): ");
  const sex = await askChoice("Patient sex", REQUESTABLE_SEXES);
  const behaviourList = await askList("Patient behaviour(s), e.g. anxious, poor historian, reluctant");

  const raw: Record<string, unknown> = { mode };
  if (department) raw.department = department;
  if (difficultyText) raw.difficulty = Number(difficultyText);
  if (ageText) raw.age = Number(ageText);
  if (sex) raw.sex = sex;
  if (behaviourList) raw.behaviours = behaviourList;

  if (mode === "teacher") {
    const condition = await ask("Medical condition (Enter to skip): ");
    if (condition) raw.condition = condition;
    const symptoms = await askList("Symptoms that must be present");
    if (symptoms) raw.symptoms = symptoms;
    const history = await askList("Medical history that must be present");
    if (history) raw.history = history;
    const objectives = await askList("Learning objectives", ";");
    if (objectives) raw.learningObjectives = objectives;
    const relationship = await askChoice("Interviewee", INTERVIEWEE_RELATIONSHIPS);
    if (relationship) raw.intervieweeRelationship = relationship;
    const instructions = await ask("Additional instructions for the generator (Enter to skip): ");
    if (instructions) raw.additionalInstructions = instructions;
  }

  const result = validateGenerationRequest(raw);
  if (!result.ok) {
    say("\nThe request is not valid. Nothing was sent to the model:");
    for (const issue of result.issues) say(`  ${issue.path}: ${issue.message}`);
    return undefined;
  }
  return result.request;
}

function showRequest(request: GenerationRequest) {
  say("\nRequest:");
  say(JSON.stringify(toRequestRecord(request), null, 2));
}

function previewPrompt(request: GenerationRequest) {
  const prompt = buildGenerationPrompt(request);
  const schemaChars = JSON.stringify(patientCaseResponseSchema()).length;
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  ensureDebugDir();
  const file = join(PROMPTS_DIR, `preview-${stamp}.txt`);
  const dropped = convertWithReport(patientCaseResponseSchema()).dropped.length;
  const text = `=== SYSTEM ===\n${prompt.system}\n\n=== USER ===\n${prompt.user}\n\n=== RESPONSE SCHEMA ===\n"patient_case" (${schemaChars} chars of JSON Schema). Sent in compact form: appended to the system message for DeepSeek (which has JSON mode only), or as responseSchema for Gemini. ${dropped} constraint groups it cannot express are stated in the rules above.\n`;
  writeFileSync(file, text);
  say(text);
  say(`(Preview only. No API call. Also saved to ${file})`);
}

async function runGeneration(request: GenerationRequest, seed?: string): Promise<GenerationResult | undefined> {
  let llm: ConfiguredLlm;
  try {
    llm = createLlmFromEnv(process.env);
  } catch (error) {
    say(error instanceof LlmConfigError ? error.message : String(error));
    return undefined;
  }
  say(`\nCalling ${llm.description}. Each attempt is shown as it finishes:`);
  const result = await generatePatientCase(request, {
    llm: llm.client,
    generator: `${llm.provider}:${llm.model}`,
    onAttempt: printAttempt,
    ...(seed ? { seed } : {}),
  });
  printResult(result);
  return result;
}

/** Printed the moment an attempt finishes. */
function printAttempt(attempt: Attempt) {
  const u = attempt.usage;
  const cache = u ? (u.cachedTokens ? `, cached ${u.cachedTokens} (hit)` : ", cached 0") : "";
  const tokens = u ? ` | tokens in ${u.promptTokens ?? "?"}${cache}, thinking ${u.thinkingTokens ?? "?"}, out ${u.outputTokens ?? "?"}` : "";
  const finish = attempt.finishReason ? ` | finish ${attempt.finishReason}` : "";
  const mode = attempt.mode === "patch" ? " [targeted patch]" : "";
  say(`#${attempt.number} ${attempt.outcome}${mode} | ${(attempt.latencyMs / 1000).toFixed(1)} s${tokens}${finish}${attempt.model ? ` | ${attempt.model}` : ""}`);
  for (const a of attempt.patch?.applied ?? []) say(`    patched: ${a}`);
  for (const i of attempt.patch?.ignored ?? []) say(`    patch ignored: ${i}`);
  for (const repair of attempt.repairs ?? []) say(`    repaired ${repair.path}: ${repair.action}`);
  for (const issue of attempt.issues.slice(0, 10)) say(`    ${issue.path}: ${issue.message}`);
}

function printResult(result: GenerationResult) {
  const totals = result.attempts.reduce(
    (t, a) => ({
      input: t.input + (a.usage?.promptTokens ?? 0),
      cached: t.cached + (a.usage?.cachedTokens ?? 0),
      thinking: t.thinking + (a.usage?.thinkingTokens ?? 0),
      output: t.output + (a.usage?.outputTokens ?? 0),
    }),
    { input: 0, cached: 0, thinking: 0, output: 0 }
  );
  say(`\nTotals: ${result.attempts.length} attempt(s), ${(result.latencyMs / 1000).toFixed(1)} s, tokens in ${totals.input} (cached ${totals.cached}), thinking ${totals.thinking}, out ${totals.output}`);
  if (result.ok) {
    say(`\nRESULT: VALID after ${result.attempts.length} attempt(s), ${result.latencyMs} ms total.`);
    say("\n-- Report (teacher/debug view, contains hidden medical content) --");
    say(
      formatCaseReport(result.patientCase as unknown as PatientCaseV1, {
        attempts: result.attempts,
        latencyMs: result.latencyMs,
        corrections: result.corrections,
        medicalDigest: result.medicalDigest,
      })
    );
  } else {
    say(`\nRESULT: FAILED (${result.reason}) after ${result.attempts.length} attempt(s), ${result.latencyMs} ms.`);
    for (const issue of result.issues) say(`  ${issue.path}: ${issue.message}`);
  }
}

async function afterGenerationMenu(result: GenerationResult) {
  for (;;) {
    const success = result.ok ? "[s] save locally  [j] full JSON  [t] student view JSON  " : "";
    say(`\n ${success}[r] raw model replies  [p] prompts sent, including every retry  [b] back`);
    const choice = await ask("> ");
    if (choice === "s" || choice === "j" || choice === "t") {
      if (!result.ok) say("Not available: the run failed, so there is no validated case.");
      else if (choice === "s") saveResult(result);
      else if (choice === "j") say(JSON.stringify(result.patientCase, null, 2));
      else say(JSON.stringify(result.studentView, null, 2));
    } else if (choice === "r") {
      for (const a of result.attempts) {
        say(`\n--- attempt #${a.number} ${a.outcome} ---`);
        say(a.rawResponse ?? "(no response body)");
      }
    } else if (choice === "p") {
      for (const a of result.attempts) {
        say(`\n--- attempt #${a.number} SYSTEM ---\n${a.systemPrompt}`);
        say(`--- attempt #${a.number} USER ---\n${a.userPrompt}`);
      }
    } else if (choice === "b" || choice === "") return;
  }
}

function saveResult(result: Extract<GenerationResult, { ok: true }>) {
  ensureDebugDir();
  const id = result.patientCase.metadata.id;
  const casePath = join(CASES_DIR, `${id}.json`);
  const runPath = join(RUNS_DIR, `${id}.run.json`);
  writeFileSync(casePath, JSON.stringify(result.patientCase, null, 2) + "\n");
  writeFileSync(
    runPath,
    JSON.stringify(
      {
        savedAt: new Date().toISOString(),
        request: toRequestRecord(result.request),
        generator: result.generator,
        promptVersion: result.promptVersion,
        medicalDigest: result.medicalDigest,
        latencyMs: result.latencyMs,
        corrections: result.corrections,
        attempts: result.attempts,
      },
      null,
      2
    ) + "\n"
  );
  say(`Saved:\n  ${casePath}\n  ${runPath}`);
}

function listCases(): string[] {
  if (!existsSync(CASES_DIR)) return [];
  return readdirSync(CASES_DIR).filter((f) => f.endsWith(".json")).sort();
}

function readRun(id: string): Record<string, unknown> | undefined {
  const path = join(RUNS_DIR, `${id}.run.json`);
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : undefined;
}

async function savedCasesFlow() {
  const files = listCases();
  if (files.length === 0) {
    say("\nNo saved cases yet. Generate one and choose [s] save.");
    return;
  }
  say("\n-- Saved cases --");
  files.forEach((file, i) => {
    try {
      const c = JSON.parse(readFileSync(join(CASES_DIR, file), "utf8"));
      say(`${i + 1}) ${c.metadata.id}  ${c.metadata.department}  difficulty ${c.difficulty}  age ${c.profile.age}, ${c.profile.sex}${c.interviewee && c.interviewee.relationship !== "self" ? ` (via ${c.interviewee.relationship})` : ""}  ${c.metadata.creationSource}`);
    } catch {
      say(`${i + 1}) ${file}  (unreadable)`);
    }
  });
  const pick = await ask("Choose a number (Enter to go back): ");
  const index = Number(pick) - 1;
  if (!files[index]) return;
  const file = join(CASES_DIR, files[index]);
  const raw = JSON.parse(readFileSync(file, "utf8"));

  for (;;) {
    say("\n [r] report  [t] student view  [j] full JSON  [c] check offline (validate + preferences + difficulty)  [b] back");
    const choice = await ask("> ");
    if (choice === "r") {
      const run = readRun(raw.metadata.id);
      say(
        formatCaseReport(raw as PatientCaseV1, {
          attempts: run?.attempts as Attempt[] | undefined,
          latencyMs: run?.latencyMs as number | undefined,
          corrections: run?.corrections as string[] | undefined,
          medicalDigest: run?.medicalDigest as string | undefined,
        })
      );
    } else if (choice === "t") say(JSON.stringify(toStudentView(raw), null, 2));
    else if (choice === "j") say(JSON.stringify(raw, null, 2));
    else if (choice === "c") checkOffline(raw);
    else if (choice === "b" || choice === "") return;
  }
}

/** Re-validates a saved case with no API call, against the preferences it was generated from. */
function checkOffline(raw: unknown) {
  const loaded = loadPatientCase(raw);
  if (!loaded.ok) {
    say("INVALID:");
    for (const issue of loaded.issues) say(`  ${issue.path}: ${issue.message}`);
    return;
  }
  say(`VALID. Medical digest: ${loaded.medicalDigest}`);
  const historyIssues = checkHistoryCompleteness(raw as PatientCaseV1);
  if (historyIssues.length === 0) say("History completeness: every area covered.");
  else for (const issue of historyIssues) say(`  history: ${issue.message}`);
  const doc = raw as PatientCaseV1;
  say(`Difficulty: requested ${doc.difficulty}; structural score ${measureDifficulty(doc).score} (debug only, never a reason to reject).`);
  const requested = (raw as { metadata: { generation?: { requested?: Record<string, unknown> } } }).metadata.generation?.requested;
  if (!requested) {
    say("No generation provenance: hand-written case, so no preferences to check.");
    return;
  }
  const request = validateGenerationRequest(requestFromRecord(requested));
  if (!request.ok) {
    say("Provenance request is not valid:");
    for (const issue of request.issues) say(`  ${issue.path}: ${issue.message}`);
    return;
  }
  const typed = raw as PatientCaseV1;
  const issues = checkPreferences(request.request, typed);
  if (issues.length === 0) say("Preferences: consistent with the saved request.");
  else for (const issue of issues) say(`  ${issue.path}: ${issue.message}`);
}

async function validateFileFlow() {
  const path = await ask("Path to a case JSON file: ");
  if (!path) return;
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(resolve(path), "utf8"));
  } catch (error) {
    say(`Could not read JSON: ${(error as Error).message}`);
    return;
  }
  const result = validatePatientCase(raw);
  if (!result.ok) {
    say("INVALID:");
    for (const issue of result.issues) say(`  ${issue.path}: ${issue.message}`);
    return;
  }
  checkOffline(raw);
}

async function requestMenu(request: GenerationRequest, seed?: string) {
  for (;;) {
    say("\n [p] preview prompt (no API call)  [g] generate (calls the API)  [b] back");
    const action = await ask("> ");
    if (action === "p") previewPrompt(request);
    else if (action === "g") {
      const result = await runGeneration(request, seed);
      if (result) await afterGenerationMenu(result);
    } else if (action === "b" || action === "") return;
  }
}

async function main() {
  say("VIP patient case generator (B2) — local test CLI");
  try {
    say(`LLM: ${createLlmFromEnv(process.env).description}`);
  } catch (error) {
    say(`LLM: ${error instanceof Error ? error.message : String(error)} (generation disabled, preview works)`);
  }
  say(`Debug output: ${DEBUG_DIR} (gitignored, contains medical content)`);

  for (;;) {
    say("\nMAIN MENU\n 1) New patient request\n 2) Saved cases\n 3) Validate a case file\n 4) Quit\n 5) Surprise me (random patient)");
    const choice = await ask("> ");
    if (choice === "1") {
      const request = await askRequest();
      if (!request) continue;
      showRequest(request);
      await requestMenu(request);
    } else if (choice === "5") {
      // Surprise me is generation with an empty preferences object: the generator chooses everything.
      const surprise = validateGenerationRequest({});
      if (!surprise.ok) continue;
      showRequest(surprise.request);
      say("No preferences: the generator chooses department, difficulty, age, sex, condition and personality.");
      await requestMenu(surprise.request);
    } else if (choice === "2") await savedCasesFlow();
    else if (choice === "3") await validateFileFlow();
    else if (choice === "4" || choice === "q") break;
  }
  rl.close();
}

main().catch((error) => {
  console.error(error);
  rl.close();
  process.exit(1);
});
