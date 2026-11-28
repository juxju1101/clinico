import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import {
  cases,
  sessions,
  type RevealedFactRecord,
  type SessionFeedback,
} from "@/db/schema";

export const maxDuration = 30;

const TranscriptTurnSchema = z.object({
  speaker: z.enum(["student", "patient", "system"]),
  text: z.string(),
  timestamp: z.number().optional(),
});

const EvaluateSessionRequestSchema = z.object({
  sessionId: z.string().uuid().optional(),
  caseId: z.string().min(1),
  guestName: z.string().trim().min(1).default("Guest Student"),
  durationSec: z.number().int().nonnegative(),
  transcript: z.array(TranscriptTurnSchema).min(1),
  revealedFactIds: z.array(z.string().min(1)).optional().default([]),
});

const EVALUATION_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "overallScore",
    "status",
    "summary",
    "nextStepAssessment",
    "skillBreakdown",
    "revealedFactIds",
    "missedCriticalFacts",
    "strengths",
    "improvements",
  ],
  properties: {
    overallScore: { type: "integer" },
    status: { type: "string", enum: ["passed", "repeat"] },
    summary: { type: "string" },
    nextStepAssessment: {
      type: "object",
      additionalProperties: false,
      required: [
        "suggestedByStudent",
        "usedRawDiagnosisInsteadOfPlan",
        "studentActionSummary",
        "expectedNextStep",
        "feedback",
      ],
      properties: {
        suggestedByStudent: { type: "boolean" },
        usedRawDiagnosisInsteadOfPlan: { type: "boolean" },
        studentActionSummary: { type: "string" },
        expectedNextStep: { type: "string" },
        feedback: { type: "string" },
      },
    },
    skillBreakdown: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["dimension", "label", "score", "notes"],
        properties: {
          dimension: {
            type: "string",
            enum: [
              "rapport_empathy",
              "history_completeness",
              "question_structure",
              "red_flag_recognition",
              "next_step_management",
            ],
          },
          label: { type: "string" },
          score: { type: "integer" },
          notes: { type: "string" },
        },
      },
    },
    revealedFactIds: {
      type: "array",
      items: { type: "string" },
    },
    missedCriticalFacts: {
      type: "array",
      items: { type: "string" },
    },
    strengths: {
      type: "array",
      items: { type: "string" },
    },
    improvements: {
      type: "array",
      items: { type: "string" },
    },
  },
} as const;

