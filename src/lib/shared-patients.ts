import { z } from "zod";
import { resolveAvatarAsset } from "@/lib/avatar-resolver";
import {
  PRACTITIONER_ROLES,
  ROLE_PATIENTS,
  type PatientProfile,
} from "@/lib/clinical-presets";
import type { LoadedProductionCase } from "@/lib/patient-engine-server";
import {
  FactCategorySchema,
  DisclosureConditionSchema,
  type FactItem,
} from "@/types/patient";

export const SHARED_CASE_PREFIX = "shared:";
export const SHARED_TOKEN_REGEX = /^[A-Za-z0-9_-]{8,32}$/;

export function isValidSharedToken(token: string): boolean {
  return SHARED_TOKEN_REGEX.test(token);
}

export function isSharedCaseKey(caseKey?: string | null): boolean {
  return parseSharedToken(caseKey) !== null;
}

export function parseSharedToken(caseKey?: string | null): string | null {
  if (!caseKey || !caseKey.startsWith(SHARED_CASE_PREFIX)) return null;
  const token = caseKey.slice(SHARED_CASE_PREFIX.length).trim();
  return isValidSharedToken(token) ? token : null;
}

export function toSharedCaseKey(token: string): string {
  return `${SHARED_CASE_PREFIX}${token}`;
}

export function buildSharePath(token: string): string {
  return `/share/${encodeURIComponent(token)}`;
}

export function buildShareUrl(token: string, origin?: string): string {
  const path = buildSharePath(token);
  const resolvedOrigin =
    origin ?? (typeof window !== "undefined" ? window.location.origin : "");
  if (!resolvedOrigin) return path;
  return `${resolvedOrigin.replace(/\/+$/, "")}${path}`;
}

const SPECIALTY_TO_ROLE_MAP: Record<string, string> = {
  "family-doctor": "family-doctor",
  gp: "family-doctor",
  "general practice": "family-doctor",
  "family medicine": "family-doctor",
  "emergency-physician": "emergency-physician",
  er: "emergency-physician",
  emergency: "emergency-physician",
  "emergency medicine": "emergency-physician",
  cardiologist: "cardiologist",
  cardiology: "cardiologist",
  pediatrician: "pediatrician",
  pediatrics: "pediatrician",
  psychiatrist: "psychiatrist",
  psychiatry: "psychiatrist",
  physiotherapist: "physiotherapist",
  physiotherapy: "physiotherapist",
  "orthopedics & physiotherapy": "physiotherapist",
};

export function resolveRoleIdForSharedPatient(
  specialtyOrRole?: string | null,
  department?: string | null
): string {
  const candidates = [specialtyOrRole, department];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const normalized = candidate.trim().toLowerCase();
    const mapped = SPECIALTY_TO_ROLE_MAP[normalized];
    if (mapped) return mapped;
  }
  return "family-doctor";
}

export function formatSharedSpecialtyLabel(specialty: string): string {
  const role = PRACTITIONER_ROLES.find((r) => r.id === specialty);
  if (role) return role.name;
  const normalized = specialty.trim().toLowerCase();
  const mappedRoleId = SPECIALTY_TO_ROLE_MAP[normalized];
  if (mappedRoleId) {
    const mappedRole = PRACTITIONER_ROLES.find((r) => r.id === mappedRoleId);
    if (mappedRole && normalized === mappedRoleId) return mappedRole.name;
  }
  return specialty;
}

export interface SharedPatientPreview {
  token: string;
  caseKey: string;
  patientName: string;
  patientAge: number | null;
  patientSex: string | null;
  specialty: string;
  difficulty: number;
  personalityId: string;
  personalityLabel: string;
  chiefComplaint: string;
  setting: string;
  intervieweeRelationship: string;
  intervieweeName?: string;
  createdByUsername: string | null;
  createdAt: string;
}

export function buildStartSharedConsultationHref(
  preview: Pick<
    SharedPatientPreview,
    "token" | "specialty" | "difficulty" | "personalityId"
  >
): string {
  const roleId = resolveRoleIdForSharedPatient(preview.specialty);
  const difficultyNum = Number.isFinite(Number(preview.difficulty))
    ? Math.max(1, Math.min(10, Math.round(Number(preview.difficulty))))
    : 5;
  const params = new URLSearchParams({
    role: roleId,
    difficulty: String(difficultyNum),
    caseKey: toSharedCaseKey(preview.token),
    personalityId: preview.personalityId,
  });
  return `/patient?${params.toString()}`;
}

