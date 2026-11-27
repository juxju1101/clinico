/**
 * Validates patient case JSON files against schema v1.
 *
 * Usage: npm run validate:case -- <file-or-dir> [more ...]
 *   - A directory validates every *.json file directly inside it (not recursive).
 * Exits with code 1 if any file is invalid or unreadable.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { validatePatientCase } from "../src/modules/patient-case/validate";

function expandTargets(targets: string[]): string[] {
  return targets.flatMap((target) => {
    if (!statSync(target).isDirectory()) return [target];
    return readdirSync(target)
      .filter((name) => name.endsWith(".json"))
      .sort()
      .map((name) => join(target, name));
  });
}

const targets = process.argv.slice(2);
if (targets.length === 0) {
  console.error("Usage: npm run validate:case -- <file-or-dir> [more ...]");
  process.exit(2);
}

let valid = 0;
let invalid = 0;

for (const file of expandTargets(targets)) {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    invalid++;
    console.error(`FAIL ${file}: not readable as JSON (${(error as Error).message})`);
    continue;
  }

  const result = validatePatientCase(raw);
  if (result.ok) {
    valid++;
    console.log(`OK   ${file}`);
  } else {
    invalid++;
    console.error(`FAIL ${file}`);
    for (const issue of result.issues) {
      console.error(`  ${issue.path}: ${issue.message}`);
    }
  }
}

console.log(`\n${valid} valid, ${invalid} invalid`);
process.exit(invalid > 0 ? 1 : 0);
