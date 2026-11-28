import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { cases } from "@/db/schema";
import { getCaseFactsByKey } from "@/lib/patient-engine-server";

export const maxDuration = 30;

const TranscriptTurnSchema = z.object({
  speaker: z.enum(["student", "patient", "system"]),
  text: z.string(),
  timestamp: z.number().optional(),
});

const ExtractFactsRequestSchema = z.object({
  caseId: z.string().min(1).optional(),
  caseKey: z.string().min(1).optional(),
  transcript: z.array(TranscriptTurnSchema),
  revealedFactIds: z.array(z.string().min(1)).optional().default([]),
  elapsedSec: z.number().nonnegative().optional(),
});

interface TruthFact {
  id: string;
  category: string;
  label: string;
  layDescription: string;
  isCritical: boolean;
}

function heuristicExtractFacts(
  transcript: Array<{ speaker: string; text: string }>,
  unrevealedFacts: TruthFact[]
) {
  const patientTurns = transcript.filter((t) => t.speaker === "patient");
  const newlyRevealed: Array<{
    factId: string;
    label: string;
    category: string;
    isCritical: boolean;
    evidenceQuote: string;
  }> = [];

  for (const fact of unrevealedFacts) {
    const tokens = `${fact.label} ${fact.layDescription}`
      .toLowerCase()
      .replace(/[^a-z0-9äöüß\s]/gi, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 4);
    const uniqueTokens = Array.from(new Set(tokens));
    if (uniqueTokens.length === 0) continue;

    for (const turn of patientTurns) {
      const lower = turn.text.toLowerCase();
      const matched = uniqueTokens.filter((tok) => lower.includes(tok));
      const threshold = Math.min(2, uniqueTokens.length);
      if (matched.length >= threshold) {
        newlyRevealed.push({
          factId: fact.id,
          label: fact.label,
          category: fact.category,
          isCritical: fact.isCritical,
          evidenceQuote: turn.text.slice(0, 140),
        });
        break;
      }
    }
  }

  return newlyRevealed;
}

const FACT_EXTRACTION_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["newlyRevealedFacts", "isStuck", "hint"],
  properties: {
    newlyRevealedFacts: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "factId",
          "label",
          "category",
          "isCritical",
          "evidenceQuote",
        ],
        properties: {
          factId: { type: "string" },
          label: { type: "string" },
          category: { type: "string" },
          isCritical: { type: "boolean" },
          evidenceQuote: { type: "string" },
        },
      },
    },
    isStuck: { type: "boolean" },
    hint: {
      anyOf: [
        { type: "null" },
        {
          type: "object",
          additionalProperties: false,
          required: ["category", "message", "severity"],
          properties: {
            category: { type: "string" },
            message: { type: "string" },
            severity: {
              type: "string",
              enum: ["nudge", "suggestion", "warning"],
            },
          },
        },
      ],
    },
  },
} as const;

