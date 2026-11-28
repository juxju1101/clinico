import { connection, NextResponse } from "next/server";
import {
  CURATED_GEMINI_VOICES,
  DEFAULT_GEMINI_LIVE_MODEL,
  DEFAULT_OPENAI_REALTIME_MODEL,
  getCuratedGeminiVoice,
  type VoiceConfigResponse,
  type VoiceProvider,
} from "@/modules/voice/types";

export async function GET(request: Request) {
  await connection();

  const rawProvider = process.env.VOICE_PROVIDER?.trim().toLowerCase();
  const provider: VoiceProvider = rawProvider === "openai" ? "openai" : "gemini";

  const availableProviders = {
    gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
    openai: Boolean(process.env.OPENAI_API_KEY?.trim()),
  };

  const model =
    provider === "openai"
      ? process.env.OPENAI_REALTIME_MODEL?.trim() || DEFAULT_OPENAI_REALTIME_MODEL
      : process.env.GEMINI_LIVE_MODEL?.trim() || DEFAULT_GEMINI_LIVE_MODEL;

  const url = new URL(request.url);
  const requestedVoice = url.searchParams.get("voice") ?? undefined;
  const activeVoice = getCuratedGeminiVoice(requestedVoice);

  const payload: VoiceConfigResponse = {
    provider,
    availableProviders,
    configured: availableProviders[provider],
    model,
    curatedVoices: CURATED_GEMINI_VOICES,
    activeVoice,
  };

  return NextResponse.json(payload, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
