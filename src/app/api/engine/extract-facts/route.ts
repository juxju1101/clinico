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
  inquiryExplicitlyNamesFactTopic,
  isAbsentDiscoveryFact,
  isQuoteFromPreInquiryOnly,
  isQuoteVerifiedInExchange,
  patientHasClinicalAnchorForFact,
  verifyFactDiscoveryInExchange,
  type ConsultationExchange,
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

const EXTRACT_TIMEOUT_MS = 8_000;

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
      label: z.string().optional().default(""),
      category: z.string().optional().default(""),
      isCritical: z.boolean().optional().default(false),
      exchangeIndex: z.number().int().nonnegative().optional(),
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
        required: [
          "factId",
          "label",
          "category",
          "isCritical",
          "exchangeIndex",
          "evidenceQuote",
          "confidence",
        ],
        properties: {
          factId: { type: "string" },
          label: { type: "string" },
          category: { type: "string" },
          isCritical: { type: "boolean" },
          exchangeIndex: { type: "integer" },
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
        required: [
          "factId",
          "label",
          "category",
          "isCritical",
          "exchangeIndex",
          "evidenceQuote",
          "confidence",
        ],
        properties: {
          factId: { type: "string" },
          label: { type: "string" },
          category: { type: "string" },
          isCritical: { type: "boolean" },
          exchangeIndex: { type: "integer" },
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

  const formattedExchanges = exchanges
    .map(
      (ex) =>
        `[${ex.exchangeIndex}] Clinician: ${ex.inquiryText}\n    Patient: ${ex.patientText}`
    )
    .join("\n");

  const systemPrompt = [
    "You are a strict clinical simulation fact-tracker.",
    "Analyze the numbered clinician-patient exchanges between a medical student and a simulated patient (or their caregiver).",
    "1) Identify ONLY facts from UNREVEALED_FACTS that were clearly and unambiguously disclosed in that exchange's Patient reply in direct response to that exchange's Clinician question.",
    "   - Return { factId, label, category, isCritical, exchangeIndex, evidenceQuote, confidence } for each match.",
    "   - exchangeIndex MUST be the exact integer [N] of the exchange where the fact was disclosed.",
    "   - Provide an exact verbatim evidenceQuote copied directly from that exchange's Patient words.",
    "   - confidence must be a number 0.0-1.0 (only emit matches you are >= 0.7 confident about).",
    "   - NEVER mark a fact as revealed from generic filler responses like 'I'm fine' / 'nothing like that' when the clinician did not ask about that specific topic.",
    "   - For facts with finding = 'absent' (pertinent negatives), ONLY mark them revealed if the clinician asked about that specific topic AND the patient explicitly negated or denied it.",
    "   - For family_history facts, ONLY mark them revealed if the clinician asked about family history or an indirect contact/household history (e.g. 'anyone else', 'know someone with ...'), OR asked a relevant symptom/condition question and the patient explicitly named a family member with that condition.",
    "   - Do NOT mark a fact as revealed if the patient only hinted vaguely or has not clearly stated it.",
    "2) Determine if the student is stuck (isStuck = true) — e.g. repeating similar questions or missing critical history areas after >= 4 student turns.",
    "3) If isStuck is true, provide a concise coaching hint pointing toward an unrevealed critical area WITHOUT giving away the diagnosis or exact answer. Otherwise set hint to null.",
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
      finding: f.finding ?? "present",
      awareness: f.awareness ?? "knows",
      topics: f.topics ?? [],
      label: f.label,
      layDescription: f.layDescription,
      isCritical: f.isCritical,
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
  const genericDenialTopicsByExchange = new Map<number, Set<string>>();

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
    if ((item.confidence ?? 0.8) < 0.7) continue;
    if (item.evidenceQuote.trim().length === 0) continue;
    if (isQuoteFromPreInquiryOnly(item.evidenceQuote, transcript)) continue;

    let matchedExchange: ConsultationExchange | undefined;
    if (typeof item.exchangeIndex === "number") {
      const targetEx = exchanges[item.exchangeIndex];
      if (
        targetEx &&
        isQuoteVerifiedInExchange(item.evidenceQuote, targetEx.patientText) &&
        verifyFactDiscoveryInExchange(truthFact, targetEx, item.evidenceQuote)
      ) {
        matchedExchange = targetEx;
      }
    } else {
      matchedExchange = exchanges.find(
        (ex) =>
          isQuoteVerifiedInExchange(item.evidenceQuote, ex.patientText) &&
          verifyFactDiscoveryInExchange(truthFact, ex, item.evidenceQuote)
      );
    }

    if (!matchedExchange) continue;

    // Anti-cascade one-quote guard: a generic denial without patient clinical anchor tokens
    // cannot unlock more than 1 absent fact unless inquiryText explicitly names each distinct fact's topic.
    if (
      isAbsentDiscoveryFact(truthFact) &&
      !patientHasClinicalAnchorForFact(truthFact, matchedExchange.patientText)
    ) {
      if (!inquiryExplicitlyNamesFactTopic(truthFact, matchedExchange.inquiryText)) {
        continue;
      }
      const inquiryLower = matchedExchange.inquiryText.toLowerCase();
      const factTokens = Array.from(
        new Set([
          ...(truthFact.topics ?? []),
          ...truthFact.label.toLowerCase().split(/\W+/),
        ])
      ).filter(
        (t) =>
          t.length >= 3 &&
          !["no", "not", "none", "denies", "never", "without", "history", "prior", "previous"].includes(t) &&
          new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i").test(inquiryLower)
      );

      const claimedTokens = genericDenialTopicsByExchange.get(
        matchedExchange.exchangeIndex
      );
      if (claimedTokens) {
        const hasDistinctNamedTopic = factTokens.some(
          (tok) => !claimedTokens.has(tok)
        );
        if (!hasDistinctNamedTopic) {
          continue;
        }
        for (const tok of factTokens) claimedTokens.add(tok);
      } else {
        genericDenialTopicsByExchange.set(
          matchedExchange.exchangeIndex,
          new Set(factTokens)
        );
      }
    }

    seenNewIds.add(truthFact.id);
    filteredNew.push({
      factId: truthFact.id,
      label: truthFact.label,
      category: truthFact.category,
      isCritical: truthFact.isCritical,
      evidenceQuote: item.evidenceQuote,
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
