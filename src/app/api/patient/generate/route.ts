import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { NextResponse } from "next/server";
import {
  buildLoadedCase,
  generateProductionCase,
  normalizeGeneratePayload,
} from "@/lib/patient-engine-server";
import { createLlmFromEnv } from "@/modules/llm";
import { caseDirectories } from "@/modules/patient-agent/case-library";
import {
  generatePatientCase,
  toRequestRecord,
  validateGenerationRequest,
} from "@/modules/patient-generation";

export const maxDuration = 30;

function wantsNdjsonStream(request: Request, body: unknown): boolean {
  const accept = request.headers.get("accept") ?? "";
  if (accept.includes("application/x-ndjson")) return true;
  return (
    typeof body === "object" &&
    body !== null &&
    !Array.isArray(body) &&
    (body as Record<string, unknown>).stream === true
  );
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));

    if (!wantsNdjsonStream(request, body)) {
      const result = await generateProductionCase(body);
      if ("error" in result) {
        const status = result.error === "invalid preferences" ? 400 : 502;
        return NextResponse.json(result, { status });
      }
      return NextResponse.json(result);
    }

    const normalized = normalizeGeneratePayload(body);
    const parsedRequest = validateGenerationRequest({
      mode: "student",
      ...(typeof normalized === "object" && normalized !== null && !Array.isArray(normalized)
        ? (normalized as Record<string, unknown>)
        : {}),
    });

    if (!parsedRequest.ok) {
      return NextResponse.json(
        { error: "invalid preferences", issues: parsedRequest.issues },
        { status: 400 }
      );
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (payload: Record<string, unknown>) => {
          try {
            controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
          } catch {
            // Stream already closed by client
          }
        };

        try {
          const llm = createLlmFromEnv();
          const result = await generatePatientCase(parsedRequest.request, {
            llm: llm.client,
            generator: `${llm.provider}:${llm.model}`,
            onProgress: (event) => {
              send({
                type: "progress",
                step: event.step,
                totalSteps: event.totalSteps,
                label: event.label,
                elapsedMs: event.elapsedMs,
              });
            },
          });

          if (!result.ok) {
            send({
              type: "error",
              error: `generation failed (${result.reason})`,
              issues: result.issues.slice(0, 10),
            });
            controller.close();
            return;
          }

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
                promptVersion: result.promptVersion,
                medicalDigest: result.medicalDigest,
                latencyMs: result.latencyMs,
                attempts: result.attempts.length,
              },
              null,
              2
            )}\n`
          );

          const loaded = buildLoadedCase(`0:${file}`, result.patientCase);
          send({ type: "result", data: loaded });
        } catch (err) {
          send({
            type: "error",
            error: err instanceof Error ? err.message : "Case generation failed.",
          });
        } finally {
          try {
            controller.close();
          } catch {
            // Already closed
          }
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    console.error("Failed to generate patient case:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Case generation failed." },
      { status: 500 }
    );
  }
}
