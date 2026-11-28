import { NextResponse } from "next/server";
import { LlmConfigError } from "@/modules/llm";
import { devRoutesEnabled, generateSessionCase } from "@/modules/patient-agent/case-library";

/**
 * Generates a new patient case from optional student preferences (department,
 * difficulty, age, sex), saves it, and returns its session payload. The LLM key
 * is read on the server only and never returned.
 */
export async function POST(request: Request) {
  if (!devRoutesEnabled()) return NextResponse.json({ error: "not found" }, { status: 404 });
  const body = await request.json().catch(() => ({}));
  try {
    const result = await generateSessionCase(body ?? {});
    if ("error" in result) return NextResponse.json(result, { status: 422 });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof LlmConfigError) return NextResponse.json({ error: error.message }, { status: 503 });
    return NextResponse.json({ error: error instanceof Error ? error.message : "generation failed" }, { status: 502 });
  }
}
