/**
 * B3.2: interactive text interview with the simulated patient (manual testing only).
 *
 *   npm run interview:case                          pick from saved cases (.vip-debug/cases)
 *   npm run interview:case -- some/folder           pick from any folder of case JSON files
 *   npm run interview:case -- path/to/case.json [--personality <id>]
 *
 * You are the student. Commands: /help /stats /prompt /restart /save /end
 * Uses DeepSeek in plain-text mode (DEEPSEEK_API_KEY, DEEPSEEK_MODEL, DEEPSEEK_THINKING).
 * Transcripts are saved to .vip-debug/interviews/ (gitignored).
 */
import { createInterface } from "node:readline/promises";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createDeepSeekChat, describeDeepSeekConfig, LlmConfigError, readDeepSeekConfig } from "../src/modules/llm";
import { validatePatientCase } from "../src/modules/patient-case/validate";
import { formatTranscript, InterviewSession, type InterviewTurn } from "../src/modules/patient-agent";
import { toStudentView } from "../src/modules/patient-generation";

const DEBUG_DIR = resolve(process.env.VIP_DEBUG_DIR ?? ".vip-debug");
const DEFAULT_CASES = join(DEBUG_DIR, "cases");
const INTERVIEWS = join(DEBUG_DIR, "interviews");
const dim = (s: string) => (process.stdout.isTTY ? `\x1b[2m${s}\x1b[0m` : s);

const rl = createInterface({ input: process.stdin, output: process.stdout });
const ask = async (q: string) => (await rl.question(q)).trim();

/** Ctrl+C or Ctrl+D aborts the pending question; that is a normal way to leave, not an error. */
const isAbort = (error: unknown) => error instanceof Error && (error.name === "AbortError" || /closed|aborted/i.test(error.message));
let exiting = false;
function leave(message: string): never {
  if (!exiting) {
    exiting = true;
    console.log(`\n${message}`);
  }
  rl.close();
  process.exit(0);
}
rl.on("SIGINT", () => leave("Interview ended (Ctrl+C). Unsaved turns were not kept; use /save before leaving to keep a transcript."));
const say = (s = "") => console.log(s);

async function chooseFile(target: string): Promise<string | undefined> {
  if (!(existsSync(target) && statSync(target).isDirectory())) return target;
  const files = readdirSync(target).filter((f) => f.endsWith(".json")).sort().map((f) => join(target, f));
  if (files.length === 0) {
    say(`No case files in ${target}. Save a generated case (npm run generate:case, then s) or pass a folder or file.`);
    return undefined;
  }
  files.forEach((f, i) => say(`${i + 1}) ${f.replace(`${process.cwd()}/`, "")}`));
  return files[Number(await ask("Choose a case: ")) - 1];
}

function statsLine(turn: InterviewTurn): string {
  const u = turn.usage;
  const tokens = u ? ` · in ${u.promptTokens ?? "?"} (cached ${u.cachedTokens ?? 0}) · thinking ${u.thinkingTokens ?? 0} · out ${u.outputTokens ?? "?"}` : "";
  const finish = turn.finishReason && turn.finishReason !== "STOP" ? ` · finish ${turn.finishReason}` : "";
  return dim(`   [${((turn.latencyMs ?? 0) / 1000).toFixed(1)} s${tokens} · ${turn.model ?? "?"}${finish}]`);
}

function save(session: InterviewSession): string {
  mkdirSync(INTERVIEWS, { recursive: true });
  const t = session.transcript();
  const base = join(INTERVIEWS, `${t.caseId}-${t.savedAt.replace(/[:.]/g, "-")}`);
  writeFileSync(`${base}.json`, JSON.stringify(t, null, 2) + "\n");
  writeFileSync(`${base}.txt`, formatTranscript(t) + "\n");
  return base;
}

