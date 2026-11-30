import { connection, NextResponse } from "next/server";
import {
  CURATED_GEMINI_VOICES,
  DEFAULT_GEMINI_LIVE_MODEL,
  getCuratedGeminiVoice,
  type VoiceConfigResponse,
} from "@/modules/voice/types";

export async function GET(request: Request) {
  await connection();

  const configured = Boolean(process.env.GEMINI_API_KEY?.trim());
  const model =
    process.env.GEMINI_LIVE_MODEL?.trim() || DEFAULT_GEMINI_LIVE_MODEL;

  const url = new URL(request.url);
  const requestedVoice = url.searchParams.get("voice") ?? undefined;
  const activeVoice = getCuratedGeminiVoice(requestedVoice);

  const payload: VoiceConfigResponse = {
    provider: "gemini",
    configured,
    model,
    curatedVoices: CURATED_GEMINI_VOICES,
    activeVoice,
  };

  return NextResponse.json(payload, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
