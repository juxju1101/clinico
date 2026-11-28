import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth-server";

export async function GET() {
  try {
    const user = await getCurrentUser();
    return NextResponse.json({ user }, { status: 200 });
  } catch (error) {
    console.error("Error in GET /api/auth/me:", error);
    return NextResponse.json({ user: null }, { status: 200 });
  }
}
