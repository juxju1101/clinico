import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveOpenAIVoiceName } from "@/modules/voice/types";

const DEFAULT_OPENAI_REALTIME_MODEL = "gpt-realtime";

const OpenAITokenRequestSchema = z
  .object({
    systemPrompt: z.string().trim().min(1).optional(),
    instructions: z.string().trim().min(1).optional(),
    voiceName: z.string().trim().min(1).optional(),
    voice: z.string().trim().min(1).optional(),
    model: z.string().trim().min(1).optional(),
  })
  .optional();

interface OpenAIErrorBody {
  error?: {
    message?: string;
    type?: string;
    code?: string;
  };
}

interface OpenAIClientSecretApiResponse extends OpenAIErrorBody {
  value?: string;
  expires_at?: number;
  client_secret?: {
    value?: string;
    expires_at?: number;
  };
  session?: {
    id?: string;
    model?: string;
    voice?: string;
    audio?: {
      output?: {
        voice?: string;
      };
    };
  };
}

interface OpenAISessionApiResponse extends OpenAIErrorBody {
  id?: string;
  model?: string;
  voice?: string;
  client_secret?: {
    value?: string;
    expires_at?: number;
  };
}

function extractOpenAIErrorMessage(
  data: unknown,
  fallbackStatus: number
): string {
  if (data && typeof data === "object" && "error" in data) {
    const err = (data as OpenAIErrorBody).error;
    if (err?.message && typeof err.message === "string") {
      return err.message;
    }
  }
  return `OpenAI Realtime API returned HTTP ${fallbackStatus}.`;
}

export async function POST(request: Request) {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: "OPENAI_API_KEY is not configured in .env" },
      { status: 503 }
    );
  }

  let body: z.infer<typeof OpenAITokenRequestSchema>;
  try {
    const rawText = await request.text();
    if (rawText.trim().length > 0) {
      const parsed = OpenAITokenRequestSchema.safeParse(JSON.parse(rawText));
      if (!parsed.success) {
        return NextResponse.json(
          { error: "Invalid request payload", details: parsed.error.flatten() },
          { status: 400 }
        );
      }
      body = parsed.data;
    }
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body" },
      { status: 400 }
    );
  }

  const model =
    body?.model ||
    process.env.OPENAI_REALTIME_MODEL?.trim() ||
    DEFAULT_OPENAI_REALTIME_MODEL;
  const voice = resolveOpenAIVoiceName(body?.voiceName ?? body?.voice);
  const instructions = body?.systemPrompt ?? body?.instructions;

  try {
    // 1. Try GA Realtime ephemeral secret endpoint first
    const gaResponse = await fetch(
      "https://api.openai.com/v1/realtime/client_secrets",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          session: {
            type: "realtime",
            model,
          },
        }),
      }
    );

    const gaData = (await gaResponse
      .json()
      .catch(() => ({}))) as OpenAIClientSecretApiResponse;

    if (gaResponse.ok) {
      const clientSecret = gaData.value ?? gaData.client_secret?.value;
      if (!clientSecret) {
        return NextResponse.json(
          {
            error:
              "OpenAI Realtime client_secrets response missing client secret value.",
          },
          { status: 502 }
        );
      }

      return NextResponse.json(
        {
          clientSecret,
          expiresAt:
            gaData.expires_at ?? gaData.client_secret?.expires_at ?? null,
          model: gaData.session?.model ?? model,
          voice:
            gaData.session?.audio?.output?.voice ??
            gaData.session?.voice ??
            voice,
          sessionId: gaData.session?.id ?? null,
          endpointUsed: "client_secrets" as const,
        },
        {
          status: 200,
          headers: { "Cache-Control": "no-store" },
        }
      );
    }

    // Surface auth/quota errors immediately; fall back to /v1/realtime/sessions on 404/400
    if (gaResponse.status !== 404 && gaResponse.status !== 400) {
      return NextResponse.json(
        {
          error: extractOpenAIErrorMessage(gaData, gaResponse.status),
          details: gaData,
        },
        { status: gaResponse.status }
      );
    }

    // 2. Fallback to legacy /v1/realtime/sessions endpoint
    const legacyResponse = await fetch(
      "https://api.openai.com/v1/realtime/sessions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          voice,
          modalities: ["audio", "text"],
          ...(instructions ? { instructions } : {}),
          input_audio_transcription: {
            model: "whisper-1",
          },
          turn_detection: {
            type: "server_vad",
            threshold: 0.75,
            prefix_padding_ms: 300,
            silence_duration_ms: 1000,
            create_response: true,
            interrupt_response: true,
          },
        }),
      }
    );

    const legacyData = (await legacyResponse
      .json()
      .catch(() => ({}))) as OpenAISessionApiResponse;

    if (!legacyResponse.ok) {
      return NextResponse.json(
        {
          error: extractOpenAIErrorMessage(legacyData, legacyResponse.status),
          details: legacyData,
        },
        { status: legacyResponse.status }
      );
    }

    const clientSecret = legacyData.client_secret?.value;
    if (!clientSecret) {
      return NextResponse.json(
        { error: "OpenAI Realtime session response missing client_secret." },
        { status: 502 }
      );
    }

    return NextResponse.json(
      {
        clientSecret,
        expiresAt: legacyData.client_secret?.expires_at ?? null,
        model: legacyData.model ?? model,
        voice: legacyData.voice ?? voice,
        sessionId: legacyData.id ?? null,
        endpointUsed: "sessions" as const,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (err) {
    console.error("Error contacting OpenAI Realtime API:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to contact OpenAI Realtime API.",
      },
      { status: 502 }
    );
  }
}
