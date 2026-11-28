import type { ChatBubbleItem } from "@/components/ui/ChatTranscript";
import type { LoadedProductionCase } from "@/lib/patient-engine-server";
import type {
  DoctorWrapUp,
  SessionEvaluationResult,
} from "@/lib/session-evaluation";
import type { EmotionState } from "@/types/patient";

export type ChatSessionStatus = "in_progress" | "active" | "completed";
export type SessionEvaluationStatus = "pending" | "completed" | "failed";

export function isUnfinishedSessionStatus(status: ChatSessionStatus): boolean {
  return status === "in_progress" || status === "active";
}

export interface SessionPerformanceMetrics {
  overallPct: number;
  historyCompletenessPct: number;
  rapportEmpathyPct: number;
  questionStructurePct: number;
  redFlagRecognitionPct: number;
  nextStepManagementPct: number;
}

export interface StoredChatSession {
  id: string;
  sessionId?: string;
  roleId: string;
  roleName: string;
  patientName: string;
  patientMeta: string;
  difficulty: number;
  status: ChatSessionStatus;
  elapsedSeconds: number;
  updatedAt: string;
  startedAt?: string; // ISO date YYYY-MM-DD
  completedAt?: string; // ISO date YYYY-MM-DD
  emotion: EmotionState;
  messages: ChatBubbleItem[];
  metrics?: SessionPerformanceMetrics;
  caseKey?: string;
  caseId?: string;
  personalityId?: string;
  patientCase?: LoadedProductionCase;
  revealedFactIds?: string[];
  factsTotalCount?: number;
  criticalFactsTotalCount?: number;
  revealedCriticalFactsCount?: number;
  avgLatencyMs?: number;
  evaluationSummary?: string;
  strengths?: string[];
  improvements?: string[];
  missedCriticalFacts?: string[];
  doctorWrapUp?: DoctorWrapUp;
  evaluation?: SessionEvaluationResult;
  evaluationStatus?: SessionEvaluationStatus;
}

const GUEST_STORAGE_KEY = "avelios-guest-sessions-v1";
const SESSIONS_EVENT = "avelios-chat-sessions-change";
const EMPTY_SESSIONS: StoredChatSession[] = [];
const SYNC_DEBOUNCE_MS = 1200;

type StorageMode = "guest" | "account";

let storageMode: StorageMode = "guest";
let cachedSessions: StoredChatSession[] | null = null;
const pendingSyncTimers = new Map<string, ReturnType<typeof setTimeout>>();
const pendingSyncPayloads = new Map<string, StoredChatSession>();
let pageHideListenerInstalled = false;

function getGuestStore(): Storage | null {
  if (typeof window === "undefined") return null;
  return window.sessionStorage ?? window.localStorage ?? null;
}

function readGuestFromStorage(): StoredChatSession[] {
  const store = getGuestStore();
  if (!store) return EMPTY_SESSIONS;
  if (cachedSessions !== null) return cachedSessions;
  try {
    const raw = store.getItem(GUEST_STORAGE_KEY);
    if (!raw) {
      cachedSessions = [];
      return cachedSessions;
    }
    const parsed = JSON.parse(raw) as StoredChatSession[];
    if (Array.isArray(parsed)) {
      cachedSessions = parsed;
      return cachedSessions;
    }
  } catch {
    // Ignore storage parse errors
  }
  cachedSessions = [];
  return cachedSessions;
}

function writeGuestToStorage(sessions: StoredChatSession[]): void {
  cachedSessions = sessions;
  const store = getGuestStore();
  if (!store) return;
  try {
    store.setItem(GUEST_STORAGE_KEY, JSON.stringify(sessions));
  } catch {
    // If storage quota is exceeded, strip heavy patientCase snapshots from completed sessions and retry
    try {
      const trimmed = sessions.map((s) =>
        s.status === "completed" && s.patientCase
          ? { ...s, patientCase: undefined }
          : s
      );
      cachedSessions = trimmed;
      store.setItem(GUEST_STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      // Ignore storage errors
    }
  }
  window.dispatchEvent(new Event(SESSIONS_EVENT));
}

function notifySubscribers(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(SESSIONS_EVENT));
  }
}

function clearPendingSyncs(): void {
  for (const timer of pendingSyncTimers.values()) {
    clearTimeout(timer);
  }
  pendingSyncTimers.clear();
  pendingSyncPayloads.clear();
}

