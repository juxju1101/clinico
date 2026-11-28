import { NextResponse } from "next/server";
import { isFaceId } from "@/modules/avatar-v2/faces";

/**
 * Mints a short-lived Simli session token (avatar-v2 experiment). SIMLI_API_KEY
 * stays on the server; the browser only receives the token (valid ~5 minutes,
 * one session). Dev-only unless VIP_ENABLE_DEV_ROUTES=1.
 */
export async function POST(request: Request) {
  if (process.env.NODE_ENV === "production" && process.env.VIP_ENABLE_DEV_ROUTES !== "1") {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const apiKey = process.env.SIMLI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json({ error: "SIMLI_API_KEY is not configured on the server." }, { status: 503 });
  }
  const body = (await request.json().catch(() => null)) as { faceId?: unknown } | null;
  if (!isFaceId(body?.faceId)) return NextResponse.json({ error: "faceId must be a face UUID" }, { status: 400 });

  const res = await fetch("https://api.simli.ai/compose/token", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-simli-api-key": apiKey },
    body: JSON.stringify({
      faceId: body.faceId,
      // Audio arrives as a continuous MediaStream track (listenToMediastreamTrack).
      handleSilence: false,
      maxSessionLength: 900,
      maxIdleTime: 120,
    }),
  }).catch((error: unknown) => error as Error);

  if (res instanceof Error) return NextResponse.json({ error: `Simli unreachable: ${res.message}` }, { status: 502 });
  const data = (await res.json().catch(() => ({}))) as { session_token?: string; warnings?: string[]; detail?: unknown };
  if (!res.ok || !data.session_token || data.session_token === "FAIL TOKEN") {
    return NextResponse.json({ error: `Simli refused the session (${res.status})`, detail: data.detail ?? null }, { status: 502 });
  }
  return NextResponse.json({ session_token: data.session_token, warnings: data.warnings ?? [] });
}
