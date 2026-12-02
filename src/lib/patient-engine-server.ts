import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadPatientCase } from "@/modules/patient-case/load";
import type { DeepReadonly, FactCategory, PatientCaseV1 } from "@/modules/patient-case/types";
import { caseDirectories } from "@/modules/patient-agent/case-library";
import { toSessionPayload, type SessionPayloadResult } from "@/modules/patient-agent/session-payload";
import { toRequestRecord, validateGenerationRequest } from "@/modules/patient-generation";
import type { PatientChart } from "@/lib/clinical-presets";
import { ensureLoadedCaseAvatar } from "@/lib/avatar-resolver";
import {
  generatePatientCaseWithCascade,
  type FastCascadeResult,
} from "@/lib/patient-engine-fallback";
import type { FactItem } from "@/types/patient";

export interface ProductionCasePersonality {
  id: string;
  label: string;
}

export interface ProductionCaseEntry {
  key: string;
  caseId: string;
  label: string;
  patientName: string;
  age: number;
  sex: string;
  department: "ER" | "GP" | "specialist";
  specialty?: string;
  difficulty: number;
  intervieweeRelationship: string;
  intervieweeName?: string;
  defaultPersonalityId: string;
  personalities: ProductionCasePersonality[];
  setting: string;
  referralReason: string;
}

export interface LoadedProductionCase {
  key: string;
  caseId: string;
  label: string;
  department: "ER" | "GP" | "specialist";
  specialty?: string;
  difficulty: number;
  personalityId: string;
  personalityLabel: string;
  intervieweeRelationship: string;
  intervieweeName?: string;
  payload: SessionPayloadResult["payload"];
  presentation: SessionPayloadResult["presentation"];
  chart: PatientChart;
  facts: FactItem[];
  openingLine: string;
}

const FACT_CATEGORY_MAP: Record<FactCategory, FactItem["category"]> = {
  chief_complaint: "chief_complaint",
  symptom: "hpi",
  onset: "hpi",
  severity: "hpi",
  timing: "hpi",
  aggravating_factor: "hpi",
  relieving_factor: "hpi",
  associated_symptom: "hpi",
  past_medical_history: "pmh",
  surgical_history: "pmh",
  medication: "medications",
  allergy: "allergies",
  family_history: "family_history",
  social_history: "social_history",
  lifestyle: "social_history",
  review_of_systems: "review_of_systems",
};

function prebuiltCasesDir(): string {
  return join(process.cwd(), "cases", "prebuilt");
}

function productionCaseDirs(): string[] {
  return [...caseDirectories(), prebuiltCasesDir()];
}

function readValidCase(filePath: string): DeepReadonly<PatientCaseV1> | undefined {
  try {
    const loaded = loadPatientCase(JSON.parse(readFileSync(filePath, "utf8")));
    return loaded.ok ? loaded.patientCase : undefined;
  } catch {
    return undefined;
  }
}

function formatLabel(doc: DeepReadonly<PatientCaseV1>): string {
  const via =
    doc.interviewee && doc.interviewee.relationship !== "self"
      ? `, via ${doc.interviewee.relationship}`
      : "";
  return `${doc.profile.name}, ${doc.profile.age} ${doc.profile.sex}${via} · ${doc.metadata.department} · Lv.${doc.difficulty}`;
}

export function listProductionCases(): ProductionCaseEntry[] {
  const entries: ProductionCaseEntry[] = [];
  const seenIds = new Set<string>();
  const dir = prebuiltCasesDir();

  if (!existsSync(dir)) return entries;
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    const doc = readValidCase(join(dir, file));
    if (!doc || seenIds.has(doc.metadata.id)) continue;
    seenIds.add(doc.metadata.id);
    entries.push({
      key: `prebuilt:${file}`,
      caseId: doc.metadata.id,
      label: formatLabel(doc),
      patientName: doc.profile.name,
      age: doc.profile.age,
      sex: doc.profile.sex,
      department: doc.metadata.department,
      specialty: doc.metadata.specialty,
      difficulty: doc.difficulty,
      intervieweeRelationship: doc.interviewee?.relationship ?? "self",
      intervieweeName: doc.interviewee?.name,
      defaultPersonalityId: doc.defaultPersonalityId,
      personalities: doc.personalities.map((p) => ({
        id: p.id,
        label: p.label,
      })),
      setting: doc.studentBrief.setting,
      referralReason: doc.studentBrief.referralReason,
    });
  }

  return entries;
}

