import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { consultationSessions } from "@/db/schema";
import {
  getCurrentUser,
  rowToStoredChatSession,
  StoredChatSessionPayloadSchema,
  storedChatSessionToRow,
} from "@/lib/auth-server";
import type { StoredChatSession } from "@/lib/chat-sessions";

const ImportSessionsSchema = z.object({
  sessions: z.array(StoredChatSessionPayloadSchema).max(20),
});

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const parsed = ImportSessionsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid guest sessions payload." },
      { status: 400 }
    );
  }

  try {
    const db = getDb();
    if (parsed.data.sessions.length > 0) {
      const rows = parsed.data.sessions.map((s) =>
        storedChatSessionToRow(user.id, s as StoredChatSession)
      );
      await db
        .insert(consultationSessions)
        .values(rows)
        .onConflictDoNothing({
          target: [consultationSessions.userId, consultationSessions.id],
        });
    }

    const allRows = await db
      .select()
      .from(consultationSessions)
      .where(eq(consultationSessions.userId, user.id))
      .orderBy(desc(consultationSessions.updatedAt));

    return NextResponse.json(
      { sessions: allRows.map(rowToStoredChatSession) },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error in POST /api/account/sessions/import:", error);
    return NextResponse.json(
      { error: "Failed to import guest sessions." },
      { status: 500 }
    );
  }
}
