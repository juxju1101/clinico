import { and, eq, ne } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { getCurrentUser, toAccountUser } from "@/lib/auth-server";
import { normalizeUsername, ProfileUpdateSchema } from "@/lib/auth-validation";

export async function PATCH(request: Request) {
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

  const parsed = ProfileUpdateSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      {
        error: firstIssue?.message ?? "Invalid profile details.",
        issues: parsed.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
      { status: 400 }
    );
  }

  const { username, bio, semester, university } = parsed.data;
  const usernameNormalized = normalizeUsername(username);
  const db = getDb();

  try {
    const conflict = await db
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(users.usernameNormalized, usernameNormalized),
          ne(users.id, user.id)
        )
      )
      .limit(1);

    if (conflict.length > 0) {
      return NextResponse.json(
        { error: "That username is already taken." },
        { status: 409 }
      );
    }

    const [updated] = await db
      .update(users)
      .set({
        username,
        usernameNormalized,
        bio,
        semester,
        university,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id))
      .returning();

    return NextResponse.json(
      { user: toAccountUser(updated) },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error in PATCH /api/account/profile:", error);
    return NextResponse.json(
      { error: "Failed to update profile." },
      { status: 500 }
    );
  }
}
