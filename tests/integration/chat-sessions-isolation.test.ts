import assert from "node:assert/strict";
import test from "node:test";
import {
  deleteChatSession,
  getChatSessionById,
  getChatSessionsSnapshot,
  isUnfinishedSessionStatus,
  resetChatSession,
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
        voiceName: "Aoede",
        gemini: "Aoede",
        fit: "matched",
        notes: [],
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
  const localStore = new Map<string, string>();
  const sessionStore = new Map<string, string>();
  const makeStorage = (store: Map<string, string>) => ({
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  });
  const mockWindow = {
    localStorage: makeStorage(localStore),
    sessionStorage: makeStorage(sessionStore),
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

test("resetChatSession preserves case metadata while clearing conversation, timer, facts, and metrics", () => {
  const restore = installMockWindow();
  try {
    const caseR = makeLoadedCase("case-reset", "anxious", "Elena");
    const completedSession: StoredChatSession = {
      id: "session-reset-1",
      roleId: "emergency-physician",
      roleName: "Emergency Physician",
      patientName: "Elena",
      patientMeta: "45y · F",
      difficulty: 6,
      status: "completed",
      elapsedSeconds: 245,
      updatedAt: "Yesterday",
      startedAt: "2026-11-20",
      completedAt: "2026-11-20",
      emotion: "distressed",
      messages: [
        { id: "e1", speaker: "patient", text: "Hello, I am Elena." },
        { id: "e2", speaker: "doctor", text: "What brings you in?" },
        { id: "e3", speaker: "patient", text: "Severe chest tightness." },
      ],
      metrics: {
        overallPct: 85,
        historyCompletenessPct: 80,
        rapportEmpathyPct: 90,
        questionStructurePct: 84,
        redFlagRecognitionPct: 88,
        nextStepManagementPct: 83,
      },
      caseKey: caseR.key,
      caseId: caseR.caseId,
      personalityId: caseR.personalityId,
      patientCase: caseR,
      revealedFactIds: ["case-reset-fact-1"],
      factsTotalCount: 1,
      criticalFactsTotalCount: 1,
      revealedCriticalFactsCount: 1,
      avgLatencyMs: 320,
      evaluationSummary: "Good job",
      strengths: ["Empathy"],
      improvements: ["Ask more about radiation"],
      missedCriticalFacts: [],
    };

    upsertChatSession(completedSession);
    const reset = resetChatSession("session-reset-1");

    assert.ok(reset);
    assert.equal(reset.id, "session-reset-1");
    assert.equal(reset.caseKey, caseR.key);
    assert.equal(reset.caseId, caseR.caseId);
    assert.equal(reset.personalityId, caseR.personalityId);
    assert.equal(reset.roleId, "emergency-physician");
    assert.equal(reset.roleName, "Emergency Physician");
    assert.equal(reset.difficulty, 6);
    assert.equal(reset.patientName, "Elena");
    assert.equal(reset.patientMeta, "45y · F");
    assert.equal(reset.patientCase?.key, caseR.key);

    assert.equal(reset.status, "in_progress");
    assert.equal(reset.elapsedSeconds, 0);
    assert.equal(reset.updatedAt, "Just now");
    assert.equal(reset.startedAt, new Date().toISOString().slice(0, 10));
    assert.deepEqual(reset.revealedFactIds, []);
    assert.equal(reset.revealedCriticalFactsCount, 0);
    assert.equal(reset.criticalFactsTotalCount, 1);
    assert.equal(reset.completedAt, undefined);
    assert.equal(reset.metrics, undefined);
    assert.equal(reset.evaluationSummary, undefined);
    assert.equal(reset.strengths, undefined);
    assert.equal(reset.improvements, undefined);
    assert.equal(reset.missedCriticalFacts, undefined);
    assert.equal(reset.avgLatencyMs, undefined);
    assert.equal(reset.emotion, "neutral");
    assert.deepEqual(reset.messages, [
      { id: "opening-line", speaker: "patient", text: "Hello, I am Elena." },
    ]);

    const reloaded = getChatSessionById("session-reset-1");
    assert.ok(reloaded);
    assert.equal(reloaded.status, "in_progress");
    assert.equal(reloaded.elapsedSeconds, 0);
    assert.equal(reloaded.messages.length, 1);
    assert.equal(reloaded.metrics, undefined);

    assert.equal(resetChatSession("non-existent-id"), undefined);
  } finally {
    restore();
  }
});

test("deleteChatSession removes sessions and does not re-seed defaults when 0 remain", () => {
  const restore = installMockWindow();
  try {
    upsertChatSession({
      id: "session-del-1",
      roleId: "family-doctor",
      roleName: "Family Doctor",
      patientName: "Del One",
      patientMeta: "30y · M",
      difficulty: 4,
      status: "in_progress",
      elapsedSeconds: 10,
      updatedAt: "Just now",
      emotion: "neutral",
      messages: [{ id: "d1", speaker: "patient", text: "Hi" }],
    });
    upsertChatSession({
      id: "session-del-2",
      roleId: "cardiologist",
      roleName: "Cardiologist",
      patientName: "Del Two",
      patientMeta: "50y · F",
      difficulty: 7,
      status: "completed",
      elapsedSeconds: 120,
      updatedAt: "Today",
      emotion: "anxious",
      messages: [{ id: "d2", speaker: "patient", text: "Hello" }],
    });

    deleteChatSession("session-del-1");
    assert.equal(getChatSessionById("session-del-1"), undefined);
    assert.ok(getChatSessionById("session-del-2"));

    for (const s of [...getChatSessionsSnapshot()]) {
      deleteChatSession(s.id);
    }

    assert.deepEqual(getChatSessionsSnapshot(), []);
    assert.equal(
      (
        globalThis.window as unknown as {
          sessionStorage: { getItem: (k: string) => string | null };
        }
      ).sessionStorage.getItem("avelios-guest-sessions-v1"),
      "[]"
    );
  } finally {
    restore();
  }
});
