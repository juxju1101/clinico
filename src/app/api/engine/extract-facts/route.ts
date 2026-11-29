import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { cases } from "@/db/schema";
import {
  hasWrongPatientPronouns,
  resolvePatientPronouns,
} from "@/lib/coach-hint";
import {
  buildConsultationExchanges,
  extractDiscoveredFactsFromTranscript,
  hasSubstantiveClinicianInquiry,
  isQuoteVerifiedInPostInquiryTurn,
  type DiscoveryFactCandidate,
} from "@/lib/fact-discovery";
import {
  buildLoadedCase,
  getCaseFactsByKey,
  loadProductionCaseV1,
} from "@/lib/patient-engine-server";
import { parseSharedToken, toSharedCaseKey } from "@/lib/shared-patients";
import { getSharedPatientByToken } from "@/lib/shared-patients-server";
import { createDeepSeekClient, readDeepSeekConfig } from "@/modules/llm/deepseek";
import { createGeminiClient, readGeminiConfig } from "@/modules/llm/gemini";

export const maxDuration = 30;

const EXTRACT_TIMEOUT_MS = 5_000;

const TranscriptTurnSchema = z.object({
  speaker: z.enum(["student", "patient", "system"]),
  text: z.string(),
  timestamp: z.number().optional(),
});

const FallbackFactSchema = z.object({
  id: z.string().min(1),
  category: z.string().min(1),
  label: z.string().min(1),
  detail: z.string().optional(),
  layDescription: z.string().optional(),
  isCritical: z.boolean().optional().default(false),
  onFile: z.boolean().optional(),
  finding: z.enum(["present", "absent"]).optional(),
  awareness: z.enum(["knows", "unknown_to_patient"]).optional(),
  topics: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
});

const ExtractFactsRequestSchema = z.object({
  caseId: z.string().min(1).optional(),
  caseKey: z.string().min(1).optional(),
  transcript: z.array(TranscriptTurnSchema),
  revealedFactIds: z.array(z.string().min(1)).optional().default([]),
  elapsedSec: z.number().nonnegative().optional(),
  facts: z.array(FallbackFactSchema).optional(),
});

const LlmExtractionOutputSchema = z.object({
  newlyRevealedFacts: z.array(
    z.object({
      factId: z.string().min(1),
      evidenceQuote: z.string(),
      confidence: z.number().min(0).max(1).optional().default(0.8),
    })
  ),
  isStuck: z.boolean().optional().default(false),
  hint: z
    .object({
      category: z.string(),
      message: z.string(),
      severity: z.enum(["nudge", "suggestion", "warning"]),
    })
    .nullable()
    .optional(),
});

interface TruthFact extends DiscoveryFactCandidate {
  finding?: "present" | "absent";
  topics?: string[];
  tags?: string[];
  awareness?: "knows" | "unknown_to_patient";
}

