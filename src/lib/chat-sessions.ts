import type { ChatBubbleItem } from "@/components/ui/ChatTranscript";
import type { LoadedProductionCase } from "@/lib/patient-engine-server";
import type { EmotionState } from "@/types/patient";

export type ChatSessionStatus = "in_progress" | "active" | "completed";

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
}

const STORAGE_KEY = "avelios-chat-sessions-v1";
const SESSIONS_EVENT = "avelios-chat-sessions-change";

function recentIsoDate(daysAgo: number): string {
  const date = new Date(Date.now() - daysAgo * 86_400_000);
  return date.toISOString().slice(0, 10);
}

export const DEFAULT_CHAT_SESSIONS: StoredChatSession[] = [
  {
    id: "seed-marcus-in-progress",
    roleId: "family-doctor",
    roleName: "Family Doctor",
    patientName: "Marcus Vance",
    patientMeta: "49y · Long-haul truck driver",
    difficulty: 5,
    status: "in_progress",
    elapsedSeconds: 135,
    updatedAt: "12m ago",
    startedAt: "2026-11-27",
    emotion: "neutral",
    messages: [
      {
        id: "m1",
        speaker: "patient",
        text: "Morning, doc. My wife practically hid my truck keys so I'd come in. I'm just dead tired lately and up all night using the bathroom.",
      },
      {
        id: "m2",
        speaker: "doctor",
        text: "Have you noticed increased thirst or changes in your vision as well?",
      },
      {
        id: "m3",
        speaker: "patient",
        text: "Yeah, my mouth feels like cotton all day—I've been drinking liters of sweet iced tea on the highway.",
      },
    ],
  },
  {
    id: "seed-lukas-in-progress",
    roleId: "physiotherapist",
    roleName: "Physiotherapist",
    patientName: "Lukas Weber",
    patientMeta: "34y · Software engineer",
    difficulty: 6,
    status: "in_progress",
    elapsedSeconds: 98,
    updatedAt: "1h ago",
    startedAt: "2026-11-26",
    emotion: "in_pain",
    messages: [
      {
        id: "l1",
        speaker: "patient",
        text: "Hi there. My lower back has felt locked up for the past three weeks, and standing up from my desk chair sends a pull down my right leg.",
      },
      {
        id: "l2",
        speaker: "doctor",
        text: "Does the pulling sensation go below your knee, or cause any numbness?",
      },
      {
        id: "l3",
        speaker: "patient",
        text: "Mostly down the back of my right thigh—no real numbness, just tight and sharp when I bend forward.",
      },
    ],
  },
  {
    id: "seed-frank-completed",
    roleId: "emergency-physician",
    roleName: "Emergency Physician",
    patientName: "Frank Miller",
    patientMeta: "58y · Retired mechanic",
    difficulty: 7,
    status: "completed",
    elapsedSeconds: 372,
    updatedAt: "Today",
    startedAt: "2026-11-27",
    completedAt: "2026-11-27",
    emotion: "anxious",
    metrics: {
      overallPct: 88,
      historyCompletenessPct: 86,
      rapportEmpathyPct: 91,
      questionStructurePct: 84,
      redFlagRecognitionPct: 94,
      nextStepManagementPct: 85,
    },
    messages: [
      {
        id: "f1",
        speaker: "patient",
        text: "Look, doc, my wife dragged me in here over nothing. It's just a little tightness in my chest—probably that greasy breakfast sandwich.",
      },
      {
        id: "f2",
        speaker: "doctor",
        text: "Does the tightness spread to your arm or jaw, and do you smoke or take blood pressure medication?",
      },
      {
        id: "f3",
        speaker: "patient",
        text: "Alright, I still smoke about a pack a day, and my left shoulder ached a bit earlier when I broke out in a cold sweat.",
      },
      {
        id: "f4",
        speaker: "doctor",
        text: "Thank you for telling me. We are going to get an immediate ECG and blood tests to check your heart safely.",
      },
    ],
  },
  {
    id: "seed-arthur-completed",
    roleId: "cardiologist",
    roleName: "Cardiologist",
    patientName: "Arthur Pendelton",
    patientMeta: "71y · Retired professor",
    difficulty: 6,
    status: "completed",
    elapsedSeconds: 348,
    updatedAt: "Yesterday",
    startedAt: "2026-11-26",
    completedAt: "2026-11-26",
    emotion: "cooperative",
    metrics: {
      overallPct: 82,
      historyCompletenessPct: 80,
      rapportEmpathyPct: 87,
      questionStructurePct: 81,
      redFlagRecognitionPct: 84,
      nextStepManagementPct: 78,
    },
    messages: [
      {
        id: "a1",
        speaker: "patient",
        text: "Good afternoon. I've been experiencing a curious fluttering in my chest for two weeks—I suspect barometric shifts affecting my vagal tone.",
      },
      {
        id: "a2",
        speaker: "doctor",
        text: "Do you feel lightheaded during those episodes, and how much coffee or wine do you typically have?",
      },
      {
        id: "a3",
        speaker: "patient",
        text: "Yesterday I nearly fainted standing up, and I suppose book club on weekends involves most of a bottle of Cabernet.",
      },
    ],
  },
  {
    id: "seed-clara-completed",
    roleId: "psychiatrist",
    roleName: "Psychiatrist",
    patientName: "Clara Hoffmann",
    patientMeta: "29y · Architect",
    difficulty: 5,
    status: "completed",
    elapsedSeconds: 295,
    updatedAt: "2d ago",
    startedAt: "2026-11-24",
    completedAt: "2026-11-25",
    emotion: "relieved",
    metrics: {
      overallPct: 91,
      historyCompletenessPct: 89,
      rapportEmpathyPct: 95,
      questionStructurePct: 90,
      redFlagRecognitionPct: 88,
      nextStepManagementPct: 92,
    },
    messages: [
      {
        id: "c1",
        speaker: "patient",
        text: "Thanks for making time. I haven't slept more than three or four hours a night for months—my head just won't switch off.",
      },
      {
        id: "c2",
        speaker: "doctor",
        text: "That sounds exhausting. What tends to go through your mind at night, and how has this affected your energy or mood during the day?",
      },
      {
        id: "c3",
        speaker: "patient",
        text: "Mostly deadlines and fear of falling behind. I feel drained all afternoon, though I've still been forcing myself to go to work.",
      },
    ],
  },
];

