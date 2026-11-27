import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";
import { z } from "zod";

const DEFAULT_GEMINI_LIVE_MODEL = "gemini-2.5-flash-native-audio-preview-12-2025";

const GeminiTokenRequestSchema = z
  .object({
    model: z.string().trim().min(1).optional(),
    expireMinutes: z.number().int().min(1).max(60).optional(),
  })
  .optional();

export async function POST(request: Request) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: "GEMINI_API_KEY is not configured on the server." },
      { status: 500 }
    );
  }

  let body: z.infer<typeof GeminiTokenRequestSchema>;
  try {
    const rawText = await request.text();
    if (rawText.trim().length > 0) {
      const parsed = GeminiTokenRequestSchema.safeParse(JSON.parse(rawText));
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
    process.env.GEMINI_LIVE_MODEL?.trim() ??
    DEFAULT_GEMINI_LIVE_MODEL;

  const expireMinutes = body?.expireMinutes ?? 30;
  const now = Date.now();
  const expireTime = new Date(now + expireMinutes * 60 * 1000).toISOString();
  const newSessionExpireTime = new Date(now + 2 * 60 * 1000).toISOString();

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { apiVersion: "v1alpha" },
    });

    const token = await ai.authTokens.create({
      config: {
        uses: 1,
        expireTime,
        newSessionExpireTime,
      },
    });

    if (!token?.name) {
      return NextResponse.json(
        { error: "Gemini API returned an empty ephemeral token." },
        { status: 502 }
      );
    }

    return NextResponse.json(
      {
        token: token.name,
        model,
        expiresAt: token.expireTime ?? expireTime,
        newSessionExpiresAt: token.newSessionExpireTime ?? newSessionExpireTime,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (err) {
    console.error("Failed to mint Gemini Live ephemeral token:", err);
    return NextResponse.json(
      { error: "Failed to mint Gemini Live ephemeral token." },
      { status: 502 }
    );
  }
}
