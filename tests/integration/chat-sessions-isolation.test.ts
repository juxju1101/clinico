import assert from "node:assert/strict";
import test from "node:test";
import {
  getChatSessionById,
  isUnfinishedSessionStatus,
  upsertChatSession,
  type StoredChatSession,
} from "@/lib/chat-sessions";
import type { LoadedProductionCase } from "@/lib/patient-engine-server";
import { listProductionCases } from "@/lib/patient-engine-server";
import { computeProfileStats, resolveSessionMetrics } from "@/lib/profile-stats";
import {
  clearActivePatientCase,
  readActivePatientCase,
  saveActivePatientCase,
} from "@/lib/patient-engine-client";

function makeLoadedCase(
  key: string,
  personalityId: string,
  patientName: string
): LoadedProductionCase {
  return {
    key,
    label: `${patientName} Case`,
    department: "ER",
    caseId: `case-${key}`,
    personalityId,
    personalityLabel: personalityId,
    intervieweeRelationship: "self",
    difficulty: 6,
    openingLine: `Hello, I am ${patientName}.`,
    facts: [
      {
        id: `${key}-fact-1`,
        category: "hpi",
        label: "Symptom onset",
        detail: "Started 2 days ago",
        isCritical: true,
        points: 10,
        disclosure: {
          condition: "when_asked",
        },
      },
    ],
    chart: {
      recordId: `REC-${key}`,
      ageSex: "45 yrs · Female",
      setting: "ER",
      chiefComplaint: "Chest tightness",
      vitals: {
        bp: "130/80 mmHg",
        hr: "88 bpm",
        rr: "18 /min",
        temp: "36.8 °C",
        spo2: "98 %",
      },
      allergies: "NKDA",
      priorHistory: [],
      medicationsOnFile: [],
      triageNote: "Alert",
    },
    presentation: {
      avatar: {
        supported: false,
        reason: "test",
      },
      voice: {
        geminiVoice: "Aoede",
        openAIVoice: "shimmer",
        reason: "test",
      },
      emotion: {
        baseline: "calm",
        avatarMood: "neutral",
        intensity: 0.5,
      },
    } as unknown as LoadedProductionCase["presentation"],
    payload: {
      systemPrompt: `You are ${patientName}.`,
      difficultyLevel: 6,
      caseId: `case-${key}`,
      patientMeta: {
        name: patientName,
        age: 45,
        sex: "F",
        department: "Emergency Physician",
        chiefComplaint: "Chest tightness",
      },
      speakerMeta: {
        name: patientName,
        age: 45,
        sex: "F",
        relationship: "self",
        voiceName: "Aoede",
        baselineEmotion: "calm",
        emotionalBaseline: "neutral",
        voiceProfile: {
          profile: {
            timbre: "medium",
            speakingRate: 1,
            locale: "en-US",
            ageImpression: "adult",
          },
          emotionalExpression: {
            intensity: 0.4,
          },
        },
      },
    },
  };
}

function installMockWindow() {
  const store = new Map<string, string>();
  const mockWindow = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
    dispatchEvent: () => true,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  (globalThis as unknown as { window: typeof mockWindow }).window = mockWindow;
  return () => {
    delete (globalThis as unknown as { window?: unknown }).window;
  };
}