let cachedSessions: StoredChatSession[] | null = null;

function withCurrentStreakSeeds(
  sessions: StoredChatSession[]
): StoredChatSession[] {
  const offsetMap: Record<string, { started: number; completed?: number }> = {
    "seed-marcus-in-progress": { started: 0 },
    "seed-lukas-in-progress": { started: 1 },
    "seed-frank-completed": { started: 0, completed: 0 },
    "seed-arthur-completed": { started: 1, completed: 1 },
    "seed-clara-completed": { started: 3, completed: 2 },
  };
  return sessions.map((s) => {
    const entry = offsetMap[s.id];
    if (!entry) return s;
    return {
      ...s,
      startedAt: recentIsoDate(entry.started),
      ...(typeof entry.completed === "number"
        ? { completedAt: recentIsoDate(entry.completed) }
        : {}),
    };
  });
}

function readFromStorage(): StoredChatSession[] {
  if (typeof window === "undefined") {
    return DEFAULT_CHAT_SESSIONS;
  }
  if (cachedSessions) {
    return cachedSessions;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      cachedSessions = withCurrentStreakSeeds(DEFAULT_CHAT_SESSIONS);
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(cachedSessions)
      );
      return cachedSessions;
    }
    const parsed = JSON.parse(raw) as StoredChatSession[];
    if (Array.isArray(parsed)) {
      cachedSessions = parsed;
      return cachedSessions;
    }
  } catch {
    // Fall back to default sessions
  }
  cachedSessions = withCurrentStreakSeeds(DEFAULT_CHAT_SESSIONS);
  return cachedSessions;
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
  };
}

function writeToStorage(sessions: StoredChatSession[]): void {
  cachedSessions = sessions;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
  } catch {
    // If localStorage quota is exceeded, strip heavy patientCase snapshots from completed sessions and retry
    try {
      const trimmed = sessions.map((s) =>
        s.status === "completed" && s.patientCase
          ? { ...s, patientCase: undefined }
          : s
      );
      cachedSessions = trimmed;
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      // Ignore storage errors
    }
  }
  window.dispatchEvent(new Event(SESSIONS_EVENT));
}

export function subscribeChatSessions(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handleStorage = () => {
    cachedSessions = null;
    callback();
  };
  window.addEventListener(SESSIONS_EVENT, callback);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(SESSIONS_EVENT, callback);
    window.removeEventListener("storage", handleStorage);
  };
}

export function getChatSessionsSnapshot(): StoredChatSession[] {
  return readFromStorage();
}

export function getChatSessionsServerSnapshot(): StoredChatSession[] {
  return DEFAULT_CHAT_SESSIONS;
}

export function getChatSessionById(
  id: string
): StoredChatSession | undefined {
  const found = readFromStorage().find((s) => s.id === id);
  return found ? cloneSession(found) : undefined;
}

export function upsertChatSession(session: StoredChatSession): void {
  const cloned = cloneSession(session);
  const current = readFromStorage();
  const idx = current.findIndex((s) => s.id === cloned.id);
  const next =
    idx >= 0
      ? [cloned, ...current.filter((s) => s.id !== cloned.id)]
      : [cloned, ...current];
  writeToStorage(next);
}

export function deleteChatSession(id: string): void {
  const current = readFromStorage();
  const next = current.filter((s) => s.id !== id);
  writeToStorage(next);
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
  const current = readFromStorage();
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
  });

  const next = [reset, ...current.filter((s) => s.id !== id)];
  writeToStorage(next);
  return cloneSession(reset);
}