async function main() {
  const args = process.argv.slice(2);
  const flag = args.indexOf("--personality");
  const flagValue = flag >= 0 ? flag + 1 : -1;
  const pathArg = args.find((a, i) => !a.startsWith("--") && i !== flagValue);

  const file = await chooseFile(pathArg ? resolve(pathArg) : DEFAULT_CASES);
  if (!file) return rl.close();

  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    say(`Could not read ${file}: ${(error as Error).message}`);
    return rl.close();
  }
  const valid = validatePatientCase(raw);
  if (!valid.ok) {
    say(`${file} is not a valid PatientCaseV1:`);
    for (const issue of valid.issues) say(`  ${issue.path}: ${issue.message}`);
    return rl.close();
  }
  const doc = valid.patientCase;

  let personalityId = flag >= 0 ? args[flagValue] : undefined;
  if (!personalityId && doc.personalities.length > 1) {
    doc.personalities.forEach((p, i) => say(`${i + 1}) ${p.id}: ${p.label}${p.id === doc.defaultPersonalityId ? " (default)" : ""}`));
    const pick = await ask("Choose a personality (Enter for default): ");
    personalityId = pick ? doc.personalities[Number(pick) - 1]?.id : undefined;
  }

  let config;
  try {
    config = readDeepSeekConfig(process.env);
  } catch (error) {
    say(error instanceof LlmConfigError ? error.message : String(error));
    return rl.close();
  }

  let session: InterviewSession;
  try {
    session = new InterviewSession(doc, { chat: createDeepSeekChat(config), personalityId });
  } catch (error) {
    say((error as Error).message);
    return rl.close();
  }

  const brief = toStudentView(doc);
  say(`\n${dim(describeDeepSeekConfig(config))}`);
  say(`Case ${brief.caseId} · personality ${session.personalityId}`);
  say(`Patient: ${brief.patient.name}, ${brief.patient.age}, ${brief.patient.occupation}`);
  if (brief.interviewee) say(`You are speaking with: the patient's ${brief.interviewee.relationship}${brief.interviewee.name ? ` (${brief.interviewee.name})` : ""}`);
  say(`Setting: ${brief.setting}`);
  say(`Referral: ${brief.referralReason}`);
  say(dim("You are the student. Type a question, or /help. Example: Hello, what brings you in today?\n"));

  let saved = true;
  for (;;) {
    const input = await ask("Student: ");
    if (!input) continue;
    if (input === "/help") {
      say(dim("/stats  totals so far · /prompt  show the system prompt · /restart  start over · /save  save the transcript · /end  finish"));
    } else if (input === "/stats") {
      const t = session.transcript().totals;
      say(dim(`${t.patientTurns} replies · ${(t.latencyMs / 1000).toFixed(1)} s · tokens in ${t.promptTokens} (cached ${t.cachedTokens}) · thinking ${t.thinkingTokens} · out ${t.outputTokens}`));
    } else if (input === "/prompt") {
      say(dim(session.systemPrompt));
    } else if (input === "/restart") {
      session.restart();
      saved = true;
      say(dim("Interview restarted with the same patient.\n"));
    } else if (input === "/save") {
      say(dim(`Saved ${save(session)}.json and .txt`));
      saved = true;
    } else if (input === "/end") {
      if (!saved && session.history().length > 0 && (await ask("Save the transcript first? (y/N) ")).toLowerCase() === "y") {
        say(dim(`Saved ${save(session)}.json and .txt`));
      }
      break;
    } else if (input.startsWith("/")) {
      say(dim("Unknown command. Type /help."));
    } else {
      try {
        const turn = await session.ask(input);
        say(`Patient: ${turn.text}`);
        say(statsLine(turn));
        saved = false;
      } catch (error) {
        say(dim(`(no reply: ${(error as Error).message}. Your question was not kept; try again.)`));
      }
    }
  }
  rl.close();
}

main().catch((error) => {
  if (isAbort(error)) leave("Interview ended.");
  console.error(error);
  rl.close();
  process.exit(1);
});
