import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureLoadedCaseAvatar } from "@/lib/avatar-resolver";
import {
  buildLoadedCase,
  loadProductionCase,
} from "@/lib/patient-engine-server";
import { parseSharedToken, toSharedCaseKey } from "@/lib/shared-patients";
import { getSharedPatientByToken } from "@/lib/shared-patients-server";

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

    const sharedToken = parseSharedToken(parsed.data.key);
    if (sharedToken) {
      const shared = await getSharedPatientByToken(sharedToken);
      if (!shared) {
        return NextResponse.json(
          { error: `Unknown shared case '${parsed.data.key}'` },
          { status: 404 }
        );
      }
      const loaded =
        parsed.data.personalityId &&
        parsed.data.personalityId !== shared.personalityId &&
        shared.patientCaseV1
          ? buildLoadedCase(
              toSharedCaseKey(shared.token),
              shared.patientCaseV1,
              parsed.data.personalityId
            )
          : ensureLoadedCaseAvatar({
              ...shared.loadedCase,
              key: toSharedCaseKey(shared.token),
            });
      return NextResponse.json(loaded);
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
