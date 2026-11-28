/* eslint-disable @typescript-eslint/no-explicit-any -- tests and fixtures deliberately build and mutate arbitrary JSON */
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const VALID = resolve(__dirname, "../fixtures/patient-case/valid");

/** Loads a valid B1 fixture by file name. Test-only. */
export function loadFixture(name: string): any {
  return JSON.parse(readFileSync(join(VALID, name), "utf8"));
}
