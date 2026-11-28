import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { consultationSessions } from "@/db/schema";
import {
  getCurrentUser,
  rowToStoredChatSession,
} from "@/lib/auth-server";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  try {
    const db = getDb();
    const rows = await db
      .select()
      .from(consultationSessions)
      .where(eq(consultationSessions.userId, user.id))
      .orderBy(desc(consultationSessions.updatedAt));

    return NextResponse.json(
      { sessions: rows.map(rowToStoredChatSession) },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error in GET /api/account/sessions:", error);
    return NextResponse.json(
      { error: "Failed to load saved sessions." },
      { status: 500 }
    );
  }
}
