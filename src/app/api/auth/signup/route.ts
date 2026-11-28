import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import {
  createAuthSession,
  hashPassword,
  toAccountUser,
} from "@/lib/auth-server";
import { normalizeUsername, SignupSchema } from "@/lib/auth-validation";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const parsed = SignupSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      {
        error: firstIssue?.message ?? "Invalid sign-up details.",
        issues: parsed.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
      { status: 400 }
    );
  }

  const { username, password } = parsed.data;
  const usernameNormalized = normalizeUsername(username);
  const db = getDb();

  try {
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.usernameNormalized, usernameNormalized))
      .limit(1);

    if (existing.length > 0) {
      return NextResponse.json(
        { error: "That username is already taken." },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(password);
    const [created] = await db
      .insert(users)
      .values({
        username,
        usernameNormalized,
        passwordHash,
      })
      .returning();

    await createAuthSession(created.id);

    return NextResponse.json(
      { user: toAccountUser(created) },
      { status: 201 }
    );
  } catch (error) {
    const pgCode =
      typeof error === "object" && error !== null && "code" in error
        ? String((error as { code?: unknown }).code)
        : "";
    if (pgCode === "23505") {
      return NextResponse.json(
        { error: "That username is already taken." },
        { status: 409 }
      );
    }
    console.error("Error in POST /api/auth/signup:", error);
    return NextResponse.json(
      { error: "Unable to create account right now." },
      { status: 500 }
    );
  }
}
