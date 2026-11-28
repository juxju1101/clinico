import type {
  LoadedProductionCase,
  ProductionCaseEntry,
} from "./patient-engine-server";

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

export function readActivePatientCase(
  expectedKey?: string | null,
  expectedPersonalityId?: string | null
): LoadedProductionCase | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(ACTIVE_CASE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LoadedProductionCase;
    if (!parsed || typeof parsed.key !== "string") return null;
    if (expectedKey && parsed.key !== expectedKey) return null;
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

export async function generateProductionCaseClient(
  roleId: string,
  difficulty: number
): Promise<LoadedProductionCase | null> {
  try {
    const { department, specialty } = mapRoleToDepartment(roleId);
    const res = await fetch("/api/patient/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        department,
        ...(specialty ? { specialty } : {}),
        difficulty,
      }),
    });
    if (!res.ok) return null;
    const loaded = (await res.json()) as LoadedProductionCase;
    saveActivePatientCase(loaded);
    return loaded;
  } catch {
    return null;
  }
}
