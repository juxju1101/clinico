import type { ChatBubbleItem } from "@/components/ui/ChatTranscript";
import type { EmotionState } from "@/types/patient";

export type ChatSessionStatus = "in_progress" | "completed";

export interface StoredChatSession {
  id: string;
  roleId: string;
  roleName: string;
  patientName: string;
  patientMeta: string;
  difficulty: number;
  status: ChatSessionStatus;
  elapsedSeconds: number;
  updatedAt: string;
  emotion: EmotionState;
  messages: ChatBubbleItem[];
}

const STORAGE_KEY = "avelios-chat-sessions-v1";
const SESSIONS_EVENT = "avelios-chat-sessions-change";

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
    updatedAt: "Yesterday",
    emotion: "anxious",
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
    updatedAt: "2d ago",
    emotion: "cooperative",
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
];

let cachedSessions: StoredChatSession[] | null = null;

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
      cachedSessions = DEFAULT_CHAT_SESSIONS;
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(DEFAULT_CHAT_SESSIONS)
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
  cachedSessions = DEFAULT_CHAT_SESSIONS;
  return cachedSessions;
}

function writeToStorage(sessions: StoredChatSession[]): void {
  cachedSessions = sessions;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
  } catch {
    // Ignore storage errors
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
  return readFromStorage().find((s) => s.id === id);
}

export function upsertChatSession(session: StoredChatSession): void {
  const current = readFromStorage();
  const idx = current.findIndex((s) => s.id === session.id);
  const next =
    idx >= 0
      ? [session, ...current.filter((s) => s.id !== session.id)]
      : [session, ...current];
  writeToStorage(next);
}
