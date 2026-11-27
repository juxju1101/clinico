import { and, asc, eq, type SQL } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { cases, type Department } from "@/db/schema";

const VALID_DEPARTMENTS: readonly Department[] = ["ER", "GP", "CARDIOLOGY"];

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const departmentParam = searchParams.get("department");
  const difficultyParam = searchParams.get("difficulty");
  const randomParam = searchParams.get("random");

  const conditions: SQL[] = [];

  if (departmentParam) {
    const normalized = departmentParam.trim().toUpperCase() as Department;
    if (!VALID_DEPARTMENTS.includes(normalized)) {
      return NextResponse.json(
        {
          error: `Invalid department '${departmentParam}'. Expected one of: ${VALID_DEPARTMENTS.join(", ")}.`,
        },
        { status: 400 }
      );
    }
    conditions.push(eq(cases.department, normalized));
  }

  if (difficultyParam !== null && difficultyParam !== "") {
    const parsedDifficulty = Number(difficultyParam);
    if (
      !Number.isInteger(parsedDifficulty) ||
      parsedDifficulty < 1 ||
      parsedDifficulty > 10
    ) {
      return NextResponse.json(
        { error: "Invalid difficulty. Expected an integer between 1 and 10." },
        { status: 400 }
      );
    }
    conditions.push(eq(cases.difficulty, parsedDifficulty));
  }

  try {
    const db = getDb();
    const rows = await db
      .select()
      .from(cases)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(asc(cases.department), asc(cases.difficulty));

    if (randomParam === "true") {
      if (rows.length === 0) {
        return NextResponse.json(
          { error: "No cases match the specified filters." },
          { status: 404 }
        );
      }
      const selected = rows[Math.floor(Math.random() * rows.length)];
      return NextResponse.json({ case: selected, cases: [selected] });
    }

    return NextResponse.json({ cases: rows });
  } catch (err) {
    console.error("Failed to fetch cases:", err);
    return NextResponse.json(
      { error: "Failed to fetch cases from database." },
      { status: 500 }
    );
  }
}
