import { NextResponse } from "next/server";
import { isValidSharedToken } from "@/lib/shared-patients";
import { getSharedPatientPreview } from "@/lib/shared-patients-server";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  if (!isValidSharedToken(token)) {
    return NextResponse.json(
      { error: "Shared patient not found." },
      { status: 404 }
    );
  }

  try {
    const preview = await getSharedPatientPreview(token);
    if (!preview) {
      return NextResponse.json(
        { error: "Shared patient not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ preview }, { status: 200 });
  } catch (error) {
    console.error("Failed to load shared patient preview:", error);
    return NextResponse.json(
      { error: "Failed to load shared patient." },
      { status: 500 }
    );
  }
}
