import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth-server";
import { CreateSharedPatientRequestSchema } from "@/lib/shared-patients";
import { createSharedPatient } from "@/lib/shared-patients-server";

export async function POST(request: Request) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const parsed = CreateSharedPatientRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid shared patient payload.",
        details: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  try {
    const user = await getCurrentUser().catch(() => null);
    const result = await createSharedPatient(parsed.data, user);

    if ("error" in result) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      );
    }

    const { created, ...payload } = result;
    return NextResponse.json(payload, { status: created ? 201 : 200 });
  } catch (error) {
    console.error("Failed to create shared patient:", error);
    return NextResponse.json(
      { error: "Failed to create shared patient link." },
      { status: 500 }
    );
  }
}
