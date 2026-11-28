import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";
import { z } from "zod";
import { DEFAULT_CLINICAL_CATEGORIES } from "@/modules/session/adapters";

export const maxDuration = 30;

const COACH_HINT_MODEL =
  process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash";
const COACH_HINT_TIMEOUT_MS = 8000;

const CoachHintRequestSchema = z.object({
  transcript: z
    .array(
      z.object({
        speaker: z.enum(["student", "patient"]),
        text: z.string().max(2000),
      })
    )
    .max(80)
    .default([]),
  openTopics: z.array(z.string().trim().min(1).max(120)).max(24).optional(),
  difficultyLevel: z.number().min(1).max(10).optional(),
});

const COACH_SYSTEM_INSTRUCTION = [
  "You are a concise, Socratic clinical skills preceptor observing a medical student's live patient interview.",
  "Your job is to offer ONE short Socratic coaching hint (strictly ONE sentence, max 22 words) guiding the student toward an unexplored clinical history area.",
  "Strict rules:",
  "- NEVER mention, hint at, or spoil any diagnosis, differential diagnosis, or medical conclusion.",
  "- NEVER speak as the patient or write dialogue for the patient.",
  "- Frame the hint as a gentle, open-ended question or prompt about what history category to explore next.",
  "- Output strictly valid JSON with keys: {\"hint\": string, \"targetTopic\": string}.",
].join("\n");

function extractJsonObject(
  raw: string
): { hint?: string; targetTopic?: string } | null {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned) as { hint?: string; targetTopic?: string };
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]) as { hint?: string; targetTopic?: string };
    } catch {
      return null;
    }
  }
}

/**
 * Ensures the returned coaching hint is a single clean sentence without surrounding quotes.
 */
function normalizeSingleSentenceHint(rawHint: string): string {
  const stripped = rawHint.replace(/^["']|["']$/g, "").replace(/\s+/g, " ").trim();
  const firstSentenceMatch = stripped.match(/^.+?[.!?](?=\s|$)/);
  return firstSentenceMatch ? firstSentenceMatch[0].trim() : stripped;
}

export async function POST(request: Request) {
  let parsedBody: z.infer<typeof CoachHintRequestSchema>;
  try {
    const raw = await request.json();
    const result = CoachHintRequestSchema.safeParse(raw);
    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid coach-hint payload", details: result.error.flatten() },
        { status: 400 }
      );
    }
    parsedBody = result.data;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: "GEMINI_API_KEY is not configured on the server." },
      { status: 503 }
    );
  }

  const topics =
    parsedBody.openTopics && parsedBody.openTopics.length > 0
      ? parsedBody.openTopics
      : [...DEFAULT_CLINICAL_CATEGORIES];

  const recentTurns = parsedBody.transcript.slice(-16);
  const formattedTranscript =
    recentTurns.length > 0
      ? recentTurns
          .map(
            (t) =>
              `${t.speaker === "student" ? "Student" : "Patient"}: ${t.text.trim()}`
          )
          .join("\n")
      : "(Interview has just started; no turns recorded yet.)";

  const prompt = [
    `Open clinical history categories to consider: ${topics.join(", ")}`,
    parsedBody.difficultyLevel
      ? `Observed patient resistance level (1-10): ${parsedBody.difficultyLevel}`
      : null,
    "",
    "Recent transcript:",
    formattedTranscript,
    "",
    'Return JSON {"hint": "<1 Socratic sentence>", "targetTopic": "<one category from the list>"}.',
  ]
    .filter(Boolean)
    .join("\n");

  const startMs = Date.now();
  try {
    const ai = new GoogleGenAI({ apiKey });
    let response;
    const callModel = () =>
      ai.models.generateContent({
        model: COACH_HINT_MODEL,
        contents: prompt,
        config: {
          systemInstruction: COACH_SYSTEM_INSTRUCTION,
          temperature: 0.4,
          maxOutputTokens: 256,
          responseMimeType: "application/json",
          thinkingConfig: { thinkingBudget: 0 },
          abortSignal: AbortSignal.timeout(COACH_HINT_TIMEOUT_MS),
        },
      });

    try {
      response = await callModel();
    } catch (firstErr) {
      const errName = firstErr instanceof Error ? firstErr.name : "";
      const msg = firstErr instanceof Error ? firstErr.message : "";
      const isTimeout =
        errName === "TimeoutError" ||
        errName === "AbortError" ||
        msg.includes("aborted") ||
        msg.includes("timed out");
      if (isTimeout) throw firstErr;

      const isTransient =
        msg.includes("ENETUNREACH") ||
        msg.includes("fetch failed") ||
        msg.includes("ECONNRESET") ||
        msg.includes("ETIMEDOUT");
      if (!isTransient) throw firstErr;
      await new Promise((r) => setTimeout(r, 300));
      response = await callModel();
    }

    const rawText = response.text?.trim() ?? "";
    const parsed = extractJsonObject(rawText);
    const fallbackTopic = topics[0] ?? "Clinical History";
    const cleanedPlainText = rawText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();
    const candidateHint =
      parsed?.hint?.trim() ||
      (cleanedPlainText.length > 0 && !cleanedPlainText.startsWith("{")
        ? cleanedPlainText
        : `What haven't you asked yet about the patient's ${fallbackTopic.toLowerCase()}?`);
    const hint = normalizeSingleSentenceHint(candidateHint);
    const targetTopic = parsed?.targetTopic?.trim() || fallbackTopic;

    return NextResponse.json(
      {
        hint,
        targetTopic,
        latencyMs: Date.now() - startMs,
        model: COACH_HINT_MODEL,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[/api/voice/coach-hint] generation failed:", err);
    const errName = err instanceof Error ? err.name : "";
    const errMsg = err instanceof Error ? err.message : "";
    const isTimeout =
      errName === "TimeoutError" ||
      errName === "AbortError" ||
      errMsg.includes("aborted") ||
      errMsg.includes("timed out");
    return NextResponse.json(
      {
        error: isTimeout
          ? `Coach hint timed out after ${COACH_HINT_TIMEOUT_MS / 1000}s. Please try again.`
          : "Failed to generate Socratic coaching hint.",
      },
      { status: isTimeout ? 504 : 502, headers: { "Cache-Control": "no-store" } }
    );
  }
}
