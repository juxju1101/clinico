import { NextResponse } from "next/server";
import { z } from "zod";

const DEFAULT_OPENAI_REALTIME_MODEL = "gpt-realtime-2.1";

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

  try {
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

    if (!gaResponse.ok) {
      return NextResponse.json(
        {
          error: extractOpenAIErrorMessage(gaData, gaResponse.status),
          details: gaData,
        },
        { status: gaResponse.status }
      );
    }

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
        model: gaData.session?.model ?? model,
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
