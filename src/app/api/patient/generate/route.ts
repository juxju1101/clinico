import { NextResponse } from "next/server";
import { generatePatientCaseWithCascade } from "@/lib/patient-engine-fallback";
import {
  buildLoadedCase,
  generateProductionCase,
  normalizeGeneratePayload,
  persistGeneratedCase,
} from "@/lib/patient-engine-server";
import { validateGenerationRequest } from "@/modules/patient-generation";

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
          const result = await generatePatientCaseWithCascade(parsedRequest.request, {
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

          const key = persistGeneratedCase(result);
          const loaded = buildLoadedCase(key, result.patientCase);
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
