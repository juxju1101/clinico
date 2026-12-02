import {
  mapRoleToDepartment,
  saveActivePatientCase,
  type GeneratePatientCaseOptions,
  type LoadedProductionCase,
} from "./patient-engine-client";

export interface GenerationStreamProgress {
  step: number;
  totalSteps: number;
  label: string;
  elapsedMs: number;
}

export interface GenerateProductionCaseStreamOptions
  extends GeneratePatientCaseOptions {
  onProgress?: (event: GenerationStreamProgress) => void;
  signal?: AbortSignal;
}

export const GENERATION_TIMEOUT_MS = 35_000;

type NdjsonMessage =
  | ({ type: "progress" } & GenerationStreamProgress)
  | { type: "result"; data: LoadedProductionCase }
  | { type: "error"; error: string };

function buildGenerateRequestBody(
  roleId: string,
  opts: GeneratePatientCaseOptions
): Record<string, unknown> {
  const { department, specialty } = mapRoleToDepartment(roleId);
  const body: Record<string, unknown> = {
    department,
    ...(specialty ? { specialty } : {}),
    stream: true,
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
  }
  const hint = opts.promptHint?.trim() || opts.chiefComplaint?.trim();
  if (hint) {
    body.chiefComplaint = hint;
  }

  return body;
}

/**
 * Generates a patient case via `/api/patient/generate` using NDJSON streaming,
 * invoking `onProgress` as each generation stage completes.
 */
export async function generateProductionCaseStream(
  roleId: string,
  difficultyOrOptions?: number | GenerateProductionCaseStreamOptions
): Promise<LoadedProductionCase | null> {
  const opts: GenerateProductionCaseStreamOptions =
    typeof difficultyOrOptions === "number"
      ? { difficulty: difficultyOrOptions }
      : (difficultyOrOptions ?? {});

  const timeoutSignal = AbortSignal.timeout(GENERATION_TIMEOUT_MS);
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeoutSignal]) : timeoutSignal;
  try {
    const res = await fetch("/api/patient/generate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/x-ndjson",
      },
      body: JSON.stringify(buildGenerateRequestBody(roleId, opts)),
      signal,
    });

    if (!res.ok) return null;

    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.includes("application/x-ndjson") || !res.body) {
      const loaded = (await res.json()) as LoadedProductionCase;
      if (!loaded || typeof loaded.key !== "string") return null;
      saveActivePatientCase(loaded);
      return loaded;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let resultCase: LoadedProductionCase | null = null;
    let finished = false;

    const processLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      const msg = JSON.parse(trimmed) as NdjsonMessage;
      if (msg.type === "progress") {
        opts.onProgress?.({
          step: msg.step,
          totalSteps: msg.totalSteps,
          label: msg.label,
          elapsedMs: msg.elapsedMs,
        });
      } else if (msg.type === "result") {
        resultCase = msg.data;
        finished = true;
      } else if (msg.type === "error") {
        finished = true;
      }
    };

    try {
      while (!finished) {
        const { value, done } = await reader.read();
        if (done) {
          processLine(buffer + decoder.decode());
          break;
        }
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          processLine(line);
          if (finished) break;
        }
      }
    } finally {
      void reader.cancel().catch(() => {});
    }

    if (signal.aborted) return null;
    if (resultCase) {
      saveActivePatientCase(resultCase);
    }
    return resultCase;
  } catch {
    return null;
  }
}
