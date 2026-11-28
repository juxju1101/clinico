import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import {
  createAuthSession,
  toAccountUser,
  verifyDummyPassword,
  verifyPassword,
} from "@/lib/auth-server";
import { LoginSchema, normalizeUsername } from "@/lib/auth-validation";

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

  const parsed = LoginSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      { error: firstIssue?.message ?? "Invalid login credentials." },
      { status: 400 }
    );
  }

  const { username, password } = parsed.data;
  const usernameNormalized = normalizeUsername(username);
  const db = getDb();

  try {
    const [found] = await db
      .select()
      .from(users)
      .where(eq(users.usernameNormalized, usernameNormalized))
      .limit(1);

    if (!found) {
      await verifyDummyPassword(password);
      return NextResponse.json(
        { error: "Invalid username or password." },
        { status: 401 }
      );
    }

    const valid = await verifyPassword(password, found.passwordHash);
    if (!valid) {
      return NextResponse.json(
        { error: "Invalid username or password." },
        { status: 401 }
      );
    }

    await createAuthSession(found.id);

    return NextResponse.json({ user: toAccountUser(found) }, { status: 200 });
  } catch (error) {
    console.error("Error in POST /api/auth/login:", error);
    return NextResponse.json(
      { error: "Unable to log in right now." },
      { status: 500 }
    );
  }
}
