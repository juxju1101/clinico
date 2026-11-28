import { GoogleGenAI } from "@google/genai";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { cases } from "@/db/schema";
import {
  buildAllDiscoveredWrapUpHint,
  buildDeterministicDirectedHint,
  deriveFactTopicLabel,
  hasWrongPatientPronouns,
  isHintAlignedWithTargets,
  resolvePatientPronouns,
  selectNextHintTarget,
  selectRankedUnrevealedFindings,
  type CoachHintFact,
  type PatientPronounSet,
} from "@/lib/coach-hint";
import {
  buildLoadedCase,
  getCaseFactsByKey,
  loadProductionCaseV1,
} from "@/lib/patient-engine-server";
import { parseSharedToken, toSharedCaseKey } from "@/lib/shared-patients";
import { getSharedPatientByToken } from "@/lib/shared-patients-server";
import { createDeepSeekChat, readDeepSeekConfig } from "@/modules/llm/deepseek";
import { DEFAULT_CLINICAL_CATEGORIES } from "@/modules/session/adapters";

export const maxDuration = 30;

const COACH_HINT_TIMEOUT_MS = 3500;
const COACH_HINT_MAX_TOKENS = 250;
const GEMINI_FALLBACK_MODEL = "gemini-2.5-flash";

const CoachHintFactSchema = z.object({
  id: z.string().min(1),
  category: z.string().min(1),
  label: z.string().min(1),
  detail: z.string().optional(),
  layDescription: z.string().optional(),
  isCritical: z.boolean().optional().default(false),
  onFile: z.boolean().optional(),
  finding: z.enum(["present", "absent"]).optional(),
  topics: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  points: z.number().optional(),
});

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
  caseKey: z.string().min(1).optional(),
  caseId: z.string().min(1).optional(),
  revealedFactIds: z.array(z.string().min(1)).optional().default([]),
  patientSex: z.string().optional(),
  patientName: z.string().optional(),
  intervieweeRelationship: z.string().optional(),
  previousHintTopics: z.array(z.string().trim().min(1).max(120)).max(32).optional(),
  facts: z.array(CoachHintFactSchema).optional(),
});

