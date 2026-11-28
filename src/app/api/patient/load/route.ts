import { NextResponse } from "next/server";
import { z } from "zod";
import { loadProductionCase } from "@/lib/patient-engine-server";

const LoadCaseSchema = z.object({
  key: z.string().min(1),
  personalityId: z.string().min(1).optional(),
});

export async function POST(request: Request) {
  try {
    const json = await request.json();
    const parsed = LoadCaseSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid case load request", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const loaded = loadProductionCase(parsed.data.key, parsed.data.personalityId);
    if ("error" in loaded) {
      return NextResponse.json(loaded, { status: 404 });
    }

    return NextResponse.json(loaded);
  } catch (error) {
    console.error("Failed to load patient case:", error);
    return NextResponse.json(
      { error: "Failed to load patient case." },
      { status: 500 }
    );
  }
}
