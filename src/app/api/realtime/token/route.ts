import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { cases, type CaseRow } from "@/db/schema";

const TokenRequestSchema = z
  .object({
    caseId: z.string().min(1).optional(),
    model: z.string().min(1).optional(),
    voice: z.string().min(1).optional(),
    instructions: z.string().min(1).optional(),
  })
  .optional();

function buildRealtimePatientInstructions(caseRow: CaseRow): string {
  const { persona, medicalTruth, difficulty } = caseRow;
  const factLines = medicalTruth.facts.map(
    (f) =>
      `- [${f.category}] ${f.layDescription} (Disclosure rule: ${f.disclosureTrigger})`
  );

  return [
    `You are roleplaying as ${persona.name}, a ${persona.age}-year-old ${persona.sex} (${persona.occupation}) in a ${medicalTruth.setting}.`,
    `Difficulty level: ${difficulty}/10. Archetype: ${persona.archetype}.`,
    `Personality traits: ${persona.personalityTraits.join(", ")}.`,
    `Communication style: ${persona.communicationStyle}`,
    `Baseline emotion: ${persona.baselineEmotion}.`,
    persona.systemPromptDirectives,
    "",
    "Medical truth you know (strictly use lay language and follow each disclosure rule):",
    ...factLines,
    "",
    "Stay in character at all times. Never break character, never mention medical checklists, and never use clinical jargon you wouldn't naturally know.",
  ].join("\n");
}

export async function POST(request: Request) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "OPENAI_API_KEY is not configured on the server." },
      { status: 500 }
    );
  }

  let body: z.infer<typeof TokenRequestSchema> = undefined;
  try {
    const rawText = await request.text();
    if (rawText.trim().length > 0) {
      const parsed = TokenRequestSchema.safeParse(JSON.parse(rawText));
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

  let voice = body?.voice ?? "alloy";
  let instructions = body?.instructions;

  if (body?.caseId) {
    try {
      const db = getDb();
      const [caseRow] = await db
        .select()
        .from(cases)
        .where(eq(cases.id, body.caseId))
        .limit(1);

      if (!caseRow) {
        return NextResponse.json(
          { error: `Case '${body.caseId}' not found.` },
          { status: 404 }
        );
      }

      if (!body.voice && caseRow.persona.voice) {
        voice = caseRow.persona.voice;
      }
      if (!instructions) {
        instructions = buildRealtimePatientInstructions(caseRow);
      }
    } catch (err) {
      console.error("Failed to load case for realtime token:", err);
      return NextResponse.json(
        { error: "Failed to load case configuration." },
        { status: 500 }
      );
    }
  }

  const model = body?.model ?? "gpt-4o-realtime-preview-2024-12-17";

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
          ...(instructions ? { instructions } : {}),
          input_audio_transcription: {
            model: "whisper-1",
          },
          turn_detection: {
            type: "server_vad",
          },
        }),
      }
    );

    const data = await response.json();
    if (!response.ok) {
      return NextResponse.json(
        {
          error: "Failed to mint OpenAI Realtime session token.",
          details: data,
        },
        { status: response.status }
      );
    }

    return NextResponse.json(data, { status: 200 });
  } catch (err) {
    console.error("Error contacting OpenAI Realtime API:", err);
    return NextResponse.json(
      { error: "Failed to contact OpenAI Realtime API." },
      { status: 502 }
    );
  }
}
