import { NextResponse } from "next/server";
import { z } from "zod";
import {
  loadProductionCase,
  loadProductionCaseV1,
  type LoadedProductionCase,
} from "@/lib/patient-engine-server";
import {
  DoctorWrapUpSchema,
  evaluateConsultationSession,
  type SessionEvaluationInput,
} from "@/lib/session-evaluation";
import { parseSharedToken, toSharedCaseKey } from "@/lib/shared-patients";
import { getSharedPatientByToken } from "@/lib/shared-patients-server";
import type { DeepReadonly, PatientCaseV1 } from "@/modules/patient-case/types";
import type { FactItem } from "@/types/patient";

const TranscriptTurnSchema = z.object({
  speaker: z.enum(["doctor", "student", "patient"]),
  text: z.string(),
});

const EvaluateSessionRequestSchema = z.object({
  transcript: z.array(TranscriptTurnSchema).min(1),
  caseKey: z.string().min(1).optional(),
  caseId: z.string().min(1).optional(),
  personalityId: z.string().min(1).optional(),
  roleName: z.string().min(1).optional(),
  patientName: z.string().min(1).optional(),
  chiefComplaint: z.string().min(1).optional(),
  difficulty: z.number().min(1).max(10).optional(),
  elapsedSeconds: z.number().min(0).optional(),
  revealedFactIds: z.array(z.string()).optional(),
  facts: z.array(z.unknown()).optional(),
  doctorWrapUp: DoctorWrapUpSchema.optional(),
});

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const parsed = EvaluateSessionRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid session evaluation payload.",
        issues: parsed.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
      { status: 400 }
    );
  }

  const data = parsed.data;
  let loadedCase: LoadedProductionCase | undefined;
  let patientCaseV1: DeepReadonly<PatientCaseV1> | undefined;

  const sharedToken = parseSharedToken(data.caseKey);
  if (sharedToken) {
    try {
      const shared = await getSharedPatientByToken(sharedToken);
      if (shared) {
        loadedCase = {
          ...shared.loadedCase,
          key: toSharedCaseKey(shared.token),
        };
        patientCaseV1 = shared.patientCaseV1 ?? undefined;
      }
    } catch (err) {
      console.error("Failed to load shared patient for evaluation:", err);
    }
  } else if (data.caseKey) {
    const res = loadProductionCase(data.caseKey, data.personalityId);
    loadedCase = "error" in res ? undefined : res;
    patientCaseV1 = loadProductionCaseV1(data.caseKey);
  }

  const evalInput: SessionEvaluationInput = {
    transcript: data.transcript,
    patientCaseV1,
    loadedCase,
    personalityId: data.personalityId,
    roleName: data.roleName,
    patientName: data.patientName,
    chiefComplaint: data.chiefComplaint,
    difficulty: data.difficulty,
    elapsedSeconds: data.elapsedSeconds,
    revealedFactIds: data.revealedFactIds,
    facts: Array.isArray(data.facts) ? (data.facts as FactItem[]) : undefined,
    doctorWrapUp: data.doctorWrapUp,
  };

  try {
    const evaluation = await evaluateConsultationSession(evalInput);
    return NextResponse.json({ evaluation }, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to evaluate session";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
