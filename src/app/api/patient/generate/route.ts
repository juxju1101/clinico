import { NextResponse } from "next/server";
import { generateProductionCase } from "@/lib/patient-engine-server";

export const maxDuration = 30;

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const result = await generateProductionCase(body);
    if ("error" in result) {
      const status = result.error === "invalid preferences" ? 400 : 502;
      return NextResponse.json(result, { status });
    }
    return NextResponse.json(result);
  } catch (error) {
    console.error("Failed to generate patient case:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Case generation failed." },
      { status: 500 }
    );
  }
}