function resolveCaseByKey(key: string): { key: string; doc: DeepReadonly<PatientCaseV1> } | undefined {
  const colonIdx = key.indexOf(":");
  if (colonIdx <= 0) return undefined;
  const prefix = key.slice(0, colonIdx);
  const fileName = key.slice(colonIdx + 1);
  if (!fileName || fileName.includes("/") || fileName.includes("\\") || fileName.includes("..")) {
    return undefined;
  }

  if (prefix === "prebuilt") {
    const doc = readValidCase(join(prebuiltCasesDir(), fileName));
    return doc ? { key, doc } : undefined;
  }

  const dirIndex = Number(prefix);
  if (!Number.isInteger(dirIndex)) {
    return undefined;
  }
  const dirs = productionCaseDirs();
  const dir = dirs[dirIndex];
  if (!dir) return undefined;
  const doc = readValidCase(join(dir, fileName));
  return doc ? { key, doc } : undefined;
}

export function buildLoadedCase(
  key: string,
  doc: DeepReadonly<PatientCaseV1>,
  personalityId?: string
): LoadedProductionCase {
  const resolvedPersonalityId =
    personalityId && doc.personalities.some((p) => p.id === personalityId)
      ? personalityId
      : doc.defaultPersonalityId;
  const personality =
    doc.personalities.find((p) => p.id === resolvedPersonalityId) ?? doc.personalities[0];

  const sessionResult = toSessionPayload(doc, { personalityId: resolvedPersonalityId });

  const essentialSet = new Set(doc.medical.clinicalAssessment.essentialFactIds);
  const redFlagSet = new Set(
    doc.medical.clinicalAssessment.redFlags.map((rf) => rf.factId)
  );
  const onFileExtIds = Array.isArray(doc.extensions?.onFileFactIds)
    ? new Set(
        doc.extensions.onFileFactIds.filter(
          (id): id is string => typeof id === "string"
        )
      )
    : new Set<string>();

  const facts: FactItem[] = doc.medical.facts.map((fact) => {
    const rawFact = fact as unknown as {
      onFile?: boolean;
      preRevealed?: boolean;
    };
    const isOnFile =
      onFileExtIds.has(fact.id) ||
      rawFact.onFile === true ||
      rawFact.preRevealed === true;

    return {
      id: fact.id,
      category: redFlagSet.has(fact.id)
        ? "red_flag"
        : (FACT_CATEGORY_MAP[fact.category] ?? "hpi"),
      label: fact.groundTruth.description,
      detail:
        fact.layPhrasing.answer ??
        fact.layPhrasing.unknownAnswer ??
        fact.groundTruth.description,
      isCritical: redFlagSet.has(fact.id) || essentialSet.has(fact.id),
      points: redFlagSet.has(fact.id) ? 15 : essentialSet.has(fact.id) ? 10 : 5,
      disclosure: {
        condition:
          fact.disclosure.strategy === "volunteer"
            ? "always"
            : fact.disclosure.strategy === "when_asked"
              ? "when_asked"
              : "when_pressed",
        requiredKeywords: [...fact.topics],
      },
      ...(isOnFile ? { onFile: true } : {}),
      finding: fact.groundTruth.finding,
      tags: [fact.category, ...fact.topics],
    };
  });

  const onFileAllergies = facts
    .filter((f) => f.onFile && f.category === "allergies")
    .map((f) => f.label);
  const onFilePmh = facts
    .filter((f) => f.onFile && f.category === "pmh")
    .map((f) => f.label);
  const briefPriorHistory = Array.isArray(doc.studentBrief.priorHistory)
    ? doc.studentBrief.priorHistory
        .map((entry) => entry.trim())
        .filter((entry) => entry.length > 0 && !/^(?:no|none)\b/i.test(entry))
    : [];
  const priorHistory = Array.from(new Set([...briefPriorHistory, ...onFilePmh]));
  const onFileMeds = facts
    .filter((f) => f.onFile && f.category === "medications")
    .map((f) => f.label);

  const sexLabel =
    doc.profile.sex === "male"
      ? "Male"
      : doc.profile.sex === "female"
        ? "Female"
        : doc.profile.sex;

  const intervieweeRel = doc.interviewee?.relationship ?? "self";
  const intervieweeNote =
    intervieweeRel !== "self"
      ? `Interviewee: ${doc.interviewee?.name ? `${doc.interviewee.name} (${intervieweeRel})` : intervieweeRel}. `
      : "";

  const rawVitals = doc.studentBrief.vitals;
  const chart: PatientChart = {
    recordId: doc.metadata.id.toUpperCase().slice(0, 14),
    ageSex: `${doc.profile.age}y · ${sexLabel}`,
    setting: doc.studentBrief.setting,
    chiefComplaint: doc.studentBrief.referralReason,
    vitals: {
      bp: rawVitals?.bp ?? "Pending triage",
      hr: rawVitals?.hr != null ? `${rawVitals.hr} bpm` : "Pending triage",
      rr: rawVitals?.rr != null ? `${rawVitals.rr}/min` : "Pending triage",
      temp: rawVitals?.tempC != null ? `${rawVitals.tempC} °C` : "Pending triage",
      spo2: rawVitals?.spo2 != null ? `${rawVitals.spo2}%` : "Pending triage",
    },
    allergies:
      onFileAllergies.length > 0 ? onFileAllergies.join(", ") : "None on file",
    priorHistory,
    medicationsOnFile: onFileMeds,
    triageNote: intervieweeNote
      ? intervieweeNote.trim()
      : "No additional triage notes.",
  };

  const openingLine =
    personality?.openingLine ??
    (intervieweeRel !== "self"
      ? `Hello doctor, thank you for seeing ${doc.profile.name}. ${doc.studentBrief.referralReason}.`
      : `Hello doctor, thanks for seeing me. ${doc.studentBrief.referralReason}.`);

  return ensureLoadedCaseAvatar({
    key,
    caseId: doc.metadata.id,
    label: formatLabel(doc),
    department: doc.metadata.department,
    specialty: doc.metadata.specialty,
    difficulty: doc.difficulty,
    personalityId: resolvedPersonalityId,
    personalityLabel: personality?.label ?? resolvedPersonalityId,
    intervieweeRelationship: intervieweeRel,
    intervieweeName: doc.interviewee?.name,
    payload: sessionResult.payload,
    presentation: sessionResult.presentation,
    chart,
    facts,
    openingLine,
  });
}

