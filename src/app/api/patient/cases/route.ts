import { NextResponse } from "next/server";
import { listProductionCases } from "@/lib/patient-engine-server";

export async function GET() {
  try {
    const cases = listProductionCases();
    return NextResponse.json({ cases });
  } catch (error) {
    console.error("Failed to list production patient cases:", error);
    return NextResponse.json(
      { error: "Failed to list patient cases." },
      { status: 500 }
    );
  }
}