const VoiceEmotionSchema = z.enum([
  "calm",
  "anxious",
  "in_pain",
  "defensive",
  "relieved",
]);

const EmotionStateSchema = z.enum([
  "neutral",
  "anxious",
  "in_pain",
  "defensive",
  "cooperative",
  "confused",
  "relieved",
  "distressed",
]);

const SexSchema = z.enum(["M", "F", "non-binary", "male", "female"]);

const PatientMetaSchema = z
  .object({
    id: z.string().optional(),
    name: z.string().min(1),
    age: z.number().finite().optional(),
    sex: SexSchema.optional(),
    department: z.string().optional(),
    setting: z.string().optional(),
    chiefComplaint: z.string().optional(),
    baselineEmotion: VoiceEmotionSchema.optional(),
    voiceName: z.string().optional(),
    avatarUrl: z.string().optional(),
  })
  .strip();

const VoiceProfileSchema = z
  .object({
    profile: z
      .object({
        timbre: z.enum(["low", "medium", "high"]),
        speakingRate: z.number().finite(),
        locale: z.string(),
        ageImpression: z.enum([
          "child",
          "adolescent",
          "young_adult",
          "adult",
          "middle_aged",
          "older_adult",
        ]),
      })
      .strip(),
    emotionalExpression: z
      .object({
        intensity: z.number().finite(),
        audibleCues: z.array(z.string()).optional(),
      })
      .strip(),
  })
  .strip();

const SpeakerMetaSchema = z
  .object({
    id: z.string().optional(),
    relationship: z.string().min(1),
    name: z.string().optional(),
    age: z.number().finite(),
    sex: SexSchema.optional(),
    baselineEmotion: VoiceEmotionSchema,
    emotionalBaseline: EmotionStateSchema,
    voiceProfile: VoiceProfileSchema,
    voiceName: z.string(),
    avatarUrl: z.string().optional(),
  })
  .strip();

const PayloadSchema = z
  .object({
    systemPrompt: z.string().min(1),
    difficultyLevel: z.number().finite().min(1).max(10).optional(),
    openTopics: z.array(z.string()).optional(),
    caseId: z.string().optional(),
    patientMeta: PatientMetaSchema.optional(),
    speakerMeta: SpeakerMetaSchema.optional(),
  })
  .strip();

const VoiceSelectionSchema = z
  .object({
    voiceName: z.string(),
    gemini: z.string(),
    openai: z.string(),
    fit: z.enum(["matched", "approximate"]),
    notes: z.array(z.string()),
  })
  .strip();

const AvatarSelectionSchema = z.union([
  z
    .object({
      supported: z.literal(true),
      avatarUrl: z.string(),
      body: z.enum(["F", "M"]),
      description: z.string(),
    })
    .strip(),
  z
    .object({
      supported: z.literal(false),
      reason: z.string(),
    })
    .strip(),
]);

const PresentationSchema = z
  .object({
    voice: VoiceSelectionSchema,
    avatar: AvatarSelectionSchema,
    emotion: z
      .object({
        baseline: z.string(),
        voice: VoiceEmotionSchema,
        avatarMood: z.enum([
          "neutral",
          "happy",
          "sad",
          "angry",
          "fear",
          "disgust",
          "pain",
          "anxious",
          "tired",
        ]),
      })
      .strip(),
  })
  .strip();

const PatientChartSchema = z
  .object({
    recordId: z.string(),
    ageSex: z.string(),
    setting: z.string(),
    chiefComplaint: z.string(),
    vitals: z
      .object({
        bp: z.string(),
        hr: z.string(),
        rr: z.string(),
        temp: z.string(),
        spo2: z.string(),
      })
      .strip(),
    allergies: z.string(),
    priorHistory: z.array(z.string()),
    medicationsOnFile: z.array(z.string()),
    triageNote: z.string(),
  })
  .strip();

const FactItemSchema = z
  .object({
    id: z.string(),
    category: FactCategorySchema,
    label: z.string(),
    detail: z.string(),
    isCritical: z.boolean().optional(),
    points: z.number().finite().optional(),
    disclosure: z
      .object({
        condition: DisclosureConditionSchema,
        trustThreshold: z.number().finite().optional(),
        requiredKeywords: z.array(z.string()).optional(),
        maxHintsBeforeAutoReveal: z.number().finite().optional(),
        reluctanceNotes: z.string().optional(),
      })
      .strip(),
    onFile: z.boolean().optional(),
    finding: z.enum(["present", "absent"]).optional(),
    tags: z.array(z.string()).optional(),
  })
  .strip();

