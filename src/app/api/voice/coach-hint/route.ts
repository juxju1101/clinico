import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createDeepSeekChat, readDeepSeekConfig } from "@/modules/llm/deepseek";
import { DEFAULT_CLINICAL_CATEGORIES } from "@/modules/session/adapters";

export const maxDuration = 30;

const COACH_HINT_TIMEOUT_MS = 3500;
const COACH_HINT_MAX_TOKENS = 250;
const GEMINI_FALLBACK_MODEL = "gemini-2.5-flash";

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
  "You are a concise Socratic clinical preceptor observing a medical interview.",
  "Return ONE short Socratic coaching hint (1 sentence, <=22 words) guiding the student to an unexplored history area.",
  "Rules: NEVER reveal or hint at a diagnosis; NEVER speak as the patient; frame as an open question.",
  'Output strictly valid JSON: {"hint": string, "targetTopic": string}.',
].join(" ");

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

/**
 * Instant deterministic fallback hint prioritized from unrevealed red-flag or
 * high-priority clinical history categories so Coach Hints never hang or time out.
 */
function buildDeterministicFallbackHint(topics: string[]): {
  hint: string;
  targetTopic: string;
} {
  const prioritized =
    topics.find((t) => /red[\s_-]?flag/i.test(t)) ??
    topics[0] ??
    "Clinical History";
  const key = prioritized.toLowerCase().replace(/[_-]+/g, " ").trim();

  const templates: Record<string, string> = {
    "red flag":
      "Have you screened for any red-flag symptoms or warning signs that could change clinical urgency?",
    "chief complaint":
      "What open-ended question could help clarify the patient's main concern in their own words?",
    hpi:
      "What details about onset, timing, severity, or modifying factors haven't you explored yet?",
    pmh:
      "Have you asked about relevant past medical or surgical history that might inform this presentation?",
    "past medical history":
      "Have you asked about relevant past medical or surgical history that might inform this presentation?",
    medications:
      "What current medications, over-the-counter remedies, or recent changes haven't you asked about yet?",
    allergies:
      "Have you checked whether the patient has any medication or environmental allergies?",
    "family history":
      "Could there be relevant family history you haven't asked the patient about yet?",
    "social history":
      "Have you explored lifestyle, occupation, or social factors that could be relevant here?",
    "review of systems":
      "Which associated symptoms or review-of-systems areas haven't you checked yet?",
  };

  const hint =
    templates[key] ??
    `What haven't you asked yet to explore the patient's ${key}?`;
  return { hint, targetTopic: prioritized };
}

async function generateHintWithLlm(prompt: string): Promise<{
  rawText: string;
  model: string;
}> {
  const deepseekKey = process.env.DEEPSEEK_API_KEY?.trim();
  if (deepseekKey) {
    const config = readDeepSeekConfig({
      ...process.env,
      DEEPSEEK_THINKING: "none",
      DEEPSEEK_TIMEOUT_MS: String(COACH_HINT_TIMEOUT_MS),
    });
    const chat = createDeepSeekChat(config, {
      temperature: 0.4,
      maxOutputTokens: COACH_HINT_MAX_TOKENS,
    });
    const res = await chat.chat([
      { role: "system", content: COACH_SYSTEM_INSTRUCTION },
      { role: "user", content: prompt },
    ]);
    return { rawText: res.content.trim(), model: config.model };
  }

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    const model = GEMINI_FALLBACK_MODEL;
    const ai = new GoogleGenAI({ apiKey: geminiKey });
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction: COACH_SYSTEM_INSTRUCTION,
        temperature: 0.4,
        maxOutputTokens: COACH_HINT_MAX_TOKENS,
        responseMimeType: "application/json",
        thinkingConfig: { thinkingBudget: 0 },
        abortSignal: AbortSignal.timeout(COACH_HINT_TIMEOUT_MS),
      },
    });
    return { rawText: response.text?.trim() ?? "", model };
  }

  throw new Error("No LLM API key configured for coach hint");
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

  const topics =
    parsedBody.openTopics && parsedBody.openTopics.length > 0
      ? parsedBody.openTopics
      : [...DEFAULT_CLINICAL_CATEGORIES];

  const recentTurns = parsedBody.transcript.slice(-10);
  const formattedTranscript =
    recentTurns.length > 0
      ? recentTurns
          .map(
            (t) =>
              `${t.speaker === "student" ? "S" : "P"}: ${t.text.trim().slice(0, 300)}`
          )
          .join("\n")
      : "(Interview just started.)";

  const prompt = [
    `Open areas (priority order): ${topics.slice(0, 8).join(", ")}`,
    parsedBody.difficultyLevel ? `Difficulty: ${parsedBody.difficultyLevel}/10` : null,
    formattedTranscript,
    'Return JSON {"hint":"<1 Socratic sentence>","targetTopic":"<area>"}.',
  ]
    .filter(Boolean)
    .join("\n");

  const startMs = Date.now();
  try {
    const { rawText, model } = await Promise.race([
      generateHintWithLlm(prompt),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Coach hint LLM timeout")), COACH_HINT_TIMEOUT_MS)
      ),
    ]);

    const parsed = extractJsonObject(rawText);
    const fallback = buildDeterministicFallbackHint(topics);
    const cleanedPlainText = rawText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();
    const candidateHint =
      parsed?.hint?.trim() ||
      (cleanedPlainText.length > 0 && !cleanedPlainText.startsWith("{")
        ? cleanedPlainText
        : fallback.hint);
    const hint = normalizeSingleSentenceHint(candidateHint);
    const targetTopic = parsed?.targetTopic?.trim() || fallback.targetTopic;

    return NextResponse.json(
      {
        hint,
        targetTopic,
        latencyMs: Date.now() - startMs,
        model,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.warn("[/api/voice/coach-hint] using deterministic fallback:", err instanceof Error ? err.message : err);
    const fallback = buildDeterministicFallbackHint(topics);
    return NextResponse.json(
      {
        hint: fallback.hint,
        targetTopic: fallback.targetTopic,
        latencyMs: Date.now() - startMs,
        model: "deterministic-fallback",
        fallback: true,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }
}
