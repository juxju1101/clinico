import {
  createHash,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { cookies } from "next/headers";
import { z } from "zod";
import { getDb } from "@/db";
import {
  authSessions,
  users,
  type ConsultationSessionMetadata,
  type ConsultationSessionRow,
  type NewConsultationSessionRow,
  type UserRow,
} from "@/db/schema";
import type { AccountUser } from "@/lib/auth-validation";
import type { StoredChatSession } from "@/lib/chat-sessions";

export const SESSION_COOKIE_NAME = "clinico_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const DUMMY_SALT_HEX = "00112233445566778899aabbccddeeff";

function scryptAsync(password: string, saltHex: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(
      password,
      saltHex,
      SCRYPT_KEYLEN,
      { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P },
      (err, derivedKey) => {
        if (err) reject(err);
        else resolve(derivedKey);
      }
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const saltHex = randomBytes(16).toString("hex");
  const derivedKey = await scryptAsync(password, saltHex);
  return `scrypt$${saltHex}$${derivedKey.toString("hex")}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, saltHex, expectedHex] = parts;
  if (!saltHex || !expectedHex) return false;

  const expectedBuf = Buffer.from(expectedHex, "hex");
  const actualBuf = await scryptAsync(password, saltHex);
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, actualBuf);
}

export async function verifyDummyPassword(password: string): Promise<void> {
  await scryptAsync(password, DUMMY_SALT_HEX).catch(() => {});
}

export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function toAccountUser(row: UserRow): AccountUser {
  return {
    id: row.id,
    username: row.username,
    bio: row.bio ?? null,
    semester: row.semester ?? null,
    university: row.university ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function setSessionCookie(token: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function createAuthSession(userId: string): Promise<string> {
  const db = getDb();
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);

  await db.insert(authSessions).values({
    tokenHash,
    userId,
    expiresAt,
  });

  await setSessionCookie(token);
  return token;
}

export async function revokeCurrentAuthSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (token) {
    const db = getDb();
    const tokenHash = hashSessionToken(token);
    await db.delete(authSessions).where(eq(authSessions.tokenHash, tokenHash));
  }
  await clearSessionCookie();
}

export async function getCurrentUser(): Promise<AccountUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const db = getDb();
  const tokenHash = hashSessionToken(token);
  const now = new Date();

  const rows = await db
    .select({
      user: users,
      expiresAt: authSessions.expiresAt,
    })
    .from(authSessions)
    .innerJoin(users, eq(authSessions.userId, users.id))
    .where(
      and(eq(authSessions.tokenHash, tokenHash), gt(authSessions.expiresAt, now))
    )
    .limit(1);

  if (rows.length === 0) {
    return null;
  }

  return toAccountUser(rows[0].user);
}

export const StoredChatSessionPayloadSchema = z.object({
  id: z.string().trim().min(1).max(160),
  sessionId: z.string().trim().min(1).max(160).optional(),
  roleId: z.string().min(1).max(100),
  roleName: z.string().min(1).max(120),
  patientName: z.string().min(1).max(120),
  patientMeta: z.string().max(240),
  difficulty: z.number().finite().min(1).max(10),
  status: z.enum(["in_progress", "active", "completed"]),
  elapsedSeconds: z.number().finite().min(0),
  updatedAt: z.string().max(120),
  startedAt: z.string().max(40).optional(),
  completedAt: z.string().max(40).optional(),
  emotion: z.enum([
    "neutral",
    "anxious",
    "in_pain",
    "defensive",
    "cooperative",
    "confused",
    "relieved",
    "distressed",
  ]),
  messages: z.array(
    z.object({
      id: z.string(),
      speaker: z.enum(["patient", "doctor"]),
      text: z.string(),
    })
  ),
  metrics: z
    .object({
      overallPct: z.number(),
      historyCompletenessPct: z.number(),
      rapportEmpathyPct: z.number(),
      questionStructurePct: z.number(),
      redFlagRecognitionPct: z.number(),
      nextStepManagementPct: z.number(),
    })
    .optional(),
  caseKey: z.string().optional(),
  caseId: z.string().optional(),
  personalityId: z.string().optional(),
  patientCase: z.unknown().optional(),
  revealedFactIds: z.array(z.string()).optional(),
  factsTotalCount: z.number().int().min(0).optional(),
  criticalFactsTotalCount: z.number().int().min(0).optional(),
  revealedCriticalFactsCount: z.number().int().min(0).optional(),
  avgLatencyMs: z.number().finite().min(0).optional(),
  evaluationSummary: z.string().optional(),
  strengths: z.array(z.string()).optional(),
  improvements: z.array(z.string()).optional(),
  missedCriticalFacts: z.array(z.string()).optional(),
  doctorWrapUp: z.unknown().optional(),
  evaluation: z.unknown().optional(),
  evaluationStatus: z.enum(["pending", "completed", "failed"]).optional(),
});

export function storedChatSessionToRow(
  userId: string,
  session: StoredChatSession
): NewConsultationSessionRow {
  const metadata: ConsultationSessionMetadata = {
    ...(session.patientCase ? { patientCase: session.patientCase } : {}),
    ...(session.revealedFactIds
      ? { revealedFactIds: session.revealedFactIds }
      : {}),
    ...(typeof session.factsTotalCount === "number"
      ? { factsTotalCount: session.factsTotalCount }
      : {}),
    ...(typeof session.criticalFactsTotalCount === "number"
      ? { criticalFactsTotalCount: session.criticalFactsTotalCount }
      : {}),
    ...(typeof session.revealedCriticalFactsCount === "number"
      ? { revealedCriticalFactsCount: session.revealedCriticalFactsCount }
      : {}),
    ...(typeof session.avgLatencyMs === "number"
      ? { avgLatencyMs: session.avgLatencyMs }
      : {}),
    ...(session.evaluationSummary
      ? { evaluationSummary: session.evaluationSummary }
      : {}),
    ...(session.strengths ? { strengths: session.strengths } : {}),
    ...(session.improvements ? { improvements: session.improvements } : {}),
    ...(session.missedCriticalFacts
      ? { missedCriticalFacts: session.missedCriticalFacts }
      : {}),
  };

  const overallScore =
    session.evaluation?.overallScore !== undefined
      ? Math.round(session.evaluation.overallScore)
      : session.metrics?.overallPct !== undefined
        ? Math.round(session.metrics.overallPct)
        : null;

  return {
    userId,
    id: session.id,
    roleId: session.roleId,
    roleName: session.roleName,
    patientName: session.patientName,
    patientMeta: session.patientMeta,
    difficulty: Math.round(session.difficulty),
    status: session.status,
    elapsedSeconds: Math.max(0, Math.round(session.elapsedSeconds)),
    startedAt: session.startedAt ?? null,
    completedAt: session.completedAt ?? null,
    emotion: session.emotion,
    caseKey: session.caseKey ?? null,
    caseId: session.caseId ?? null,
    personalityId: session.personalityId ?? null,
    overallScore,
    evaluationStatus: session.evaluationStatus ?? null,
    messages: session.messages,
    metrics: session.metrics ?? null,
    doctorWrapUp: session.doctorWrapUp ?? null,
    evaluation: session.evaluation ?? null,
    metadata: Object.keys(metadata).length > 0 ? metadata : null,
    updatedAt: new Date(),
  };
}

export function rowToStoredChatSession(
  row: ConsultationSessionRow
): StoredChatSession {
  const meta = row.metadata ?? {};
  return {
    id: row.id,
    sessionId: row.id,
    roleId: row.roleId,
    roleName: row.roleName,
    patientName: row.patientName,
    patientMeta: row.patientMeta,
    difficulty: row.difficulty,
    status: row.status,
    elapsedSeconds: row.elapsedSeconds,
    updatedAt: row.updatedAt.toISOString(),
    startedAt: row.startedAt ?? undefined,
    completedAt: row.completedAt ?? undefined,
    emotion: row.emotion,
    messages: row.messages ?? [],
    metrics: row.metrics ?? undefined,
    caseKey: row.caseKey ?? undefined,
    caseId: row.caseId ?? undefined,
    personalityId: row.personalityId ?? undefined,
    patientCase: meta.patientCase,
    revealedFactIds: meta.revealedFactIds,
    factsTotalCount: meta.factsTotalCount,
    criticalFactsTotalCount: meta.criticalFactsTotalCount,
    revealedCriticalFactsCount: meta.revealedCriticalFactsCount,
    avgLatencyMs: meta.avgLatencyMs,
    evaluationSummary: meta.evaluationSummary,
    strengths: meta.strengths,
    improvements: meta.improvements,
    missedCriticalFacts: meta.missedCriticalFacts,
    doctorWrapUp: row.doctorWrapUp ?? undefined,
    evaluation: row.evaluation ?? undefined,
    evaluationStatus: row.evaluationStatus ?? undefined,
  };
}