function sendAccountPut(
  session: StoredChatSession,
  keepalive = false
): void {
  if (typeof fetch !== "function") return;
  void fetch(`/api/account/sessions/${encodeURIComponent(session.id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(session),
    keepalive,
  }).catch(() => {});
}

function sendAccountDelete(id: string): void {
  if (typeof fetch !== "function") return;
  void fetch(`/api/account/sessions/${encodeURIComponent(id)}`, {
    method: "DELETE",
  }).catch(() => {});
}

function ensurePageHideFlush(): void {
  if (typeof window === "undefined" || pageHideListenerInstalled) return;
  if (typeof window.addEventListener !== "function") return;
  pageHideListenerInstalled = true;
  window.addEventListener("pagehide", () => {
    if (storageMode !== "account") return;
    for (const [id, session] of pendingSyncPayloads.entries()) {
      const timer = pendingSyncTimers.get(id);
      if (timer) {
        clearTimeout(timer);
        pendingSyncTimers.delete(id);
      }
      sendAccountPut(session, true);
    }
    pendingSyncPayloads.clear();
  });
}

function scheduleAccountSync(
  session: StoredChatSession,
  immediate: boolean
): void {
  ensurePageHideFlush();
  const existingTimer = pendingSyncTimers.get(session.id);
  if (existingTimer) {
    clearTimeout(existingTimer);
    pendingSyncTimers.delete(session.id);
  }

  if (immediate) {
    pendingSyncPayloads.delete(session.id);
    sendAccountPut(session, false);
    return;
  }

  pendingSyncPayloads.set(session.id, session);
  const timer = setTimeout(() => {
    pendingSyncTimers.delete(session.id);
    const payload = pendingSyncPayloads.get(session.id);
    pendingSyncPayloads.delete(session.id);
    if (payload && storageMode === "account") {
      sendAccountPut(payload, false);
    }
  }, SYNC_DEBOUNCE_MS);
  pendingSyncTimers.set(session.id, timer);
}

export function setSessionStorageMode(mode: StorageMode): void {
  if (storageMode === mode) return;
  clearPendingSyncs();
  storageMode = mode;
  cachedSessions = mode === "account" ? [] : null;
  notifySubscribers();
}

export function getSessionStorageMode(): StorageMode {
  return storageMode;
}

export function hydrateAccountSessions(sessions: StoredChatSession[]): void {
  clearPendingSyncs();
  storageMode = "account";
  cachedSessions = sessions.map(cloneSession);
  notifySubscribers();
}

export function getGuestSessionsForImport(): StoredChatSession[] {
  const store = getGuestStore();
  if (!store) return [];
  try {
    const raw = store.getItem(GUEST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredChatSession[];
    return Array.isArray(parsed) ? parsed.map(cloneSession) : [];
  } catch {
    return [];
  }
}

export function clearGuestSessions(): void {
  const store = getGuestStore();
  if (!store) return;
  try {
    store.removeItem(GUEST_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
  if (storageMode === "guest") {
    cachedSessions = [];
    notifySubscribers();
  }
}

function readActiveSessions(): StoredChatSession[] {
  if (storageMode === "account") {
    return cachedSessions ?? EMPTY_SESSIONS;
  }
  return readGuestFromStorage();
}

function clonePatientCase(
  patientCase?: LoadedProductionCase
): LoadedProductionCase | undefined {
  if (!patientCase) return undefined;
  try {
    return typeof structuredClone === "function"
      ? structuredClone(patientCase)
      : (JSON.parse(JSON.stringify(patientCase)) as LoadedProductionCase);
  } catch {
    return patientCase;
  }
}

function cloneSession(session: StoredChatSession): StoredChatSession {
  return {
    ...session,
    sessionId: session.sessionId ?? session.id,
    messages: session.messages.map((m) => ({ ...m })),
    revealedFactIds: session.revealedFactIds
      ? [...session.revealedFactIds]
      : undefined,
    patientCase: clonePatientCase(session.patientCase),
    metrics: session.metrics ? { ...session.metrics } : undefined,
    strengths: session.strengths ? [...session.strengths] : undefined,
    improvements: session.improvements ? [...session.improvements] : undefined,
    missedCriticalFacts: session.missedCriticalFacts
      ? [...session.missedCriticalFacts]
      : undefined,
    doctorWrapUp: session.doctorWrapUp
      ? {
          ...session.doctorWrapUp,
          findingsKeywords: [...session.doctorWrapUp.findingsKeywords],
        }
      : undefined,
    evaluation: session.evaluation
      ? {
          ...session.evaluation,
          domainScores: { ...session.evaluation.domainScores },
          skillsDemonstrated: session.evaluation.skillsDemonstrated.map((s) => ({
            ...s,
          })),
          skillsToWorkOn: session.evaluation.skillsToWorkOn.map((s) => ({
            ...s,
          })),
          factCoverage: {
            ...session.evaluation.factCoverage,
            elicited: session.evaluation.factCoverage.elicited.map((f) => ({
              ...f,
            })),
            missed: session.evaluation.factCoverage.missed.map((f) => ({
              ...f,
            })),
          },
          wrapUpEvaluation: session.evaluation.wrapUpEvaluation
            ? {
                ...session.evaluation.wrapUpEvaluation,
                prematureClosure: {
                  ...session.evaluation.wrapUpEvaluation.prematureClosure,
                },
              }
            : undefined,
          emotionalIntelligence: session.evaluation.emotionalIntelligence
            ? {
                ...session.evaluation.emotionalIntelligence,
                highlights: [
                  ...session.evaluation.emotionalIntelligence.highlights,
                ],
                growthAreas: [
                  ...session.evaluation.emotionalIntelligence.growthAreas,
                ],
              }
            : undefined,
        }
      : undefined,
  };
}

export function subscribeChatSessions(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handleStorage = () => {
    if (storageMode === "guest") {
      cachedSessions = null;
      callback();
    }
  };
  window.addEventListener(SESSIONS_EVENT, callback);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(SESSIONS_EVENT, callback);
    window.removeEventListener("storage", handleStorage);
  };
}

export function getChatSessionsSnapshot(): StoredChatSession[] {
  return readActiveSessions();
}

export function getChatSessionsServerSnapshot(): StoredChatSession[] {
  return EMPTY_SESSIONS;
}

export function getChatSessionById(
  id: string
): StoredChatSession | undefined {
  const found = readActiveSessions().find((s) => s.id === id);
  return found ? cloneSession(found) : undefined;
}

export function upsertChatSession(session: StoredChatSession): void {
  const cloned = cloneSession(session);
  const current = readActiveSessions();
  const idx = current.findIndex((s) => s.id === cloned.id);
  const next =
    idx >= 0
      ? [cloned, ...current.filter((s) => s.id !== cloned.id)]
      : [cloned, ...current];

  if (storageMode === "account") {
    cachedSessions = next;
    notifySubscribers();
    const shouldSyncImmediately =
      cloned.status === "completed" ||
      cloned.evaluationStatus === "completed" ||
      cloned.evaluationStatus === "failed";
    scheduleAccountSync(cloned, shouldSyncImmediately);
    return;
  }

  writeGuestToStorage(next);
}

export function deleteChatSession(id: string): void {
  const current = readActiveSessions();
  const next = current.filter((s) => s.id !== id);

  if (storageMode === "account") {
    const timer = pendingSyncTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      pendingSyncTimers.delete(id);
    }
    pendingSyncPayloads.delete(id);
    cachedSessions = next;
    notifySubscribers();
    sendAccountDelete(id);
    return;
  }

  writeGuestToStorage(next);
}

const VALID_EMOTION_STATES = new Set<EmotionState>([
  "neutral",
  "anxious",
  "in_pain",
  "defensive",
  "cooperative",
  "confused",
  "relieved",
  "distressed",
]);

function resolveBaselineEmotion(session: StoredChatSession): EmotionState {
  const avatarMood = session.patientCase?.presentation?.emotion?.avatarMood;
  if (avatarMood && VALID_EMOTION_STATES.has(avatarMood as EmotionState)) {
    return avatarMood as EmotionState;
  }
  const rawBaseline =
    session.patientCase?.payload?.speakerMeta?.baselineEmotion ??
    session.patientCase?.payload?.patientMeta?.baselineEmotion;
  switch (rawBaseline) {
    case "anxious":
      return "anxious";
    case "in_pain":
      return "in_pain";
    case "defensive":
      return "defensive";
    case "relieved":
      return "relieved";
    case "calm":
    default:
      return "neutral";
  }
}

export function resetChatSession(id: string): StoredChatSession | undefined {
  const current = readActiveSessions();
  const existing = current.find((s) => s.id === id);
  if (!existing) return undefined;

  const openingLine = existing.patientCase?.openingLine;
  const firstPatientMsg = existing.messages.find(
    (m) => m.speaker === "patient"
  );
  const resetMessages: ChatBubbleItem[] = openingLine
    ? [{ id: "opening-line", speaker: "patient", text: openingLine }]
    : firstPatientMsg
      ? [{ ...firstPatientMsg }]
      : [];

  const todayIso = new Date().toISOString().slice(0, 10);
  const reset: StoredChatSession = cloneSession({
    id: existing.id,
    sessionId: existing.sessionId ?? existing.id,
    roleId: existing.roleId,
    roleName: existing.roleName,
    patientName: existing.patientName,
    patientMeta: existing.patientMeta,
    difficulty: existing.difficulty,
    status: "in_progress",
    elapsedSeconds: 0,
    updatedAt: "Just now",
    startedAt: todayIso,
    completedAt: undefined,
    emotion: resolveBaselineEmotion(existing),
    messages: resetMessages,
    metrics: undefined,
    caseKey: existing.caseKey,
    caseId: existing.caseId,
    personalityId: existing.personalityId,
    patientCase: existing.patientCase,
    revealedFactIds: [],
    factsTotalCount: existing.factsTotalCount,
    criticalFactsTotalCount: existing.criticalFactsTotalCount,
    revealedCriticalFactsCount:
      typeof existing.criticalFactsTotalCount === "number" ? 0 : undefined,
    avgLatencyMs: undefined,
    evaluationSummary: undefined,
    strengths: undefined,
    improvements: undefined,
    missedCriticalFacts: undefined,
    doctorWrapUp: undefined,
    evaluation: undefined,
    evaluationStatus: undefined,
  });

  const next = [reset, ...current.filter((s) => s.id !== id)];
  if (storageMode === "account") {
    cachedSessions = next;
    notifySubscribers();
    scheduleAccountSync(reset, true);
  } else {
    writeGuestToStorage(next);
  }

  return reset;
}
