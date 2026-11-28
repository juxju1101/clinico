import { NextResponse } from "next/server";
import { revokeCurrentAuthSession } from "@/lib/auth-server";

export async function POST() {
  try {
    await revokeCurrentAuthSession();
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    console.error("Error in POST /api/auth/logout:", error);
    return NextResponse.json(
      { error: "Failed to log out." },
      { status: 500 }
    );
  }
}