test("per-session isolation preserves independent patientCase, messages, and revealedFactIds", () => {
  const restore = installMockWindow();
  try {
    const caseA = makeLoadedCase("case-a", "anxious", "Alice");
    const caseB = makeLoadedCase("case-b", "guarded", "Bob");

    const sessionA: StoredChatSession = {
      id: "session-a",
      roleId: "emergency-physician",
      roleName: "Emergency Physician",
      patientName: "Alice",
      patientMeta: "45y · F",
      difficulty: 6,
      status: "in_progress",
      elapsedSeconds: 45,
      updatedAt: "Just now",
      emotion: "anxious",
      messages: [
        { id: "a1", speaker: "patient", text: "Hello, I am Alice." },
        { id: "a2", speaker: "doctor", text: "When did it start?" },
      ],
      caseKey: caseA.key,
      caseId: caseA.caseId,
      personalityId: caseA.personalityId,
      patientCase: caseA,
      revealedFactIds: ["case-a-fact-1"],
    };

    const sessionB: StoredChatSession = {
      id: "session-b",
      roleId: "cardiologist",
      roleName: "Cardiologist",
      patientName: "Bob",
      patientMeta: "60y · M",
      difficulty: 8,
      status: "active",
      elapsedSeconds: 12,
      updatedAt: "Just now",
      emotion: "defensive",
      messages: [{ id: "b1", speaker: "patient", text: "Hello, I am Bob." }],
      caseKey: caseB.key,
      caseId: caseB.caseId,
      personalityId: caseB.personalityId,
      patientCase: caseB,
      revealedFactIds: [],
    };

    upsertChatSession(sessionA);
    upsertChatSession(sessionB);

    // Mutate input objects after upsert to verify cloning
    sessionA.messages.push({ id: "leak", speaker: "doctor", text: "LEAK" });
    sessionA.revealedFactIds?.push("leaked-fact");

    const loadedA = getChatSessionById("session-a");
    const loadedB = getChatSessionById("session-b");

    assert.ok(loadedA);
    assert.ok(loadedB);
    assert.equal(loadedA.messages.length, 2);
    assert.deepEqual(loadedA.revealedFactIds, ["case-a-fact-1"]);
    assert.equal(loadedA.patientCase?.key, "case-a");
    assert.equal(loadedA.patientCase?.personalityId, "anxious");

    assert.equal(loadedB.messages.length, 1);
    assert.deepEqual(loadedB.revealedFactIds, []);
    assert.equal(loadedB.patientCase?.key, "case-b");
    assert.equal(loadedB.patientCase?.personalityId, "guarded");

    assert.equal(isUnfinishedSessionStatus("in_progress"), true);
    assert.equal(isUnfinishedSessionStatus("active"), true);
    assert.equal(isUnfinishedSessionStatus("completed"), false);
  } finally {
    restore();
  }
});

test("readActivePatientCase enforces matching caseKey and personalityId", () => {
  const restore = installMockWindow();
  try {
    const caseA = makeLoadedCase("case-a", "anxious", "Alice");
    saveActivePatientCase(caseA);

    assert.equal(readActivePatientCase(null, null), null);
    assert.equal(readActivePatientCase("case-b", "anxious"), null);
    assert.equal(readActivePatientCase("case-a", "guarded"), null);
    assert.equal(readActivePatientCase("case-a", "anxious")?.key, "case-a");

    clearActivePatientCase();
    assert.equal(readActivePatientCase("case-a", "anxious"), null);
  } finally {
    restore();
  }
});

test("computeProfileStats returns finite zeroed metrics for empty sessions", () => {
  const stats = computeProfileStats([], "2026-11-28");
  assert.equal(stats.totalSessions, 0);
  assert.equal(stats.completedCount, 0);
  assert.equal(stats.inProgressCount, 0);
  assert.equal(stats.overallScorePct, 0);
  assert.equal(stats.completionRatePct, 0);
  assert.equal(stats.totalMinutes, 0);
  assert.equal(stats.streakGoalPct, 0);
  assert.ok(stats.skillAverages.every((s) => s.percentage === 0 && Number.isFinite(s.percentage)));
  assert.ok(stats.specialtyStats.every((s) => s.averagePct === 0 && s.completedCount === 0));
});

test("resolveSessionMetrics guards against non-finite elapsedSeconds and difficulty", () => {
  const baseSession: StoredChatSession = {
    id: "nan-guard-1",
    roleId: "family-doctor",
    roleName: "Family Doctor",
    patientName: "Test Patient",
    patientMeta: "40y · male",
    difficulty: Number.NaN,
    status: "completed",
    elapsedSeconds: Number.NaN,
    updatedAt: "Just now",
    startedAt: "2026-11-28",
    emotion: "neutral",
    messages: [{ id: "m1", speaker: "doctor", text: "What brings you in today?" }],
  };

  const metricsNaN = resolveSessionMetrics(baseSession);
  const metricsNeg = resolveSessionMetrics({ ...baseSession, elapsedSeconds: -5 });

  for (const metrics of [metricsNaN, metricsNeg]) {
    for (const val of Object.values(metrics)) {
      assert.ok(Number.isFinite(val), `Expected finite metric, got ${val}`);
      assert.ok(val >= 0 && val <= 100, `Expected metric in 0..100, got ${val}`);
    }
  }
});

test("listProductionCases returns valid production cases without reading test fixtures", () => {
  const cases = listProductionCases();
  assert.ok(cases.length > 0, "Expected at least one production case");
  for (const c of cases) {
    assert.ok(c.key && c.label && c.department);
  }
});
