/**
 * B3.3: offline viewer for the session payload built from a patient case. No API calls.
 *
 *   npm run payload:case                               pick from saved cases (.vip-debug/cases)
 *   npm run payload:case -- some/folder                pick from any folder of case JSON files
 *   npm run payload:case -- path/to/case.json [--personality <id>] [--full]
 *
 * --full prints the whole system prompt instead of its first lines.
 */
import { createInterface } from "node:readline/promises";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { validatePatientCase } from "../src/modules/patient-case/validate";
import { toSessionPayload } from "../src/modules/patient-agent";

const DEFAULT_DIR = resolve(process.env.VIP_DEBUG_DIR ?? ".vip-debug", "cases");

async function chooseFile(target: string): Promise<string | undefined> {
  if (!(existsSync(target) && statSync(target).isDirectory())) return target;
  const files = readdirSync(target).filter((f) => f.endsWith(".json")).sort().map((f) => join(target, f));
  if (files.length === 0) {
    console.log(`No case files in ${target}. Save a generated case (npm run generate:case, then s) or pass a folder or file.`);
    return undefined;
  }
  files.forEach((f, i) => console.log(`${i + 1}) ${f.replace(`${process.cwd()}/`, "")}`));
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question("Choose a case: ")).trim();
  rl.close();
  return files[Number(answer) - 1];
}

async function main() {
  const args = process.argv.slice(2);
  const flag = args.indexOf("--personality");
  const flagValue = flag >= 0 ? flag + 1 : -1;
  const full = args.includes("--full");
  const pathArg = args.find((a, i) => !a.startsWith("--") && i !== flagValue);

  const file = await chooseFile(pathArg ? resolve(pathArg) : DEFAULT_DIR);
  if (!file) return;

  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    console.error(`Could not read ${file}: ${(error as Error).message}`);
    process.exit(1);
  }
  const valid = validatePatientCase(raw);
  if (!valid.ok) {
    console.error(`${file} is not a valid PatientCaseV1:`);
    for (const issue of valid.issues) console.error(`  ${issue.path}: ${issue.message}`);
    process.exit(1);
  }

  let result;
  try {
    result = toSessionPayload(valid.patientCase, { personalityId: flag >= 0 ? args[flagValue] : undefined });
  } catch (error) {
    console.error((error as Error).message);
    console.error(`Available personalities: ${valid.patientCase.personalities.map((p) => p.id).join(", ")}`);
    process.exit(1);
  }

  const shown = full
    ? result.payload
    : {
        ...result.payload,
        systemPrompt: `${result.payload.systemPrompt.split("\n").slice(0, 4).join("\n")}\n… (${result.payload.systemPrompt.length} chars; use --full or npm run prompt:case to see it all)`,
      };
  console.log(`=== ClinicalPatientPayload + proposed speakerMeta (personality ${result.personalityId}) ===`);
  console.log(JSON.stringify(shown, null, 2));
  const p = result.payload.patientMeta!;
  const s = result.payload.speakerMeta;
  console.log("\n=== Who is who ===");
  console.log(`UI shows the patient:   ${p.name}, ${p.age}, ${p.sex ?? "(sex omitted)"}`);
  console.log(`Voice/avatar speaker:   ${s.relationship === "self" ? "the patient" : `the ${s.relationship}`}${s.name ? ` ${s.name}` : ""}, ${s.age}, ${s.sex ?? "(sex omitted)"}; emotion ${s.emotionalBaseline} -> ${s.baselineEmotion}; voice ${s.voiceProfile.profile.ageImpression}, ${s.voiceProfile.profile.timbre}`);
  const { voice, avatar, emotion } = result.presentation;
  console.log("\n=== Resolved presentation (B4.1) ===");
  console.log(`Voice:   ${voice.voiceName} -> Gemini Live "${voice.gemini}", OpenAI Realtime fallback "${voice.openai}" (${voice.fit})`);
  for (const n of voice.notes) console.log(`         - ${n}`);
  console.log(avatar.supported ? `Avatar:  ${avatar.avatarUrl} (body ${avatar.body}; ${avatar.description})` : `Avatar:  UNSUPPORTED. ${avatar.reason}`);
  console.log(`Emotion: baseline ${emotion.baseline} -> voice "${emotion.voice}" -> avatar mood "${emotion.avatarMood}"`);
  console.log("\n=== Compatibility notes ===");
  for (const n of result.compatibility) console.log(`- ${n.field} = ${n.value}: ${n.action}. ${n.reason}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
