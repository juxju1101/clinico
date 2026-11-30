import { PatientCaseSchema, type PatientCase } from "@/types/patient";
import { createVipEventBus } from "@/lib/event-bus";
import { AsyncFactTracker } from "./fact-tracker";
import { buildPatientSystemPrompt } from "./prompt-builder";

/**
 * Smoke-test harness for validating a PatientCase JSON against the prompt
 * builder and async fact-tracker without needing a live Gemini connection.
 */
export async function runPatientEngineSmokeTest(rawCase: unknown): Promise<{
  patientCase: PatientCase;
  systemPrompt: string;
  revealedFactIds: string[];
}> {
  const patientCase = PatientCaseSchema.parse(rawCase);
  const eventBus = createVipEventBus();
  const tracker = new AsyncFactTracker({
    sessionId: "smoke-test-session",
    patientCase,
    eventBus,
  });

  await tracker.evaluateTurn(patientCase.openingLine, 1);

  const systemPrompt = buildPatientSystemPrompt({
    patientCase,
    revealedFactIds: tracker.getRevealedFactIds(),
  });

  return {
    patientCase,
    systemPrompt,
    revealedFactIds: tracker.getRevealedFactIds(),
  };
}
