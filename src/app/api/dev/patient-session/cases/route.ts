import { connection, NextResponse } from "next/server";
import { devRoutesEnabled, listCases } from "@/modules/patient-agent/case-library";

/** Saved patient cases for the session harness. Labels are student-safe (no diagnosis or facts). */
export async function GET() {
  await connection(); // reads the file system at request time
  if (!devRoutesEnabled()) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(listCases());
}