const COACH_SYSTEM_INSTRUCTION = [
  "You are a concise Socratic clinical preceptor observing a medical interview.",
  "Return ONE short Socratic coaching hint (1 sentence, <=22 words) guiding the student toward the specified unrevealed history target area.",
  "Rules:",
  "- NEVER reveal or hint at a diagnosis, specific test/drug name, or hidden patient answer (preserve Fog of War).",
  "- NEVER speak as the patient.",
  "- NEVER suggest a clinical topic outside the provided unrevealed areas.",
  "- Strictly match the patient's specified pronouns (and address the parent/caregiver when interviewing a caregiver).",
  "- Frame as a single open Socratic question.",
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
  const stripped = rawHint
    .replace(/^["']|["']$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const firstSentenceMatch = stripped.match(/^.+?[.!?](?=\s|$)/);
  return firstSentenceMatch ? firstSentenceMatch[0].trim() : stripped;
}

/**
 * Gender- and caregiver-aware deterministic fallback for legacy callers without structured facts.
 */
function buildDeterministicLegacyHint(
  topics: string[],
  pronouns: PatientPronounSet,
  previousHintTopics: string[] = []
): {
  hint: string;
  targetTopic: string;
} {
  const prevSet = new Set(previousHintTopics.map((t) => t.trim().toLowerCase()));
  const unvisited = topics.filter((t) => !prevSet.has(t.trim().toLowerCase()));
  const pool = unvisited.length > 0 ? unvisited : topics;
  const prioritized =
    pool.find((t) => /red[\s_-]?flag/i.test(t)) ??
    pool[0] ??
    "Clinical History";
  const key = prioritized.toLowerCase().replace(/[_-]+/g, " ").trim();
  const { subject, object, possessive, haveVerb, isCaregiverInterview, intervieweeLabel } =
    pronouns;
  const askPrefix = isCaregiverInterview
    ? `Have you asked ${intervieweeLabel}`
    : `Have you asked ${object}`;

  const templates: Record<string, string> = {
    "red flag": `${askPrefix} about any red-flag symptoms or warning signs that could change clinical urgency?`,
    "chief complaint": isCaregiverInterview
      ? `What open-ended question could help ${intervieweeLabel} describe ${possessive} main concern in detail?`
      : `What open-ended question could help ${object} describe ${possessive} main concern in ${possessive} own words?`,
    hpi: `${askPrefix} about onset, timing, severity, or modifying factors for ${possessive} symptoms?`,
    pmh: `${askPrefix} about any relevant past medical or surgical history?`,
    "past medical history": `${askPrefix} about any relevant past medical or surgical history?`,
    medications: `${askPrefix} what current medications, over-the-counter remedies, or recent changes ${subject} ${haveVerb} had?`,
    allergies: `${askPrefix} whether ${subject} ${haveVerb} any medication or environmental allergies?`,
    "family history": `${askPrefix} about any relevant medical conditions in ${possessive} family?`,
    "social history": `${askPrefix} about lifestyle, occupation, or social factors that could be relevant here?`,
    "review of systems": `${askPrefix} about any associated symptoms across other systems?`,
  };

  const hint =
    templates[key] ??
    `What haven't you asked ${isCaregiverInterview ? intervieweeLabel : object} yet to explore ${possessive} ${key}?`;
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
      temperature: 0.3,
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
        temperature: 0.3,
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

  const startMs = Date.now();

  let resolvedFacts: CoachHintFact[] | null = null;
  let patientSex = parsedBody.patientSex;
  let patientName = parsedBody.patientName;
  let intervieweeRelationship = parsedBody.intervieweeRelationship;
  const forbiddenTerms: string[] = [];

  const sharedToken = parseSharedToken(parsedBody.caseKey);
  if (sharedToken) {
    try {
      const shared = await getSharedPatientByToken(sharedToken);
      if (shared) {
        const doc = shared.patientCaseV1 ?? undefined;
        const engineFacts = doc
          ? buildLoadedCase(
              toSharedCaseKey(shared.token),
              doc,
              shared.personalityId
            ).facts
          : shared.loadedCase.facts;
        const v1FactMap = new Map(
          (doc?.medical.facts ?? []).map((f) => [f.id, f])
        );
        resolvedFacts = engineFacts.map((f) => {
          const v1 = v1FactMap.get(f.id);
          return {
            id: f.id,
            category: f.category,
            label: f.label,
            layDescription: f.detail,
            isCritical: Boolean(f.isCritical),
            onFile: Boolean(f.onFile),
            finding: v1?.groundTruth.finding ?? f.finding,
            topics: v1 ? [...v1.topics] : f.tags,
            points: f.points,
          };
        });
        patientSex =
          patientSex ??
          doc?.profile.sex ??
          shared.patientSex ??
          shared.loadedCase.payload.patientMeta?.sex ??
          undefined;
        patientName = patientName ?? doc?.profile.name ?? shared.patientName;
        intervieweeRelationship =
          intervieweeRelationship ??
          doc?.interviewee?.relationship ??
          shared.loadedCase.intervieweeRelationship;
        if (doc) {
          forbiddenTerms.push(
            doc.medical.clinicalAssessment.expectedDiagnosis,
            ...doc.medical.clinicalAssessment.differentialDiagnoses
          );
        }
      }
    } catch {
      // DB optional in offline/test mode; fall through cleanly
    }
  } else if (parsedBody.caseKey) {
    const doc = loadProductionCaseV1(parsedBody.caseKey);
    const engineFacts = getCaseFactsByKey(parsedBody.caseKey);
    if (doc && engineFacts) {
      const v1FactMap = new Map(doc.medical.facts.map((f) => [f.id, f]));
      resolvedFacts = engineFacts.map((f) => {
        const v1 = v1FactMap.get(f.id);
        return {
          id: f.id,
          category: f.category,
          label: f.label,
          layDescription: f.detail,
          isCritical: Boolean(f.isCritical),
          onFile: Boolean(f.onFile),
          finding: v1?.groundTruth.finding ?? f.finding,
          topics: v1 ? [...v1.topics] : f.tags,
          points: f.points,
        };
      });
      patientSex = patientSex ?? doc.profile.sex;
      patientName = patientName ?? doc.profile.name;
      intervieweeRelationship =
        intervieweeRelationship ?? doc.interviewee?.relationship;
      forbiddenTerms.push(
        doc.medical.clinicalAssessment.expectedDiagnosis,
        ...doc.medical.clinicalAssessment.differentialDiagnoses
      );
    }
  } else if (parsedBody.caseId && (!parsedBody.facts || parsedBody.facts.length === 0)) {
    try {
      const db = getDb();
      const [found] = await db
        .select()
        .from(cases)
        .where(eq(cases.id, parsedBody.caseId))
        .limit(1);

      if (found) {
        resolvedFacts = found.medicalTruth.facts.map((f) => {
          const extra = f as {
            onFile?: boolean;
            finding?: "present" | "absent";
            topics?: string[];
          };
          return {
            id: f.id,
            category: f.category,
            label: f.label,
            layDescription: f.layDescription,
            isCritical: f.isCritical,
            onFile: Boolean(extra.onFile),
            finding: extra.finding,
            topics: extra.topics,
          };
        });
        patientSex = patientSex ?? found.persona.sex;
        patientName = patientName ?? found.persona.name;
        if (found.diagnosis) {
          forbiddenTerms.push(found.diagnosis);
        }
      }
    } catch {
      // DB optional in offline/test mode; fall through cleanly
    }
  }

  if (resolvedFacts === null && parsedBody.facts && parsedBody.facts.length > 0) {
    resolvedFacts = parsedBody.facts.map((f) => ({
      id: f.id,
      category: f.category,
      label: f.label,
      layDescription: f.layDescription ?? f.detail,
      isCritical: Boolean(f.isCritical),
      onFile: Boolean(f.onFile),
      finding: f.finding,
      topics: f.topics ?? f.tags,
      points: f.points,
    }));
  }

  const pronouns = resolvePatientPronouns(patientSex, intervieweeRelationship);
  const previousHintTopics = parsedBody.previousHintTopics ?? [];

  // Case-grounded flow: never fall back to GENERIC_OPEN_TOPICS when facts are resolved
  if (resolvedFacts !== null) {
    const rankedUnrevealed = selectRankedUnrevealedFindings(
      resolvedFacts,
      parsedBody.revealedFactIds
    );

    if (rankedUnrevealed.length === 0) {
      const wrapUp = buildAllDiscoveredWrapUpHint(pronouns, patientName);
      return NextResponse.json(
        {
          hint: wrapUp.hint,
          targetTopic: wrapUp.targetTopic,
          allDiscovered: true,
          latencyMs: Date.now() - startMs,
          model: "wrap-up",
        },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }

    const nextTarget =
      selectNextHintTarget(rankedUnrevealed, previousHintTopics) ??
      rankedUnrevealed[0];
    const primaryTopic = deriveFactTopicLabel(nextTarget);
    const orderedTopics = Array.from(
      new Set([primaryTopic, ...rankedUnrevealed.map(deriveFactTopicLabel)])
    );
    const deterministic = buildDeterministicDirectedHint(
      rankedUnrevealed,
      pronouns,
      previousHintTopics
    );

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

    const pronounDirective = pronouns.isCaregiverInterview
      ? `Patient pronouns: ${pronouns.subject}/${pronouns.object}/${pronouns.possessive}. Interviewee is ${pronouns.intervieweeLabel}; phrase the hint as asking ${pronouns.intervieweeLabel} about the patient using ${pronouns.subject}/${pronouns.object}/${pronouns.possessive}.`
      : `Patient pronouns: ${pronouns.subject}/${pronouns.object}/${pronouns.possessive} (use ONLY ${pronouns.subject}/${pronouns.object}/${pronouns.possessive}, never wrong gender pronouns).`;

    const prompt = [
      patientName ? `Patient: ${patientName}` : null,
      pronounDirective,
      `Primary unrevealed target area to steer toward: ${primaryTopic}`,
      `Allowed unrevealed areas in this case (DO NOT suggest topics outside this list): ${orderedTopics.slice(0, 8).join(", ")}`,
      previousHintTopics.length > 0
        ? `Previously hinted topics (avoid repeating if other areas remain): ${previousHintTopics.slice(-4).join(", ")}`
        : null,
      parsedBody.difficultyLevel
        ? `Difficulty: ${parsedBody.difficultyLevel}/10`
        : null,
      formattedTranscript,
      `Return JSON {"hint":"<1 Socratic sentence using ${pronouns.subject}/${pronouns.object}/${pronouns.possessive}>","targetTopic":"${primaryTopic}"}.`,
    ]
      .filter(Boolean)
      .join("\n");

    try {
      const { rawText, model } = await Promise.race([
        generateHintWithLlm(prompt),
        new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error("Coach hint LLM timeout")),
            COACH_HINT_TIMEOUT_MS
          )
        ),
      ]);

      const parsed = extractJsonObject(rawText);
      const cleanedPlainText = rawText
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/```$/i, "")
        .trim();
      const candidateRaw =
        parsed?.hint?.trim() ||
        (cleanedPlainText.length > 0 && !cleanedPlainText.startsWith("{")
          ? cleanedPlainText
          : "");
      const candidateHint = candidateRaw
        ? normalizeSingleSentenceHint(candidateRaw)
        : "";

      const aligned =
        candidateHint.length > 0 &&
        isHintAlignedWithTargets(candidateHint, rankedUnrevealed, {
          pronouns,
          forbiddenTerms,
        });

      const hint = aligned ? candidateHint : deterministic.hint;
      const candidateTopic = parsed?.targetTopic?.trim() ?? "";
      const topicIsAllowed = orderedTopics.some(
        (t) => t.toLowerCase() === candidateTopic.toLowerCase()
      );
      const targetTopic =
        aligned && topicIsAllowed ? candidateTopic : deterministic.targetTopic;

      return NextResponse.json(
        {
          hint,
          targetTopic,
          latencyMs: Date.now() - startMs,
          model: aligned ? model : "deterministic-guardrail",
          ...(aligned ? {} : { fallback: true }),
        },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    } catch (err) {
      console.warn(
        "[/api/voice/coach-hint] using deterministic directed fallback:",
        err instanceof Error ? err.message : err
      );
      return NextResponse.json(
        {
          hint: deterministic.hint,
          targetTopic: deterministic.targetTopic,
          latencyMs: Date.now() - startMs,
          model: "deterministic-fallback",
          fallback: true,
        },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }
  }

  // Legacy / standalone harness flow (no structured facts provided)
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

  const pronounDirective = pronouns.isCaregiverInterview
    ? `Patient pronouns: ${pronouns.subject}/${pronouns.object}/${pronouns.possessive}. Interviewee is ${pronouns.intervieweeLabel}.`
    : `Patient pronouns: ${pronouns.subject}/${pronouns.object}/${pronouns.possessive}.`;

  const prompt = [
    pronounDirective,
    `Open areas (priority order): ${topics.slice(0, 8).join(", ")}`,
    parsedBody.difficultyLevel
      ? `Difficulty: ${parsedBody.difficultyLevel}/10`
      : null,
    formattedTranscript,
    'Return JSON {"hint":"<1 Socratic sentence>","targetTopic":"<area>"}.',
  ]
    .filter(Boolean)
    .join("\n");

  const fallback = buildDeterministicLegacyHint(
    topics,
    pronouns,
    previousHintTopics
  );

  try {
    const { rawText, model } = await Promise.race([
      generateHintWithLlm(prompt),
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error("Coach hint LLM timeout")),
          COACH_HINT_TIMEOUT_MS
        )
      ),
    ]);

    const parsed = extractJsonObject(rawText);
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
    const normalized = normalizeSingleSentenceHint(candidateHint);
    const pronounOk = !hasWrongPatientPronouns(normalized, pronouns);
    const hint = pronounOk ? normalized : fallback.hint;
    const targetTopic =
      (pronounOk ? parsed?.targetTopic?.trim() : "") || fallback.targetTopic;

    return NextResponse.json(
      {
        hint,
        targetTopic,
        latencyMs: Date.now() - startMs,
        model: pronounOk ? model : "deterministic-guardrail",
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.warn(
      "[/api/voice/coach-hint] using deterministic fallback:",
      err instanceof Error ? err.message : err
    );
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
