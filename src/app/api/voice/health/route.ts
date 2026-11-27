import { GoogleGenAI } from "@google/genai";
import { connection, NextResponse } from "next/server";
import {
  DEFAULT_GEMINI_LIVE_MODEL,
  DEFAULT_OPENAI_REALTIME_MODEL,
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

  const rawProvider = process.env.VOICE_PROVIDER?.trim().toLowerCase();
  const provider: VoiceProvider = rawProvider === "openai" ? "openai" : "gemini";
  const startMs = Date.now();

  if (provider === "openai") {
    const model =
      process.env.OPENAI_REALTIME_MODEL?.trim() ||
      DEFAULT_OPENAI_REALTIME_MODEL;
    const apiKey = process.env.OPENAI_API_KEY?.trim();

    if (!apiKey) {
      return jsonHealth(
        {
          ok: false,
          provider,
          model,
          latencyMs: Date.now() - startMs,
          error: "OPENAI_API_KEY is not configured on the server.",
        },
        503
      );
    }

    try {
      const response = await fetch(
        "https://api.openai.com/v1/realtime/sessions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ model }),
        }
      );

      const latencyMs = Date.now() - startMs;
      if (!response.ok) {
        return jsonHealth(
          {
            ok: false,
            provider,
            model,
            latencyMs,
            error: `OpenAI Realtime token check failed (HTTP ${response.status}).`,
          },
          502
        );
      }

      const data = (await response.json()) as {
        model?: string;
        client_secret?: { value?: string };
      };

      if (!data.client_secret?.value) {
        return jsonHealth(
          {
            ok: false,
            provider,
            model: data.model ?? model,
            latencyMs,
            error: "OpenAI Realtime response missing client_secret.",
          },
          502
        );
      }

      return jsonHealth(
        {
          ok: true,
          provider,
          model: data.model ?? model,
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
          error: "Failed to contact OpenAI Realtime API.",
        },
        502
      );
    }
  }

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