const FACT_EXTRACTION_LLM_SCHEMA: Record<string, unknown> = {
  type: "object",
  required: ["newlyRevealedFacts", "isStuck"],
  properties: {
    newlyRevealedFacts: {
      type: "array",
      items: {
        type: "object",
        required: ["factId", "evidenceQuote", "confidence"],
        properties: {
          factId: { type: "string" },
          evidenceQuote: { type: "string" },
          confidence: { type: "number" },
        },
      },
    },
    isStuck: { type: "boolean" },
    hint: {
      type: "object",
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
  },
};

const FACT_EXTRACTION_OPENAI_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["newlyRevealedFacts", "isStuck", "hint"],
  properties: {
    newlyRevealedFacts: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["factId", "evidenceQuote", "confidence"],
        properties: {
          factId: { type: "string" },
          evidenceQuote: { type: "string" },
          confidence: { type: "number" },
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

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced ? fenced[1].trim() : trimmed;
}

function mapFallbackFacts(
  facts: z.infer<typeof FallbackFactSchema>[]
): TruthFact[] {
  return facts
    .filter((f) => !f.onFile)
    .map((f) => ({
      id: f.id,
      category: f.category,
      label: f.label,
      layDescription: f.layDescription ?? f.detail ?? f.label,
      isCritical: Boolean(f.isCritical),
      ...(f.finding ? { finding: f.finding } : {}),
      ...(f.awareness ? { awareness: f.awareness } : {}),
      ...(f.tags?.length ? { tags: f.tags } : {}),
      ...(f.topics?.length
        ? { topics: f.topics }
        : f.tags?.length
          ? { topics: f.tags }
          : {}),
    }));
}

async function runExtractionCascade(
  systemPrompt: string,
  userPrompt: string
): Promise<z.infer<typeof LlmExtractionOutputSchema> | null> {
  const preferred = process.env.LLM_PROVIDER?.trim().toLowerCase();
  const order: Array<"deepseek" | "gemini" | "openai"> =
    preferred === "gemini"
      ? ["gemini", "deepseek", "openai"]
      : ["deepseek", "gemini", "openai"];

  for (const provider of order) {
    try {
      if (provider === "deepseek") {
        const key = process.env.DEEPSEEK_API_KEY?.trim();
        if (!key) continue;
        const config = readDeepSeekConfig({
          ...process.env,
          DEEPSEEK_THINKING: "none",
          DEEPSEEK_TIMEOUT_MS: String(EXTRACT_TIMEOUT_MS),
        });
        const client = createDeepSeekClient(config, {
          temperature: 0.1,
          maxOutputTokens: 1_500,
        });
        const res = await client.complete({
          schemaName: "fact_extraction_result",
          system: systemPrompt,
          user: userPrompt,
          jsonSchema: FACT_EXTRACTION_LLM_SCHEMA,
        });
        const parsed = LlmExtractionOutputSchema.safeParse(
          JSON.parse(stripJsonFences(res.content))
        );
        if (parsed.success) return parsed.data;
      } else if (provider === "gemini") {
        const key = process.env.GEMINI_API_KEY?.trim();
        if (!key) continue;
        const config = readGeminiConfig({
          ...process.env,
          GEMINI_THINKING_LEVEL: "minimal",
          GEMINI_TIMEOUT_MS: String(EXTRACT_TIMEOUT_MS),
        });
        const client = createGeminiClient(config, {
          temperature: 0.1,
          maxOutputTokens: 1_500,
        });
        const res = await client.complete({
          schemaName: "fact_extraction_result",
          system: systemPrompt,
          user: userPrompt,
          jsonSchema: FACT_EXTRACTION_LLM_SCHEMA,
        });
        const parsed = LlmExtractionOutputSchema.safeParse(
          JSON.parse(stripJsonFences(res.content))
        );
        if (parsed.success) return parsed.data;
      } else if (provider === "openai") {
        const apiKey = process.env.OPENAI_API_KEY?.trim();
        if (!apiKey) continue;
        const aiResponse = await fetch(
          "https://api.openai.com/v1/chat/completions",
          {
            method: "POST",
            signal: AbortSignal.timeout(EXTRACT_TIMEOUT_MS),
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
                  schema: FACT_EXTRACTION_OPENAI_SCHEMA,
                },
              },
            }),
          }
        );
        if (!aiResponse.ok) continue;
        const aiData = (await aiResponse.json()) as {
          choices?: Array<{ message?: { content?: unknown } }>;
        };
        const content = aiData?.choices?.[0]?.message?.content;
        if (typeof content !== "string") continue;
        const parsed = LlmExtractionOutputSchema.safeParse(
          JSON.parse(stripJsonFences(content))
        );
        if (parsed.success) return parsed.data;
      }
    } catch {
      // Fall through cleanly to the next configured provider
    }
  }

  return null;
}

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

  const { caseId, caseKey, transcript, revealedFactIds, elapsedSec, facts: fallbackFacts } =
    parsedBody;

  let truthFacts: TruthFact[] = [];
  let resolvedCaseId = caseId ?? caseKey ?? "unknown";
  let department = "GP";
  let recommendedDurationSec = 420;
  let patientSex: string | undefined;
  let intervieweeRelationship: string | undefined;

  const sharedToken = parseSharedToken(caseKey);
  if (sharedToken) {
    try {
      const shared = await getSharedPatientByToken(sharedToken);
      if (!shared) {
        return NextResponse.json(
          { error: `Shared patient '${caseKey}' not found.` },
          { status: 404 }
        );
      }
      const doc = shared.patientCaseV1 ?? undefined;
      const sharedFacts = doc
        ? buildLoadedCase(
            toSharedCaseKey(shared.token),
            doc,
            shared.personalityId
          ).facts
        : shared.loadedCase.facts;
      resolvedCaseId = doc?.metadata.id ?? shared.loadedCase.caseId;
      department = doc?.metadata.department ?? shared.loadedCase.department;
      patientSex =
        doc?.profile.sex ??
        shared.patientSex ??
        shared.loadedCase.payload.patientMeta?.sex ??
        undefined;
      intervieweeRelationship =
        doc?.interviewee?.relationship ??
        shared.loadedCase.intervieweeRelationship;
      const v1FactMap = new Map(
        (doc?.medical.facts ?? []).map((f) => [f.id, f])
      );
      truthFacts = sharedFacts
        .filter((f) => !f.onFile)
        .map((f) => {
          const v1 = v1FactMap.get(f.id);
          const category =
            f.category === "red_flag"
              ? "red_flag"
              : (v1?.category ?? f.category);
          return {
            id: f.id,
            category,
            label: f.label,
            layDescription: f.detail,
            isCritical: Boolean(f.isCritical),
            finding: v1?.groundTruth.finding ?? f.finding,
            awareness: v1?.awareness,
            topics: v1 ? [...v1.topics] : f.tags,
            tags: v1 ? [v1.category, ...v1.topics] : f.tags,
          };
        });
    } catch (err) {
      console.error("Database error in extract-facts (shared):", err);
      if (fallbackFacts && fallbackFacts.length > 0) {
        truthFacts = mapFallbackFacts(fallbackFacts);
      } else {
        return NextResponse.json(
          { error: "Failed to load shared patient from database." },
          { status: 500 }
        );
      }
    }
  } else if (caseKey) {
    const doc = loadProductionCaseV1(caseKey);
    const engineFacts = getCaseFactsByKey(caseKey);
    if (doc && engineFacts) {
      resolvedCaseId = doc.metadata.id;
      department = doc.metadata.department;
      patientSex = doc.profile.sex;
      intervieweeRelationship = doc.interviewee?.relationship;
      const v1FactMap = new Map(doc.medical.facts.map((f) => [f.id, f]));
      truthFacts = engineFacts
        .filter((f) => !f.onFile)
        .map((f) => {
          const v1 = v1FactMap.get(f.id);
          const category =
            f.category === "red_flag"
              ? "red_flag"
              : (v1?.category ?? f.category);
          return {
            id: f.id,
            category,
            label: f.label,
            layDescription: f.detail,
            isCritical: Boolean(f.isCritical),
            finding: v1?.groundTruth.finding ?? f.finding,
            awareness: v1?.awareness,
            topics: v1 ? [...v1.topics] : f.tags,
            tags: v1 ? [v1.category, ...v1.topics] : f.tags,
          };
        });
    } else if (fallbackFacts && fallbackFacts.length > 0) {
      truthFacts = mapFallbackFacts(fallbackFacts);
    } else {
      return NextResponse.json(
        { error: `Patient engine case '${caseKey}' not found.` },
        { status: 404 }
      );
    }
  } else if (caseId) {
    let loadedFromDb = false;
    try {
      const db = getDb();
      const [found] = await db
        .select()
        .from(cases)
        .where(eq(cases.id, caseId))
        .limit(1);

      if (found) {
        loadedFromDb = true;
        resolvedCaseId = found.id;
        department = found.department;
        recommendedDurationSec = found.recommendedDurationSec;
        patientSex = found.persona.sex;
        truthFacts = found.medicalTruth.facts
          .filter((f) => !(f as { onFile?: boolean }).onFile)
          .map((f) => {
            const extra = f as {
              finding?: "present" | "absent";
              topics?: string[];
              tags?: string[];
              awareness?: "knows" | "unknown_to_patient";
            };
            return {
              id: f.id,
              category: f.category,
              label: f.label,
              layDescription: f.layDescription,
              isCritical: f.isCritical,
              ...(extra.finding ? { finding: extra.finding } : {}),
              ...(extra.awareness ? { awareness: extra.awareness } : {}),
              ...(extra.topics ? { topics: extra.topics } : {}),
              ...(extra.tags ? { tags: extra.tags } : {}),
            };
          });
      }
    } catch (err) {
      console.error("Database error in extract-facts:", err);
      if (!fallbackFacts || fallbackFacts.length === 0) {
        return NextResponse.json(
          { error: "Failed to load case from database." },
          { status: 500 }
        );
      }
    }

    if (!loadedFromDb) {
      if (fallbackFacts && fallbackFacts.length > 0) {
        truthFacts = mapFallbackFacts(fallbackFacts);
      } else {
        return NextResponse.json(
          { error: `Case '${caseId}' not found.` },
          { status: 404 }
        );
      }
    }
  } else if (fallbackFacts && fallbackFacts.length > 0) {
    truthFacts = mapFallbackFacts(fallbackFacts);
  } else {
    return NextResponse.json(
      { error: "Either caseKey, caseId, or facts is required." },
      { status: 400 }
    );
  }

  if (transcript.length === 0 || !hasSubstantiveClinicianInquiry(transcript)) {
    return NextResponse.json({
      newlyRevealedFacts: [],
      allRevealedFactIds: revealedFactIds,
      isStuck: false,
      hint: null,
    });
  }

  const exchanges = buildConsultationExchanges(transcript);
  if (exchanges.length === 0) {
    return NextResponse.json({
      newlyRevealedFacts: [],
      allRevealedFactIds: revealedFactIds,
      isStuck: false,
      hint: null,
    });
  }

  const alreadyRevealedSet = new Set(revealedFactIds);
  const unrevealedFacts = truthFacts.filter((f) => !alreadyRevealedSet.has(f.id));

  if (unrevealedFacts.length === 0) {
    return NextResponse.json({
      newlyRevealedFacts: [],
      allRevealedFactIds: revealedFactIds,
      isStuck: false,
      hint: null,
    });
  }

  const recentExchanges = exchanges.slice(-16);
  const formattedExchanges = recentExchanges
    .map(
      (ex) =>
        `[${ex.exchangeIndex}] Clinician: ${ex.inquiryText}\n    Patient: ${ex.patientText}`
    )
    .join("\n");

  const systemPrompt = [
    "You are a clinical simulation fact-tracker.",
    "For each undiscovered fact, did the clinician ask about or elicit this topic AND did the patient confirm/reveal it in their response? Return { factId, evidenceQuote, confidence }.",
    "- Understand lay phrasing, paraphrases, and indirect descriptions semantically (e.g., 'blue puffer' -> inhaler/salbutamol, 'wake up coughing' -> nocturnal cough, 'mum has asthma' -> family history of asthma).",
    "- factId MUST be an exact id from unrevealedFacts.",
    "- evidenceQuote MUST be a non-empty verbatim quote copied from the patient's response in the exchanges.",
    "- confidence must be a number 0.0-1.0 (only emit matches with confidence >= 0.65).",
    "- Do NOT mark a fact as revealed if the clinician never asked about or elicited that topic, or if the patient gave only an unrelated or generic filler reply.",
    "Also set isStuck = true if the student appears stuck (e.g. repeating similar questions or missing critical areas after >= 4 turns) and provide a concise coaching hint without revealing the diagnosis; otherwise set isStuck = false and hint = null.",
  ].join("\n");

  const userPrompt = JSON.stringify({
    caseId: resolvedCaseId,
    department,
    elapsedSec: elapsedSec ?? null,
    recommendedDurationSec,
    unrevealedFacts: unrevealedFacts.map((f) => ({
      id: f.id,
      category: f.category,
      label: f.label,
    })),
    exchanges: formattedExchanges,
  });

  const extracted = await runExtractionCascade(systemPrompt, userPrompt);
  if (!extracted) {
    const heuristicNew = extractDiscoveredFactsFromTranscript(
      transcript,
      unrevealedFacts
    );
    return NextResponse.json({
      newlyRevealedFacts: heuristicNew,
      allRevealedFactIds: Array.from(
        new Set([...revealedFactIds, ...heuristicNew.map((f) => f.factId)])
      ),
      isStuck: false,
      hint: null,
    });
  }

  const validFactMap = new Map(truthFacts.map((f) => [f.id, f]));
  const seenNewIds = new Set<string>();

  const filteredNew: Array<{
    factId: string;
    label: string;
    category: string;
    isCritical: boolean;
    evidenceQuote: string;
  }> = [];

  for (const item of extracted.newlyRevealedFacts) {
    const truthFact = validFactMap.get(item.factId);
    if (!truthFact) continue;
    if (alreadyRevealedSet.has(item.factId)) continue;
    if (seenNewIds.has(item.factId)) continue;
    if ((item.confidence ?? 0.8) < 0.65) continue;
    const quote = item.evidenceQuote.trim();
    if (quote.length === 0) continue;
    if (!isQuoteVerifiedInPostInquiryTurn(quote, transcript)) continue;

    seenNewIds.add(truthFact.id);
    filteredNew.push({
      factId: truthFact.id,
      label: truthFact.label,
      category: truthFact.category,
      isCritical: truthFact.isCritical,
      evidenceQuote: quote,
    });
  }

  const allRevealedFactIds = Array.from(
    new Set([...revealedFactIds, ...filteredNew.map((f) => f.factId)])
  );

  // Guard unvalidated LLM hints so missing patientSex or wrong pronouns never leak
  let safeHint = extracted.isStuck ? (extracted.hint ?? null) : null;
  if (safeHint) {
    if (!patientSex) {
      safeHint = null;
    } else {
      const pronouns = resolvePatientPronouns(patientSex, intervieweeRelationship);
      if (hasWrongPatientPronouns(safeHint.message, pronouns)) {
        safeHint = null;
      }
    }
  }

  return NextResponse.json({
    newlyRevealedFacts: filteredNew,
    allRevealedFactIds,
    isStuck: extracted.isStuck,
    hint: safeHint,
  });
}
