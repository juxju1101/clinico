import type {
  LoadedProductionCase,
  ProductionCaseEntry,
} from "./patient-engine-server";
import {
  behaviourForDifficulty,
  personalityForDifficulty,
} from "@/modules/patient-generation/difficulty";

export type { LoadedProductionCase, ProductionCaseEntry };

const ACTIVE_CASE_STORAGE_KEY = "avelios-active-patient-case-v1";

export function mapRoleToDepartment(roleId: string): {
  department: "ER" | "GP" | "specialist";
  specialty?: string;
} {
  switch (roleId) {
    case "emergency-physician":
      return { department: "ER" };
    case "family-doctor":
      return { department: "GP" };
    case "cardiologist":
      return { department: "specialist", specialty: "Cardiology" };
    case "pediatrician":
      return { department: "specialist", specialty: "Pediatrics" };
    case "psychiatrist":
      return { department: "specialist", specialty: "Psychiatry" };
    case "physiotherapist":
      return { department: "specialist", specialty: "Orthopedics & Physiotherapy" };
    default:
      return { department: "GP" };
  }
}

export function saveActivePatientCase(loaded: LoadedProductionCase): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ACTIVE_CASE_STORAGE_KEY, JSON.stringify(loaded));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearActivePatientCase(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(ACTIVE_CASE_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function readActivePatientCase(
  expectedKey?: string | null,
  expectedPersonalityId?: string | null
): LoadedProductionCase | null {
  if (typeof window === "undefined") return null;
  if (!expectedKey) return null;
  try {
    const raw = window.localStorage.getItem(ACTIVE_CASE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LoadedProductionCase;
    if (!parsed || typeof parsed.key !== "string") return null;
    if (parsed.key !== expectedKey) return null;
    if (expectedPersonalityId && parsed.personalityId !== expectedPersonalityId) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function fetchProductionCases(): Promise<ProductionCaseEntry[]> {
  try {
    const res = await fetch("/api/patient/cases");
    if (!res.ok) return [];
    const data = (await res.json()) as { cases?: ProductionCaseEntry[] };
    return Array.isArray(data.cases) ? data.cases : [];
  } catch {
    return [];
  }
}

export async function loadProductionCaseClient(
  key: string,
  personalityId?: string
): Promise<LoadedProductionCase | null> {
  try {
    const res = await fetch("/api/patient/load", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, personalityId }),
    });
    if (!res.ok) return null;
    const loaded = (await res.json()) as LoadedProductionCase;
    saveActivePatientCase(loaded);
    return loaded;
  } catch {
    return null;
  }
}

export type CustomizerSex = "any" | "female" | "male";

export const PERSONALITY_OPTIONS = [
  "Any",
  "Cooperative",
  "Anxious",
  "Guarded",
  "Defensive",
  "Evasive",
  "Talkative",
] as const;

export type PersonalityOption = (typeof PERSONALITY_OPTIONS)[number];

export interface GeneratePatientCaseOptions {
  difficulty?: number | null;
  age?: number | null;
  sex?: CustomizerSex | null;
  personality?: string | null;
  personalityId?: string | null;
  chiefComplaint?: string | null;
  promptHint?: string | null;
}

const AVATAR_SUPPORTED_MIN_AGE = 18;
const AVATAR_SUPPORTED_MAX_AGE = 64;

/**
 * Returns true when a loaded case has a supported 3D avatar presentation.
 */
export function isAvatarSupportedCase(
  loaded: LoadedProductionCase | null | undefined
): loaded is LoadedProductionCase {
  return Boolean(loaded?.presentation?.avatar?.supported);
}

/**
 * Builds randomized Surprise Me generation options constrained to personas
 * supported by the available 3D avatar assets (female, ages 18-64 for adults).
 */
export function buildSurpriseMeOptions(roleId: string): GeneratePatientCaseOptions {
  const difficulty = Math.floor(Math.random() * 10) + 1;
  const age =
    roleId === "pediatrician"
      ? Math.floor(Math.random() * 16) + 2 // 2..17
      : Math.floor(
          Math.random() * (AVATAR_SUPPORTED_MAX_AGE - AVATAR_SUPPORTED_MIN_AGE + 1)
        ) + AVATAR_SUPPORTED_MIN_AGE; // 18..64 (avatar-supported adult range)
  const sex: CustomizerSex = "female";
  const personalities = PERSONALITY_OPTIONS.filter((p) => p !== "Any");
  const personality =
    personalities[Math.floor(Math.random() * personalities.length)] ?? "Cooperative";
  return {
    difficulty,
    age,
    sex,
    personality,
  };
}

export function filterPrebuiltCasesForRole(
  cases: ProductionCaseEntry[],
  roleId: string
): ProductionCaseEntry[] {
  const { department, specialty } = mapRoleToDepartment(roleId);
  return cases.filter((entry) => {
    if (roleId === "pediatrician") {
      return entry.age < 18 && (entry.department === "GP" || entry.specialty?.toLowerCase() === "pediatrics");
    }
    return entry.department === department &&
      (!specialty || entry.specialty?.toLowerCase() === specialty.toLowerCase());
  });
}

/**
 * Picks and loads an avatar-capable prebuilt case as a fallback when live
 * generation fails or produces an audio-only presentation.
 */
export async function loadAvatarCapableFallbackCase(
  roleId: string
): Promise<LoadedProductionCase | null> {
  const cases = await fetchProductionCases();
  const avatarCandidates = cases.filter(
    (entry) =>
      entry.sex === "female" &&
      entry.age >= AVATAR_SUPPORTED_MIN_AGE &&
      entry.age <= AVATAR_SUPPORTED_MAX_AGE &&
      entry.intervieweeRelationship === "self"
  );
  if (avatarCandidates.length === 0) return null;

  const { department, specialty } = mapRoleToDepartment(roleId);
  const roleMatched = avatarCandidates.filter(
    (entry) =>
      entry.department === department &&
      (!specialty || entry.specialty === specialty)
  );
  const pool = roleMatched.length > 0 ? roleMatched : avatarCandidates;
  const picked = pool[Math.floor(Math.random() * pool.length)];
  if (!picked) return null;

  const loaded = await loadProductionCaseClient(
    picked.key,
    picked.defaultPersonalityId
  );
  return isAvatarSupportedCase(loaded) ? loaded : null;
}

/**
 * Builds the `/patient` consultation URL with caseKey and personalityId when
 * an avatar-capable case is available.
 */
export function buildPatientConsultationUrl(options: {
  roleId: string;
  difficulty?: number | null;
  loaded?: LoadedProductionCase | null;
}): string {
  const { roleId, difficulty, loaded } = options;
  const params = new URLSearchParams({
    role: roleId,
    difficulty: String(loaded?.difficulty ?? difficulty ?? 5),
  });
  if (loaded) {
    params.set("caseKey", loaded.key);
    params.set("personalityId", loaded.personalityId);
  }
  return `/patient?${params.toString()}`;
}

export const PATIENT_GENERATION_CLIENT_TIMEOUT_MS = 25_000;

export async function generateProductionCaseClient(
  roleId: string,
  difficultyOrOptions?: number | GeneratePatientCaseOptions
): Promise<LoadedProductionCase | null> {
  try {
    const opts: GeneratePatientCaseOptions =
      typeof difficultyOrOptions === "number"
        ? { difficulty: difficultyOrOptions }
        : (difficultyOrOptions ?? {});
    const { department, specialty } = mapRoleToDepartment(roleId);
    const body: Record<string, unknown> = {
      department,
      ...(specialty ? { specialty } : {}),
    };

    if (typeof opts.difficulty === "number" && Number.isFinite(opts.difficulty)) {
      body.difficulty = Math.round(opts.difficulty);
    }
    if (typeof opts.age === "number" && Number.isFinite(opts.age)) {
      body.age = Math.round(opts.age);
    }
    if (opts.sex && opts.sex !== "any") {
      body.sex = opts.sex;
    }
    if (opts.personality && opts.personality.toLowerCase() !== "any") {
      body.personality = opts.personality;
    } else if (opts.personalityId && opts.personalityId.trim()) {
      body.personalityId = opts.personalityId.trim();
    } else if (typeof opts.difficulty === "number" && Number.isFinite(opts.difficulty)) {
      const roundedDifficulty = Math.round(opts.difficulty);
      body.personalityId = personalityForDifficulty(roundedDifficulty);
      const mappedBehaviour = behaviourForDifficulty(roundedDifficulty);
      if (mappedBehaviour) {
        body.behaviours = [mappedBehaviour];
      }
    }
    const hint = opts.promptHint?.trim() || opts.chiefComplaint?.trim();
    if (hint) {
      body.chiefComplaint = hint;
    }

    const res = await fetch("/api/patient/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(PATIENT_GENERATION_CLIENT_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const loaded = (await res.json()) as LoadedProductionCase;
    saveActivePatientCase(loaded);
    return loaded;
  } catch {
    return null;
  }
}