export async function POST(request: Request) {
  let parsedBody: z.infer<typeof ExtractFactsRequestSchema>;
  try {
    const json = await request.json();
    const parsed = ExtractFactsRequestSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    parsedBody = parsed.data;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body" },
      { status: 400 }
    );
  }

  const { caseId, caseKey, transcript, revealedFactIds, elapsedSec } = parsedBody;

  let truthFacts: TruthFact[] = [];
  let resolvedCaseId = caseId ?? caseKey ?? "unknown";
  let department = "GP";
  let recommendedDurationSec = 420;

  if (caseKey) {
    const engineFacts = getCaseFactsByKey(caseKey);
    if (!engineFacts) {
      return NextResponse.json(
        { error: `Patient engine case '${caseKey}' not found.` },
        { status: 404 }
      );
    }
    truthFacts = engineFacts.map((f) => ({
      id: f.id,
      category: f.category,
      label: f.label,
      layDescription: f.detail,
      isCritical: Boolean(f.isCritical),
    }));
  } else if (caseId) {
    try {
      const db = getDb();
      const [found] = await db
        .select()
        .from(cases)
        .where(eq(cases.id, caseId))
        .limit(1);

      if (!found) {
        return NextResponse.json(
          { error: `Case '${caseId}' not found.` },
          { status: 404 }
        );
      }
      resolvedCaseId = found.id;
      department = found.department;
      recommendedDurationSec = found.recommendedDurationSec;
      truthFacts = found.medicalTruth.facts.map((f) => ({
        id: f.id,
        category: f.category,
        label: f.label,
        layDescription: f.layDescription,
        isCritical: f.isCritical,
      }));
    } catch (err) {
      console.error("Database error in extract-facts:", err);
      return NextResponse.json(
        { error: "Failed to load case from database." },
        { status: 500 }
      );
    }
  } else {
    return NextResponse.json(
      { error: "Either caseKey or caseId is required." },
      { status: 400 }
    );
  }

  if (transcript.length === 0) {
    return NextResponse.json({
      newlyRevealedFacts: [],
      allRevealedFactIds: revealedFactIds,
      isStuck: false,
      hint: null,
    });
  }

  const alreadyRevealedSet = new Set(revealedFactIds);
  const unrevealedFacts = truthFacts.filter((f) => !alreadyRevealedSet.has(f.id));

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    const heuristicNew = heuristicExtractFacts(transcript, unrevealedFacts);
    return NextResponse.json({
      newlyRevealedFacts: heuristicNew,
      allRevealedFactIds: Array.from(
        new Set([...revealedFactIds, ...heuristicNew.map((f) => f.factId)])
      ),
      isStuck: false,
      hint: null,
    });
  }

  const formattedTranscript = transcript
    .map((t, i) => `[${i + 1}] ${t.speaker.toUpperCase()}: ${t.text}`)
    .join("\n");

  const systemPrompt = [
    "You are a clinical simulation fact-tracker.",
    "Analyze the interview transcript between a medical student and a simulated patient.",
    "1) Identify ONLY facts from the UNREVEALED_FACTS list that the patient has clearly disclosed in the transcript.",
    "   - Match each revealed fact to its exact factId, label, category, and isCritical flag.",
    "   - Provide a brief verbatim evidenceQuote from the patient's words.",
    "   - Do NOT mark a fact as revealed if the patient only hinted vaguely or has not yet stated it.",
    "2) Determine if the student is stuck (isStuck = true) — for example, repeating similar questions, getting sidetracked by patient tangents, or missing critical history areas after >= 4 student turns or significant elapsed time.",
    "3) If isStuck is true, provide a concise, actionable coaching hint pointing toward an unrevealed critical area WITHOUT giving away the diagnosis or exact answer. Otherwise set hint to null.",
  ].join("\n");

  const userPrompt = JSON.stringify({
    caseId: resolvedCaseId,
    department,
    elapsedSec: elapsedSec ?? null,
    recommendedDurationSec,
    alreadyRevealedFactIds: revealedFactIds,
    unrevealedFacts: unrevealedFacts.map((f) => ({
      factId: f.id,
      category: f.category,
      label: f.label,
      layDescription: f.layDescription,
      isCritical: f.isCritical,
    })),
    transcript: formattedTranscript,
  });

  try {
    const aiResponse = await fetch(
      "https://api.openai.com/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          temperature: 0.1,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "fact_extraction_result",
              strict: true,
              schema: FACT_EXTRACTION_JSON_SCHEMA,
            },
          },
        }),
      }
    );

    const aiData = await aiResponse.json();
    if (!aiResponse.ok) {
      return NextResponse.json(
        { error: "OpenAI fact extraction failed.", details: aiData },
        { status: aiResponse.status }
      );
    }

    const content = aiData?.choices?.[0]?.message?.content;
    if (typeof content !== "string") {
      return NextResponse.json(
        { error: "Unexpected empty response from OpenAI." },
        { status: 502 }
      );
    }

    const extracted = JSON.parse(content) as {
      newlyRevealedFacts: Array<{
        factId: string;
        label: string;
        category: string;
        isCritical: boolean;
        evidenceQuote: string;
      }>;
      isStuck: boolean;
      hint: {
        category: string;
        message: string;
        severity: "nudge" | "suggestion" | "warning";
      } | null;
    };

    const validFactMap = new Map(truthFacts.map((f) => [f.id, f]));
    const filteredNew = extracted.newlyRevealedFacts
      .filter(
        (item) =>
          validFactMap.has(item.factId) && !alreadyRevealedSet.has(item.factId)
      )
      .map((item) => {
        const truthFact = validFactMap.get(item.factId)!;
        return {
          factId: truthFact.id,
          label: truthFact.label,
          category: truthFact.category,
          isCritical: truthFact.isCritical,
          evidenceQuote: item.evidenceQuote,
        };
      });

    const allRevealedFactIds = Array.from(
      new Set([...revealedFactIds, ...filteredNew.map((f) => f.factId)])
    );

    return NextResponse.json({
      newlyRevealedFacts: filteredNew,
      allRevealedFactIds,
      isStuck: extracted.isStuck,
      hint: extracted.isStuck ? extracted.hint : null,
    });
  } catch (err) {
    console.error("Error in extract-facts:", err);
    return NextResponse.json(
      { error: "Failed to extract facts." },
      { status: 502 }
    );
  }
}
