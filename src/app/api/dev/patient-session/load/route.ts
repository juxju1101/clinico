import { NextResponse } from "next/server";
import { devRoutesEnabled, loadSessionCase } from "@/modules/patient-agent/case-library";

/** Loads one listed case, validates it, and returns its session payload. No LLM call. */
export async function POST(request: Request) {
  if (!devRoutesEnabled()) return NextResponse.json({ error: "not found" }, { status: 404 });
  const body = (await request.json().catch(() => null)) as { key?: unknown; avatarStyle?: unknown } | null;
  if (typeof body?.key !== "string") return NextResponse.json({ error: "key is required" }, { status: 400 });
  const result = loadSessionCase(body.key, process.env, body.avatarStyle);
  if ("error" in result) return NextResponse.json(result, { status: 404 });
  return NextResponse.json(result);
}
