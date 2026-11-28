/**
 * Offline viewer for the conversational patient prompt (B3.1). No API calls.
 *
 *   npm run prompt:case                              pick from saved cases (.vip-debug/cases)
 *   npm run prompt:case -- some/folder               pick from any folder of case JSON files
 *   npm run prompt:case -- path/to/case.json         a specific file
 *   npm run prompt:case -- path/to/case.json --personality <id>
 */
import { createInterface } from "node:readline/promises";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { validatePatientCase } from "../src/modules/patient-case/validate";
import { buildConversationPrompt, CONVERSATION_PROMPT_VERSION } from "../src/modules/patient-agent";

const DEFAULT_DIR = resolve(process.env.VIP_DEBUG_DIR ?? ".vip-debug", "cases");

function listCandidates(dir: string): string[] {
  return existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => join(dir, f)) : [];
}

async function pickFile(dir: string): Promise<string | undefined> {
  const files = listCandidates(dir);
  if (files.length === 0) {
    console.log(`No case files in ${dir}. Save a generated case (npm run generate:case, then s) or pass a folder or file.`);
    return undefined;
  }
  files.forEach((f, i) => console.log(`${i + 1}) ${f.replace(`${process.cwd()}/`, "")}`));
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question("Choose a number: ")).trim();
  rl.close();
  return files[Number(answer) - 1];
}

async function main() {
  const args = process.argv.slice(2);
  const personalityFlag = args.indexOf("--personality");
  const personalityId = personalityFlag >= 0 ? args[personalityFlag + 1] : undefined;
  const flagValueIndex = personalityFlag >= 0 ? personalityFlag + 1 : -1;
  const pathArg = args.find((a, i) => !a.startsWith("--") && i !== flagValueIndex);

  const target = pathArg ? resolve(pathArg) : DEFAULT_DIR;
  const file = existsSync(target) && statSync(target).isDirectory() ? await pickFile(target) : target;
  if (!file) return;

  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    console.error(`Could not read ${file}: ${(error as Error).message}`);
    process.exit(1);
  }

  const result = validatePatientCase(raw);
  if (!result.ok) {
    console.error(`${file} is not a valid PatientCaseV1. The prompt is only built from validated cases:`);
    for (const issue of result.issues) console.error(`  ${issue.path}: ${issue.message}`);
    process.exit(1);
  }

  const doc = result.patientCase;
  let prompt: string;
  try {
    prompt = buildConversationPrompt(doc, { personalityId });
  } catch (error) {
    console.error((error as Error).message);
    console.error(`Available personalities: ${doc.personalities.map((p) => p.id).join(", ")}`);
    process.exit(1);
  }

  const personas = doc.personalities.map((p) => (p.id === (personalityId ?? doc.defaultPersonalityId) ? `${p.id} (active)` : p.id));
  console.log(`=== ${doc.metadata.id} | ${CONVERSATION_PROMPT_VERSION} | personalities: ${personas.join(", ")} ===\n`);
  console.log(prompt);
  console.log(`\n=== ${prompt.length} chars, about ${Math.round(prompt.length / 4)} tokens (estimate) ===`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
