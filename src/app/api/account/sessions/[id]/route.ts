import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { consultationSessions } from "@/db/schema";
import {
  getCurrentUser,
  rowToStoredChatSession,
  StoredChatSessionPayloadSchema,
  storedChatSessionToRow,
} from "@/lib/auth-server";
import type { StoredChatSession } from "@/lib/chat-sessions";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PUT(request: Request, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  if (!id || id.length > 160) {
    return NextResponse.json(
      { error: "Invalid session ID." },
      { status: 400 }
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

  const parsed = StoredChatSessionPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid consultation session payload." },
      { status: 400 }
    );
  }

  const sessionPayload: StoredChatSession = {
    ...(parsed.data as StoredChatSession),
    id,
    sessionId: id,
  };

  try {
    const db = getDb();
    const rowValues = storedChatSessionToRow(user.id, sessionPayload);

    const [saved] = await db
      .insert(consultationSessions)
      .values(rowValues)
      .onConflictDoUpdate({
        target: [consultationSessions.userId, consultationSessions.id],
        set: {
          roleId: rowValues.roleId,
          roleName: rowValues.roleName,
          patientName: rowValues.patientName,
          patientMeta: rowValues.patientMeta,
          difficulty: rowValues.difficulty,
          status: rowValues.status,
          elapsedSeconds: rowValues.elapsedSeconds,
          startedAt: rowValues.startedAt,
          completedAt: rowValues.completedAt,
          emotion: rowValues.emotion,
          caseKey: rowValues.caseKey,
          caseId: rowValues.caseId,
          personalityId: rowValues.personalityId,
          overallScore: rowValues.overallScore,
          evaluationStatus: rowValues.evaluationStatus,
          messages: rowValues.messages,
          metrics: rowValues.metrics,
          doctorWrapUp: rowValues.doctorWrapUp,
          evaluation: rowValues.evaluation,
          metadata: rowValues.metadata,
          updatedAt: new Date(),
        },
      })
      .returning();

    return NextResponse.json(
      { session: rowToStoredChatSession(saved) },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error in PUT /api/account/sessions/[id]:", error);
    return NextResponse.json(
      { error: "Failed to save session." },
      { status: 500 }
    );
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json(
      { error: "Invalid session ID." },
      { status: 400 }
    );
  }

  try {
    const db = getDb();
    await db
      .delete(consultationSessions)
      .where(
        and(
          eq(consultationSessions.userId, user.id),
          eq(consultationSessions.id, id)
        )
      );

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    console.error("Error in DELETE /api/account/sessions/[id]:", error);
    return NextResponse.json(
      { error: "Failed to delete session." },
      { status: 500 }
    );
  }
}
