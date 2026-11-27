import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveOpenAIVoiceName } from "@/modules/voice/types";

const DEFAULT_OPENAI_REALTIME_MODEL = "gpt-4o-realtime-preview-2024-12-17";

const OpenAITokenRequestSchema = z
  .object({
    systemPrompt: z.string().trim().min(1).optional(),
    instructions: z.string().trim().min(1).optional(),
    voiceName: z.string().trim().min(1).optional(),
    voice: z.string().trim().min(1).optional(),
    model: z.string().trim().min(1).optional(),
  })
  .optional();

interface OpenAISessionApiResponse {
  id?: string;
  model?: string;
  voice?: string;
  client_secret?: {
    value?: string;
    expires_at?: number;
  };
}

export async function POST(request: Request) {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: "OPENAI_API_KEY is not configured on the server." },
      { status: 500 }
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
    body?.model ??
    process.env.OPENAI_REALTIME_MODEL?.trim() ??
    DEFAULT_OPENAI_REALTIME_MODEL;
  const voice = resolveOpenAIVoiceName(body?.voiceName ?? body?.voice);
  const instructions = body?.systemPrompt ?? body?.instructions;

  try {
    const response = await fetch(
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

    const data = (await response.json()) as OpenAISessionApiResponse;
    if (!response.ok) {
      return NextResponse.json(
        {
          error: "Failed to mint OpenAI Realtime session token.",
          details: data,
        },
        { status: response.status }
      );
    }

    const clientSecret = data.client_secret?.value;
    if (!clientSecret) {
      return NextResponse.json(
        { error: "OpenAI Realtime session response missing client_secret." },
        { status: 502 }
      );
    }

    return NextResponse.json(
      {
        clientSecret,
        expiresAt: data.client_secret?.expires_at ?? null,
        model: data.model ?? model,
        voice: data.voice ?? voice,
        sessionId: data.id ?? null,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (err) {
    console.error("Error contacting OpenAI Realtime API:", err);
    return NextResponse.json(
      { error: "Failed to contact OpenAI Realtime API." },
      { status: 502 }
    );
  }
}
