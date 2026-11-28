import { connection, NextResponse } from "next/server";
import type { VoiceConfigResponse, VoiceProvider } from "@/modules/voice/types";

export async function GET() {
  await connection();

  const rawProvider = process.env.VOICE_PROVIDER?.trim().toLowerCase();
  const provider: VoiceProvider = rawProvider === "openai" ? "openai" : "gemini";

  const availableProviders = {
    gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
    openai: Boolean(process.env.OPENAI_API_KEY?.trim()),
  };

  const payload: VoiceConfigResponse = {
    provider,
    availableProviders,
    configured: availableProviders[provider],
  };

  return NextResponse.json(payload, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
