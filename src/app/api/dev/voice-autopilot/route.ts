import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";

interface AutopilotTranscriptItem {
  speaker: "student" | "patient";
  text: string;
}

interface AutopilotRequestBody {
  transcript?: AutopilotTranscriptItem[];
  caseSummary?: {
    name?: string;
    department?: string;
    chiefComplaint?: string;
    setting?: string;
  };
  turnNumber?: number;
  maxTurns?: number;
}

const AUTOPILOT_MODEL = "gemini-3.8-flash";

const DOCTOR_SYSTEM_INSTRUCTION = [
  "You are Dr. Taylor, an experienced, empathetic physician conducting a live spoken medical interview with a simulated patient.",
  "Your goal is to gather a thorough, focused clinical history in a natural, conversational bedside manner.",
  "Rules:",
  "- Output ONLY the exact spoken words Dr. Taylor says next (1-2 short, natural sentences, ending with a clear question when appropriate).",
  "- Do NOT include speaker labels (no 'Dr. Taylor:'), quotes, markdown, bullet points, or stage directions.",
  "- Acknowledge what the patient just said briefly and naturally before probing the next relevant clinical area.",
  "- Progress logically through history-taking: chief complaint details (onset, duration, character, severity, radiation, triggers/relieving factors), associated red-flag symptoms (shortness of breath, sweating, nausea, dizziness, etc.), past medical history, regular medications and adherence, allergies, social history (smoking, alcohol, lifestyle), and family history.",
  "- Never repeat a question that has already been answered in the transcript.",
].join("\n");

export async function POST(request: Request) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: "GEMINI_API_KEY is not configured on the server." },
      { status: 503 }
    );
  }

  let body: AutopilotRequestBody;
  try {
    body = (await request.json()) as AutopilotRequestBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const transcript = Array.isArray(body.transcript) ? body.transcript : [];
  const turnNumber =
    typeof body.turnNumber === "number" && body.turnNumber > 0
      ? body.turnNumber
      : 1;
  const maxTurns =
    typeof body.maxTurns === "number" && body.maxTurns > 0 ? body.maxTurns : 8;

  const formattedTranscript =
    transcript.length > 0
      ? transcript
          .map((item) => {
            const role = item.speaker === "student" ? "Dr. Taylor" : "Patient";
            return `${role}: ${item.text.trim()}`;
          })
          .join("\n")
      : "(No conversation yet.)";

  const contextLines: string[] = [];
  if (body.caseSummary?.setting) {
    contextLines.push(`Setting: ${body.caseSummary.setting}`);
  }
  if (body.caseSummary?.department) {
    contextLines.push(`Department: ${body.caseSummary.department}`);
  }
  if (body.caseSummary?.name) {
    contextLines.push(`Patient Name: ${body.caseSummary.name}`);
  }

  const prompt = [
    ...contextLines,
    `Interview Progress: Turn ${turnNumber} of ${maxTurns}.`,
    "",
    "Transcript so far:",
    formattedTranscript,
    "",
    turnNumber >= maxTurns
      ? "This is the final turn of the interview. Briefly summarize your immediate next clinical step or reassurance and ask one final clarifying question if needed."
      : "Generate Dr. Taylor's next natural spoken follow-up question:",
  ].join("\n");

  const startMs = Date.now();
  try {
    const ai = new GoogleGenAI({ apiKey });
    let response;
    try {
      response = await ai.models.generateContent({
        model: AUTOPILOT_MODEL,
        contents: prompt,
        config: {
          systemInstruction: DOCTOR_SYSTEM_INSTRUCTION,
          temperature: 0.6,
          maxOutputTokens: 160,
        },
      });
    } catch (firstErr) {
      const msg = firstErr instanceof Error ? firstErr.message : "";
      const isTransient =
        msg.includes("ENETUNREACH") ||
        msg.includes("fetch failed") ||
        msg.includes("ECONNRESET") ||
        msg.includes("ETIMEDOUT");
      if (!isTransient) throw firstErr;
      await new Promise((r) => setTimeout(r, 350));
      response = await ai.models.generateContent({
        model: AUTOPILOT_MODEL,
        contents: prompt,
        config: {
          systemInstruction: DOCTOR_SYSTEM_INSTRUCTION,
          temperature: 0.6,
          maxOutputTokens: 160,
        },
      });
    }

    const rawText = response.text?.trim() ?? "";
    const question = rawText
      .replace(/^(Dr\.?\s*Taylor|Doctor)\s*:\s*/i, "")
      .replace(/^["']|["']$/g, "")
      .trim();

    if (!question) {
      return NextResponse.json(
        { error: "Autopilot model returned an empty response." },
        { status: 502 }
      );
    }

    return NextResponse.json(
      {
        question,
        model: AUTOPILOT_MODEL,
        latencyMs: Date.now() - startMs,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to generate autopilot turn.";
    console.error("Voice autopilot error:", err);
    return NextResponse.json(
      { error: message },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    );
  }
}
