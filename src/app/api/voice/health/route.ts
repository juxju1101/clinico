import { GoogleGenAI } from "@google/genai";
import { connection, NextResponse } from "next/server";
import {
  DEFAULT_GEMINI_LIVE_MODEL,
  type VoiceProvider,
} from "@/modules/voice/types";

interface HealthResponse {
  ok: boolean;
  provider: VoiceProvider;
  model: string;
  latencyMs: number;
  error?: string;
}

function jsonHealth(payload: HealthResponse, status: number) {
  return NextResponse.json(payload, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET() {
  await connection();

  const provider: VoiceProvider = "gemini";
  const startMs = Date.now();
  const model =
    process.env.GEMINI_LIVE_MODEL?.trim() || DEFAULT_GEMINI_LIVE_MODEL;
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    return jsonHealth(
      {
        ok: false,
        provider,
        model,
        latencyMs: Date.now() - startMs,
        error: "GEMINI_API_KEY is not configured on the server.",
      },
      503
    );
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { apiVersion: "v1alpha" },
    });
    const now = Date.now();
    const token = await ai.authTokens.create({
      config: {
        uses: 1,
        expireTime: new Date(now + 2 * 60 * 1000).toISOString(),
        newSessionExpireTime: new Date(now + 60 * 1000).toISOString(),
      },
    });
    const latencyMs = Date.now() - startMs;

    if (!token?.name) {
      return jsonHealth(
        {
          ok: false,
          provider,
          model,
          latencyMs,
          error: "Gemini API returned an empty ephemeral token.",
        },
        502
      );
    }

    return jsonHealth(
      {
        ok: true,
        provider,
        model,
        latencyMs,
      },
      200
    );
  } catch {
    return jsonHealth(
      {
        ok: false,
        provider,
        model,
        latencyMs: Date.now() - startMs,
        error: "Failed to mint Gemini Live ephemeral token.",
      },
      502
    );
  }
}
