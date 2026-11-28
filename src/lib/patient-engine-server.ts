import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadPatientCase } from "@/modules/patient-case/load";
import type { DeepReadonly, FactCategory, PatientCaseV1 } from "@/modules/patient-case/types";
import { caseDirectories, generateSessionCase } from "@/modules/patient-agent/case-library";
import { toSessionPayload, type SessionPayloadResult } from "@/modules/patient-agent/session-payload";
import type { PatientChart } from "@/lib/clinical-presets";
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

function productionCaseDirs(): string[] {
  return caseDirectories();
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

  productionCaseDirs().forEach((dir, index) => {
    if (!existsSync(dir)) return;
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
      const doc = readValidCase(join(dir, file));
      if (!doc || seenIds.has(doc.metadata.id)) continue;
      seenIds.add(doc.metadata.id);
      entries.push({
        key: `${index}:${file}`,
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
  });

  return entries;
}

function resolveCaseByKey(key: string): { key: string; doc: DeepReadonly<PatientCaseV1> } | undefined {
  const colonIdx = key.indexOf(":");
  if (colonIdx <= 0) return undefined;
  const dirIndex = Number(key.slice(0, colonIdx));
  const fileName = key.slice(colonIdx + 1);
  if (!Number.isInteger(dirIndex) || !fileName || fileName.includes("/") || fileName.includes("..")) {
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
  const facts: FactItem[] = doc.medical.facts.map((fact) => ({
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
  }));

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

  const chart: PatientChart = {
    recordId: doc.metadata.id.toUpperCase().slice(0, 14),
    ageSex: `${doc.profile.age}y · ${sexLabel}`,
    setting: doc.studentBrief.setting,
    chiefComplaint: doc.studentBrief.referralReason,
    vitals: {
      bp: "Pending triage",
      hr: "Pending triage",
      rr: "Pending triage",
      temp: "Pending triage",
      spo2: "Pending triage",
    },
    allergies: "Ask during anamnesis",
    priorHistory: ["Gather during clinical interview"],
    medicationsOnFile: ["Confirm current medications with patient"],
    triageNote: `${intervieweeNote}${doc.studentBrief.referralReason}`,
  };

  const openingLine =
    personality?.openingLine ??
    (intervieweeRel !== "self"
      ? `Hello doctor, thank you for seeing ${doc.profile.name}. ${doc.studentBrief.referralReason}.`
      : `Hello doctor, thanks for seeing me. ${doc.studentBrief.referralReason}.`);

  return {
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
  };
}

export function loadProductionCase(
  key: string,
  personalityId?: string
): LoadedProductionCase | { error: string } {
  const found = resolveCaseByKey(key);
  if (!found) return { error: `Unknown case key '${key}'` };
  return buildLoadedCase(found.key, found.doc, personalityId);
}

export async function generateProductionCase(
  input: unknown
): Promise<LoadedProductionCase | { error: string; issues?: { path: string; message: string }[] }> {
  const generated = await generateSessionCase(input);
  if ("error" in generated) return generated;
  const loaded = loadProductionCase(generated.key, generated.personalityId);
  return loaded;
}

export function getCaseFactsByKey(key: string): FactItem[] | undefined {
  const found = resolveCaseByKey(key);
  if (!found) return undefined;
  return buildLoadedCase(found.key, found.doc).facts;
}
