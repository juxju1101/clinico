import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { sharedPatients, type SharedPatientRow } from "@/db/schema";
import type { AccountUser } from "@/lib/auth-validation";
import {
  loadProductionCase,
  loadProductionCaseV1,
  type LoadedProductionCase,
} from "@/lib/patient-engine-server";
import {
  buildSharePath,
  isValidSharedToken,
  parseSharedToken,
  resolveRoleIdForSharedPatient,
  SharedLoadedCaseBlueprintSchema,
  toSharedCaseKey,
  type CreateSharedPatientRequest,
  type SharedPatientPreview,
  type SharePatientResponse,
} from "@/lib/shared-patients";
import type { PatientCaseV1 } from "@/modules/patient-case/types";

export function generateShareToken(): string {
  return randomBytes(9).toString("base64url");
}

export function toSharedPatientPreview(
  row: SharedPatientRow
): SharedPatientPreview {
  const parsedDifficulty = Number(row.difficulty);
  const difficulty =
    Number.isFinite(parsedDifficulty) && parsedDifficulty >= 1
      ? Math.round(parsedDifficulty)
      : Math.round(row.loadedCase.difficulty || 5);

  return {
    token: row.token,
    caseKey: toSharedCaseKey(row.token),
    patientName: row.patientName,
    patientAge: row.patientAge ?? null,
    patientSex: row.patientSex ?? null,
    specialty: row.specialty,
    difficulty,
    personalityId: row.personalityId,
    personalityLabel: row.loadedCase.personalityLabel ?? row.personalityId,
    chiefComplaint: row.chiefComplaint,
    setting: row.loadedCase.chart?.setting ?? "",
    intervieweeRelationship: row.loadedCase.intervieweeRelationship ?? "self",
    ...(row.loadedCase.intervieweeName
      ? { intervieweeName: row.loadedCase.intervieweeName }
      : {}),
    createdByUsername: row.createdByUsername ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function computeBlueprintContentHash(params: {
  scopeUserId: string | null;
  specialty: string;
  difficulty: string;
  personalityId: string;
  loadedCase: LoadedProductionCase;
}): string {
  const canonical = {
    scope: params.scopeUserId ?? "anon",
    specialty: params.specialty,
    difficulty: params.difficulty,
    personalityId: params.personalityId,
    caseId: params.loadedCase.caseId,
    department: params.loadedCase.department,
    openingLine: params.loadedCase.openingLine,
    chart: params.loadedCase.chart,
    facts: params.loadedCase.facts,
    systemPrompt: params.loadedCase.payload.systemPrompt,
  };
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

export async function getSharedPatientByToken(
  token: string
): Promise<SharedPatientRow | null> {
  if (!isValidSharedToken(token)) return null;
  const db = getDb();
  const rows = await db
    .select()
    .from(sharedPatients)
    .where(eq(sharedPatients.token, token))
    .limit(1);
  return rows[0] ?? null;
}

export async function getSharedPatientPreview(
  token: string
): Promise<SharedPatientPreview | null> {
  const row = await getSharedPatientByToken(token);
  return row ? toSharedPatientPreview(row) : null;
}

export type CreateSharedPatientResult =
  | (SharePatientResponse & { created: boolean })
  | { error: string; status: number };

export async function createSharedPatient(
  request: CreateSharedPatientRequest,
  user: AccountUser | null
): Promise<CreateSharedPatientResult> {
  let resolvedLoadedCase: LoadedProductionCase | undefined = request.loadedCase as
    | LoadedProductionCase
    | undefined;
  let resolvedCaseV1: PatientCaseV1 | null = null;

  const existingSharedToken = parseSharedToken(request.caseKey);
  if (existingSharedToken) {
    const existingRow = await getSharedPatientByToken(existingSharedToken);
    if (existingRow) {
      if (!resolvedLoadedCase) {
        resolvedLoadedCase = existingRow.loadedCase;
      }
      if (existingRow.patientCaseV1) {
        resolvedCaseV1 = existingRow.patientCaseV1;
      }
    } else if (!resolvedLoadedCase) {
      return {
        error: `Shared patient '${existingSharedToken}' not found.`,
        status: 404,
      };
    }
  } else if (request.caseKey) {
    const v1 = loadProductionCaseV1(request.caseKey);
    if (v1) {
      resolvedCaseV1 = JSON.parse(JSON.stringify(v1)) as PatientCaseV1;
    }
    if (!resolvedLoadedCase) {
      const loaded = loadProductionCase(request.caseKey, request.personalityId);
      if ("error" in loaded) {
        return { error: loaded.error, status: 404 };
      }
      resolvedLoadedCase = loaded;
    }
  }

  if (!resolvedLoadedCase) {
    return {
      error: "Unable to resolve patient blueprint for sharing.",
      status: 400,
    };
  }

  // Strictly strip any non-blueprint fields from loadedCase
  const sanitizedLoadedCase = SharedLoadedCaseBlueprintSchema.parse(
    resolvedLoadedCase
  ) as unknown as LoadedProductionCase;

  const specialty =
    request.roleId ??
    sanitizedLoadedCase.specialty ??
    resolveRoleIdForSharedPatient(null, sanitizedLoadedCase.department);

  const difficultyNum = Math.max(
    1,
    Math.min(10, Math.round(sanitizedLoadedCase.difficulty))
  );
  const difficulty = String(difficultyNum);
  const personalityId =
    request.personalityId ?? sanitizedLoadedCase.personalityId;

  const patientName =
    sanitizedLoadedCase.payload.patientMeta?.name ??
    (sanitizedLoadedCase.label.split(",")[0]?.trim() || "Simulated Patient");
  const patientAge =
    typeof sanitizedLoadedCase.payload.patientMeta?.age === "number"
      ? Math.round(sanitizedLoadedCase.payload.patientMeta.age)
      : null;
  const patientSex = sanitizedLoadedCase.payload.patientMeta?.sex ?? null;
  const chiefComplaint =
    sanitizedLoadedCase.payload.patientMeta?.chiefComplaint ??
    sanitizedLoadedCase.chart.chiefComplaint ??
    "Clinical consultation";

  const contentHash = computeBlueprintContentHash({
    scopeUserId: user?.id ?? null,
    specialty,
    difficulty,
    personalityId,
    loadedCase: sanitizedLoadedCase,
  });

  const db = getDb();
  const existingByHash = await db
    .select()
    .from(sharedPatients)
    .where(eq(sharedPatients.contentHash, contentHash))
    .limit(1);

  if (existingByHash[0]) {
    const row = existingByHash[0];
    return {
      token: row.token,
      caseKey: toSharedCaseKey(row.token),
      sharePath: buildSharePath(row.token),
      preview: toSharedPatientPreview(row),
      created: false,
    };
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const token = generateShareToken();
    const caseKey = toSharedCaseKey(token);
    const blueprintToStore: LoadedProductionCase = {
      ...sanitizedLoadedCase,
      key: caseKey,
      personalityId,
    };

    try {
      const inserted = await db
        .insert(sharedPatients)
        .values({
          token,
          createdByUserId: user?.id ?? null,
          createdByUsername: user?.username ?? null,
          contentHash,
          specialty,
          difficulty,
          personalityId,
          patientName,
          patientAge,
          patientSex,
          chiefComplaint,
          loadedCase: blueprintToStore,
          patientCaseV1: resolvedCaseV1,
        })
        .onConflictDoNothing({ target: sharedPatients.contentHash })
        .returning();

      if (inserted[0]) {
        const row = inserted[0];
        return {
          token: row.token,
          caseKey: toSharedCaseKey(row.token),
          sharePath: buildSharePath(row.token),
          preview: toSharedPatientPreview(row),
          created: true,
        };
      }

      const concurrent = await db
        .select()
        .from(sharedPatients)
        .where(eq(sharedPatients.contentHash, contentHash))
        .limit(1);
      if (concurrent[0]) {
        const row = concurrent[0];
        return {
          token: row.token,
          caseKey: toSharedCaseKey(row.token),
          sharePath: buildSharePath(row.token),
          preview: toSharedPatientPreview(row),
          created: false,
        };
      }
    } catch (err) {
      // Retry only if token collided uniquely
      const message = err instanceof Error ? err.message : "";
      if (message.includes("shared_patients_token_unique") && attempt < 4) {
        continue;
      }
      throw err;
    }
  }

  return {
    error: "Failed to allocate unique share token.",
    status: 500,
  };
}