/**
 * Strict blueprint schema that explicitly strips all session-specific state
 * (messages, revealedFactIds, elapsedSeconds, wrapUp, evaluation, sessionId, etc.).
 */
export const SharedLoadedCaseBlueprintSchema = z
  .object({
    key: z.string().min(1),
    caseId: z.string().min(1),
    label: z.string().min(1),
    department: z.enum(["ER", "GP", "specialist"]),
    specialty: z.string().optional(),
    difficulty: z.number().finite().min(1).max(10),
    personalityId: z.string().min(1),
    personalityLabel: z.string().min(1),
    intervieweeRelationship: z.string().min(1),
    intervieweeName: z.string().optional(),
    payload: PayloadSchema,
    presentation: PresentationSchema,
    chart: PatientChartSchema,
    facts: z.array(FactItemSchema),
    openingLine: z.string().min(1),
  })
  .strip();

export const CreateSharedPatientRequestSchema = z
  .object({
    roleId: z.string().trim().min(1).max(100).optional(),
    caseKey: z.string().trim().min(1).max(200).optional(),
    caseId: z.string().trim().min(1).max(200).optional(),
    personalityId: z.string().trim().min(1).max(100).optional(),
    loadedCase: SharedLoadedCaseBlueprintSchema.optional(),
  })
  .strip()
  .refine((data) => Boolean(data.loadedCase || data.caseKey), {
    message: "Either loadedCase or caseKey is required to share a patient.",
  });

export type CreateSharedPatientRequest = z.infer<
  typeof CreateSharedPatientRequestSchema
>;

export interface SharePatientResponse {
  token: string;
  caseKey: string;
  sharePath: string;
  preview: SharedPatientPreview;
}

/**
 * Builds an immutable LoadedProductionCase blueprint from a fallback preset
 * PatientProfile when no file-backed LoadedProductionCase is active.
 */