export function loadProductionCase(
  key: string,
  personalityId?: string
): LoadedProductionCase | { error: string } {
  const found = resolveCaseByKey(key);
  if (!found) return { error: `Unknown case key '${key}'` };
  return buildLoadedCase(found.key, found.doc, personalityId);
}

export function loadProductionCaseV1(
  key: string
): DeepReadonly<PatientCaseV1> | undefined {
  return resolveCaseByKey(key)?.doc;
}

const TEACHER_FORWARDED_FIELDS = [
  "condition",
  "symptoms",
  "history",
  "learningObjectives",
  "intervieweeRelationship",
  "additionalInstructions",
] as const;

function parseOptionalInt(value: unknown): unknown {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed || trimmed.toLowerCase() === "any") return undefined;
    if (/^-?\d+$/.test(trimmed)) return Number(trimmed);
    return value;
  }
  return value;
}

/**
 * Normalizes optional client parameters (age, sex, personality, difficulty,
 * chiefComplaint / promptHint, specialty) into the shape expected by
 * validateGenerationRequest while leaving omitted/"Any" fields unconstrained.
 */
export function normalizeGeneratePayload(input: unknown): unknown {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return input;
  }
  const raw = input as Record<string, unknown>;
  const normalized: Record<string, unknown> = {};

  if (raw.mode !== undefined) {
    normalized.mode = raw.mode;
  }

  if (typeof raw.department === "string") {
    const dept = raw.department.trim();
    if (dept && dept.toLowerCase() !== "any") {
      normalized.department = dept;
    }
  } else if (raw.department !== undefined && raw.department !== null) {
    normalized.department = raw.department;
  }

  if (typeof raw.specialty === "string" && raw.specialty.trim()) {
    normalized.specialty = raw.specialty.trim();
  } else if (raw.specialty !== undefined && raw.specialty !== null && raw.specialty !== "") {
    normalized.specialty = raw.specialty;
  }

  if (raw.difficulty !== undefined && raw.difficulty !== null && raw.difficulty !== "" && raw.difficulty !== "any") {
    const parsedDifficulty = parseOptionalInt(raw.difficulty);
    if (parsedDifficulty !== undefined) {
      normalized.difficulty = parsedDifficulty;
    }
  }

  if (raw.age !== undefined && raw.age !== null && raw.age !== "" && raw.age !== "any") {
    const parsedAge = parseOptionalInt(raw.age);
    if (parsedAge !== undefined) {
      normalized.age = parsedAge;
    }
  }

  if (typeof raw.sex === "string") {
    const sex = raw.sex.trim().toLowerCase();
    if (sex && sex !== "any") {
      normalized.sex = sex;
    }
  } else if (raw.sex !== undefined && raw.sex !== null) {
    normalized.sex = raw.sex;
  }

  if (raw.behaviours !== undefined) {
    normalized.behaviours = raw.behaviours;
  } else if (typeof raw.personality === "string") {
    const personality = raw.personality.trim();
    if (personality && personality.toLowerCase() !== "any") {
      normalized.behaviours = [personality.toLowerCase()];
    }
  }

  const hint =
    typeof raw.promptHint === "string" && raw.promptHint.trim()
      ? raw.promptHint.trim()
      : typeof raw.chiefComplaint === "string" && raw.chiefComplaint.trim()
        ? raw.chiefComplaint.trim()
        : undefined;
  if (hint !== undefined) {
    normalized.promptHint = hint;
  } else if (raw.promptHint !== undefined && typeof raw.promptHint !== "string" && raw.promptHint !== null) {
    normalized.promptHint = raw.promptHint;
  } else if (raw.chiefComplaint !== undefined && typeof raw.chiefComplaint !== "string" && raw.chiefComplaint !== null) {
    normalized.promptHint = raw.chiefComplaint;
  }

  for (const field of TEACHER_FORWARDED_FIELDS) {
    if (raw[field] !== undefined) {
      normalized[field] = raw[field];
    }
  }

  return normalized;
}