export async function POST(request: Request) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "OPENAI_API_KEY is not configured on the server." },
      { status: 500 }
    );
  }

  let parsedBody: z.infer<typeof EvaluateSessionRequestSchema>;
  try {
    const json = await request.json();
    const parsed = EvaluateSessionRequestSchema.safeParse(json);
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

  const { sessionId, caseId, guestName, durationSec, transcript, revealedFactIds } =
    parsedBody;

  const db = getDb();
  let caseRow;
  try {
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
    caseRow = found;
  } catch (err) {
    console.error("Database error loading case for evaluation:", err);
    return NextResponse.json(
      { error: "Failed to load case from database." },
      { status: 500 }
    );
  }

  const formattedTranscript = transcript
    .map((t, i) => `[${i + 1}] ${t.speaker.toUpperCase()}: ${t.text}`)
    .join("\n");

  const systemPrompt = [
    "You are an attending physician grading a medical student's clinical history-taking and next-step communication.",
    "Evaluate the completed transcript against the case's medicalTruth, diagnosis, and expectedNextStep.",
    "",
    "CRITICAL GRADING RULES:",
    "1. Check which facts in medicalTruth.facts were genuinely elicited during the interview (return their exact IDs in revealedFactIds, and list any missed critical fact labels in missedCriticalFacts).",
    "2. Evaluate nextStepAssessment carefully:",
    "   - In clinical communication, students must propose an actionable next step (diagnostic workup, therapy, or urgent referral matching expectedNextStep) rather than just stating a raw medical diagnosis (e.g., 'You have NSTEMI/AFib/Diabetes') without a management/referral plan.",
    "   - Set usedRawDiagnosisInsteadOfPlan=true if the student merely named the raw diagnosis without proposing concrete next steps, or suggested inappropriate/unsafe management.",
    "   - Set suggestedByStudent=true only if the student communicated a concrete next step (tests, therapy, or referral).",
    "3. Score all 5 skillBreakdown dimensions from 0 to 100:",
    "   - rapport_empathy ('Rapport & Empathy')",
    "   - history_completeness ('History Completeness')",
    "   - question_structure ('Question Structure & Redirection')",
    "   - red_flag_recognition ('Red Flag Recognition')",
    "   - next_step_management ('Next-Step Management & Referral')",
    "4. Compute overallScore (0-100). Set status='passed' if overallScore >= 70 and no unsafe/absent next step; otherwise status='repeat'.",
  ].join("\n");

  const userPrompt = JSON.stringify({
    caseId: caseRow.id,
    department: caseRow.department,
    difficulty: caseRow.difficulty,
    diagnosis: caseRow.diagnosis,
    expectedNextStep: caseRow.expectedNextStep,
    durationSec,
    recommendedDurationSec: caseRow.recommendedDurationSec,
    preTrackedRevealedFactIds: revealedFactIds,
    medicalTruth: caseRow.medicalTruth,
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
          temperature: 0.2,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "session_evaluation",
              strict: true,
              schema: EVALUATION_JSON_SCHEMA,
            },
          },
        }),
      }
    );

    const aiData = await aiResponse.json();
    if (!aiResponse.ok) {
      return NextResponse.json(
        { error: "OpenAI evaluation failed.", details: aiData },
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

    const graded = JSON.parse(content) as Omit<
      SessionFeedback,
      "revealedFacts"
    > & {
      revealedFactIds: string[];
    };

    const clampScore = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
    const overallScore = clampScore(graded.overallScore);
    const status = overallScore >= 70 && graded.status === "passed" ? "passed" : "repeat";

    const factMap = new Map(caseRow.medicalTruth.facts.map((f) => [f.id, f]));
    const mergedRevealedIds = Array.from(
      new Set([...revealedFactIds, ...graded.revealedFactIds])
    ).filter((id) => factMap.has(id));

    const revealedFactRecords: RevealedFactRecord[] = mergedRevealedIds.map(
      (id) => {
        const f = factMap.get(id)!;
        return {
          factId: f.id,
          label: f.label,
          category: f.category,
        };
      }
    );

    const feedback: SessionFeedback = {
      overallScore,
      status,
      summary: graded.summary,
      nextStepAssessment: {
        ...graded.nextStepAssessment,
        expectedNextStep: caseRow.expectedNextStep,
      },
      skillBreakdown: graded.skillBreakdown.map((s) => ({
        ...s,
        score: clampScore(s.score),
      })),
      revealedFacts: revealedFactRecords.map((r) => r.label),
      missedCriticalFacts: graded.missedCriticalFacts,
      strengths: graded.strengths,
      improvements: graded.improvements,
    };

    let savedSessionId = sessionId;

    if (sessionId) {
      const updated = await db
        .update(sessions)
        .set({
          guestName,
          status,
          score: overallScore,
          durationSec,
          transcript,
          revealedFacts: revealedFactRecords,
          feedback,
        })
        .where(eq(sessions.id, sessionId))
        .returning({ id: sessions.id });

      if (updated.length === 0) {
        const [inserted] = await db
          .insert(sessions)
          .values({
            id: sessionId,
            caseId: caseRow.id,
            guestName,
            status,
            score: overallScore,
            durationSec,
            transcript,
            revealedFacts: revealedFactRecords,
            feedback,
          })
          .returning({ id: sessions.id });
        savedSessionId = inserted.id;
      }
    } else {
      const [inserted] = await db
        .insert(sessions)
        .values({
          caseId: caseRow.id,
          guestName,
          status,
          score: overallScore,
          durationSec,
          transcript,
          revealedFacts: revealedFactRecords,
          feedback,
        })
        .returning({ id: sessions.id });
      savedSessionId = inserted.id;
    }

    return NextResponse.json({
      sessionId: savedSessionId,
      status,
      score: overallScore,
      durationSec,
      feedback,
    });
  } catch (err) {
    console.error("Error in sessions/evaluate:", err);
    return NextResponse.json(
      { error: "Failed to evaluate and save session." },
      { status: 500 }
    );
  }
}