export function buildLoadedCaseBlueprintFromProfile(
  profile: PatientProfile,
  difficulty: number,
  facts: FactItem[] = []
): LoadedProductionCase {
  const combinedMeta = `${profile.patientMeta} ${profile.chart?.ageSex ?? ""}`;
  const ageMatch = combinedMeta.match(/\b(\d{1,3})\s*y(?:rs?|ears?)?\b/i);
  const parsedAge = ageMatch ? Number(ageMatch[1]) : 40;
  const age = Number.isFinite(parsedAge) ? parsedAge : 40;
  const sex: "male" | "female" | undefined = /\bfemale\b/i.test(combinedMeta)
    ? "female"
    : /\bmale\b/i.test(combinedMeta)
      ? "male"
      : undefined;

  const isMotherCaregiver =
    profile.roleId === "pediatrician" ||
    /\b(?:accompanied by mother|with mother)\b/i.test(combinedMeta);
  const intervieweeRelationship = isMotherCaregiver ? "mother" : "self";
  const patientSex: "male" | "female" | undefined = sex;
  const speakerAge = isMotherCaregiver && age < 18 ? 34 : age;
  const speakerSex: "male" | "female" | undefined = isMotherCaregiver
    ? "female"
    : patientSex;
  const resolvedAvatar = resolveAvatarAsset({
    age: speakerAge,
    sex: speakerSex,
  });

  const department: LoadedProductionCase["department"] =
    profile.roleId === "emergency-physician"
      ? "ER"
      : profile.roleId === "family-doctor"
        ? "GP"
        : "specialist";

  const voiceEmotion =
    profile.initialEmotion === "anxious" ||
    profile.initialEmotion === "confused" ||
    profile.initialEmotion === "distressed"
      ? "anxious"
      : profile.initialEmotion === "in_pain"
        ? "in_pain"
        : profile.initialEmotion === "defensive"
          ? "defensive"
          : profile.initialEmotion === "relieved"
            ? "relieved"
            : "calm";

  const avatarMood =
    voiceEmotion === "anxious"
      ? "fear"
      : voiceEmotion === "in_pain"
        ? "sad"
        : voiceEmotion === "defensive"
          ? "angry"
          : voiceEmotion === "relieved"
            ? "happy"
            : "neutral";

  const clampedDifficulty = Math.max(1, Math.min(10, Math.round(difficulty)));
  const personalityId =
    clampedDifficulty <= 3
      ? "cooperative"
      : clampedDifficulty <= 7
        ? "guarded"
        : "challenging";

  return {
    key: `preset:${profile.roleId}:${clampedDifficulty}`,
    caseId: `preset-${profile.roleId}-${clampedDifficulty}`,
    label: `${profile.patientName} · ${profile.roleName} · Lv.${clampedDifficulty}`,
    department,
    specialty: profile.roleName,
    difficulty: clampedDifficulty,
    personalityId,
    personalityLabel:
      personalityId.charAt(0).toUpperCase() + personalityId.slice(1),
    intervieweeRelationship,
    payload: {
      systemPrompt: [
        isMotherCaregiver
          ? `You are the mother speaking on behalf of ${profile.patientName} (${profile.patientMeta}), consulting a ${profile.roleName}.`
          : `You are ${profile.patientName} (${profile.patientMeta}), a simulated patient consulting a ${profile.roleName}.`,
        `Chief complaint / context: ${profile.summary}`,
        `Your opening line was: "${profile.openingLine}"`,
        `Difficulty level: ${clampedDifficulty}/10 (higher means more guarded, terse, or emotionally complex until rapport is built).`,
        isMotherCaregiver
          ? "Stay strictly in character as the mother/caregiver. Respond naturally in 1–3 concise spoken sentences."
          : "Stay strictly in character as the patient. Respond naturally in 1–3 concise spoken sentences.",
        "Call set_emotion whenever your emotional state shifts during the consultation.",
      ].join("\n"),
      difficultyLevel: clampedDifficulty,
      patientMeta: {
        name: profile.patientName,
        age,
        ...(patientSex ? { sex: patientSex } : {}),
        department: profile.roleName,
        chiefComplaint: profile.summary,
        baselineEmotion: voiceEmotion,
        avatarUrl: resolvedAvatar.avatarUrl,
      },
      speakerMeta: {
        relationship: isMotherCaregiver ? "parent" : "self",
        name: isMotherCaregiver ? "Mother" : profile.patientName,
        age: speakerAge,
        ...(speakerSex ? { sex: speakerSex } : {}),
        baselineEmotion: voiceEmotion,
        emotionalBaseline: profile.initialEmotion,
        voiceProfile: {
          profile: {
            timbre: "medium",
            speakingRate: 1,
            locale: "en-US",
            ageImpression:
              speakerAge < 18
                ? "child"
                : speakerAge >= 65
                  ? "older_adult"
                  : "adult",
          },
          emotionalExpression: {
            intensity: 0.4,
          },
        },
        voiceName: speakerSex === "male" ? "Charon" : "Kore",
        avatarUrl: resolvedAvatar.avatarUrl,
      },
    },
    presentation: {
      voice: {
        voiceName: speakerSex === "male" ? "Charon" : "Kore",
        gemini: speakerSex === "male" ? "Charon" : "Kore",
        openai: speakerSex === "male" ? "ash" : "alloy",
        fit: "matched",
        notes: [],
      },
      avatar: {
        supported: true,
        avatarUrl: resolvedAvatar.avatarUrl,
        body: resolvedAvatar.body,
        description: resolvedAvatar.description,
      },
      emotion: {
        baseline: profile.initialEmotion,
        voice: voiceEmotion,
        avatarMood,
      },
    },
    chart: profile.chart,
    facts,
    openingLine: profile.openingLine,
  };
}

export function buildLoadedCaseBlueprintFromSession(session: {
  roleId: string;
  roleName: string;
  patientName: string;
  patientMeta: string;
  difficulty: number;
  caseKey?: string;
  caseId?: string;
  personalityId?: string;
  patientCase?: LoadedProductionCase;
}): LoadedProductionCase {
  if (session.patientCase) {
    return session.patientCase;
  }

  const preset =
    ROLE_PATIENTS[session.roleId] ?? ROLE_PATIENTS["family-doctor"];
  const profile: PatientProfile = {
    ...preset,
    roleId: session.roleId || preset.roleId,
    roleName: session.roleName || preset.roleName,
    patientName: session.patientName || preset.patientName,
    patientMeta: session.patientMeta || preset.patientMeta,
  };

  return buildLoadedCaseBlueprintFromProfile(profile, session.difficulty, []);
}