export function persistGeneratedCase(result: FastCascadeResult): string {
  const dir = caseDirectories()[0];
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(resolve(dir, ".."), ".gitignore"), "*\n");
  const file = `${result.patientCase.metadata.id}.json`;
  writeFileSync(
    join(dir, file),
    `${JSON.stringify(result.patientCase, null, 2)}\n`
  );

  const runsDir = join(resolve(dir, ".."), "runs");
  mkdirSync(runsDir, { recursive: true });
  writeFileSync(
    join(runsDir, `${result.patientCase.metadata.id}.run.json`),
    `${JSON.stringify(
      {
        savedAt: new Date().toISOString(),
        request: toRequestRecord(result.request),
        generator: result.generator,
        tier: result.tier,
        fallback: result.fallback,
        promptVersion: result.promptVersion,
        medicalDigest: result.medicalDigest,
        latencyMs: result.latencyMs,
        attempts: result.attempts.length,
      },
      null,
      2
    )}\n`
  );

  return `0:${file}`;
}

export async function generateProductionCase(
  input: unknown
): Promise<LoadedProductionCase | { error: string; issues?: { path: string; message: string }[] }> {
  const normalized = normalizeGeneratePayload(input);
  const parsedRequest = validateGenerationRequest({
    mode: "student",
    ...(typeof normalized === "object" && normalized !== null && !Array.isArray(normalized)
      ? (normalized as Record<string, unknown>)
      : {}),
  });
  if (!parsedRequest.ok) {
    return { error: "invalid preferences", issues: parsedRequest.issues };
  }

  const result = await generatePatientCaseWithCascade(parsedRequest.request);
  const key = persistGeneratedCase(result);
  return buildLoadedCase(key, result.patientCase);
}

export function getCaseFactsByKey(key: string): FactItem[] | undefined {
  const found = resolveCaseByKey(key);
  if (!found) return undefined;
  return buildLoadedCase(found.key, found.doc).facts;
}
