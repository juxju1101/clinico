import {
  PRACTITIONER_ROLES,
  type PractitionerRole,
} from "./clinical-presets";
import type {
  SessionPerformanceMetrics,
  StoredChatSession,
} from "./chat-sessions";

export interface SkillAverageItem {
  key: keyof Omit<SessionPerformanceMetrics, "overallPct">;
  label: string;
  percentage: number;
}

export interface SpecialtyStatItem {
  role: PractitionerRole;
  completedCount: number;
  averagePct: number;
}

export interface DayActivityItem {
  isoDate: string;
  shortLabel: string;
  active: boolean;
}

export interface ProfileStatsOverview {
  totalSessions: number;
  completedCount: number;
  inProgressCount: number;
  completionRatePct: number;
  overallScorePct: number;
  totalMinutes: number;
  currentStreakDays: number;
  longestStreakDays: number;
  nextMilestoneDays: number;
  streakGoalPct: number;
  weeklyActivity: DayActivityItem[];
  skillAverages: SkillAverageItem[];
  specialtyStats: SpecialtyStatItem[];
  completedSessions: Array<
    StoredChatSession & { resolvedMetrics: SessionPerformanceMetrics }
  >;
}

const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export interface PerformanceTier {
  label: string;
  subtitle: string;
  tone: "primary" | "secondary";
}

export function getPerformanceTier(overallPct: number): PerformanceTier {
  if (overallPct >= 90) {
    return {
      label: "Perfect",
      subtitle:
        "Outstanding clinical reasoning, empathy, and diagnostic structure.",
      tone: "primary",
    };
  }
  if (overallPct >= 75) {
    return {
      label: "Well Done",
      subtitle:
        "Strong consultation flow with clear history-taking and patient rapport.",
      tone: "primary",
    };
  }
  if (overallPct >= 55) {
    return {
      label: "Good Progress",
      subtitle:
        "Solid foundation — explore red flags and follow-up depth even further.",
      tone: "secondary",
    };
  }
  return {
    label: "Needs Practice",
    subtitle:
      "Try asking more open clinical questions and checking red flags before closing.",
    tone: "secondary",
  };
}

function clampPct(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

/**
 * Computes deterministic clinical performance percentages for a session
 * when explicit evaluation percentages are not already stored.
 */
export function resolveSessionMetrics(
  session: StoredChatSession
): SessionPerformanceMetrics {
  if (session.metrics) {
    return session.metrics;
  }

  const doctorTurns = session.messages.filter(
    (m) => m.speaker === "doctor"
  ).length;
  const totalChars = session.messages
    .filter((m) => m.speaker === "doctor")
    .reduce((acc, m) => acc + m.text.length, 0);
  const hasQuestionMarks = session.messages.filter(
    (m) => m.speaker === "doctor" && m.text.includes("?")
  ).length;

  const safeElapsedSeconds =
    typeof session.elapsedSeconds === "number" &&
    Number.isFinite(session.elapsedSeconds) &&
    session.elapsedSeconds >= 0
      ? session.elapsedSeconds
      : 0;
  const safeDifficulty =
    typeof session.difficulty === "number" &&
    Number.isFinite(session.difficulty)
      ? Math.max(1, Math.min(10, session.difficulty))
      : 5;

  const turnFactor = Math.min(28, doctorTurns * 6);
  const depthFactor = Math.min(14, Math.round(totalChars / 45));
  const questionFactor = Math.min(10, hasQuestionMarks * 3);
  const durationFactor = Math.min(10, Math.round(safeElapsedSeconds / 45));
  const difficultyBonus = Math.min(8, Math.round(safeDifficulty * 0.8));

  const hasFactSheet =
    typeof session.factsTotalCount === "number" && session.factsTotalCount > 0;
  const factCoveragePct = hasFactSheet
    ? ((session.revealedFactIds?.length ?? 0) / session.factsTotalCount!) * 100
    : null;
  const criticalCoveragePct =
    typeof session.criticalFactsTotalCount === "number" &&
    session.criticalFactsTotalCount > 0
      ? ((session.revealedCriticalFactsCount ?? 0) /
          session.criticalFactsTotalCount) *
        100
      : factCoveragePct;

  const base = 44 + turnFactor + depthFactor + difficultyBonus;

  const historyCompletenessPct =
    factCoveragePct !== null
      ? clampPct(factCoveragePct * 0.7 + (base + questionFactor * 0.6) * 0.3)
      : clampPct(base + questionFactor * 0.6);
  const rapportEmpathyPct = clampPct(base + 5 + Math.min(6, doctorTurns * 2));
  const questionStructurePct = clampPct(base - 2 + questionFactor);
  const redFlagRecognitionPct =
    criticalCoveragePct !== null
      ? clampPct(criticalCoveragePct * 0.65 + (base + durationFactor * 0.7) * 0.35)
      : clampPct(base + durationFactor * 0.7);
  const nextStepManagementPct = clampPct(base - 3 + durationFactor);

  const overallPct = clampPct(
    (historyCompletenessPct +
      rapportEmpathyPct +
      questionStructurePct +
      redFlagRecognitionPct +
      nextStepManagementPct) /
      5
  );

  return {
    overallPct,
    historyCompletenessPct,
    rapportEmpathyPct,
    questionStructurePct,
    redFlagRecognitionPct,
    nextStepManagementPct,
  };
}

function addDays(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function computeStreaks(
  activeDates: Set<string>,
  referenceIsoDate: string
): { current: number; longest: number } {
  if (activeDates.size === 0) {
    return { current: 0, longest: 0 };
  }

  // Current streak counts consecutive days ending today or yesterday
  let current = 0;
  let cursor = activeDates.has(referenceIsoDate)
    ? referenceIsoDate
    : addDays(referenceIsoDate, -1);

  while (activeDates.has(cursor)) {
    current += 1;
    cursor = addDays(cursor, -1);
  }

  // Longest streak across all recorded dates
  const sorted = Array.from(activeDates).sort();
  let longest = 0;
  let run = 0;
  let prev: string | null = null;

  for (const dateStr of sorted) {
    if (prev && addDays(prev, 1) === dateStr) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longest) longest = run;
    prev = dateStr;
  }

  return { current, longest: Math.max(longest, current) };
}

export function computeProfileStats(
  sessions: StoredChatSession[],
  referenceIsoDate: string
): ProfileStatsOverview {
  const completedRaw = sessions.filter((s) => s.status === "completed");
  const inProgressCount = sessions.filter(
    (s) => s.status === "in_progress"
  ).length;
  const totalSessions = sessions.length;
  const completedCount = completedRaw.length;
  const completionRatePct =
    totalSessions > 0 ? clampPct((completedCount / totalSessions) * 100) : 0;

  const completedSessions = completedRaw.map((session) => ({
    ...session,
    resolvedMetrics: resolveSessionMetrics(session),
  }));

  const avg = (getter: (m: SessionPerformanceMetrics) => number) =>
    completedSessions.length > 0
      ? clampPct(
          completedSessions.reduce(
            (sum, s) => sum + getter(s.resolvedMetrics),
            0
          ) / completedSessions.length
        )
      : 0;

  const overallScorePct = avg((m) => m.overallPct);

  const skillAverages: SkillAverageItem[] = [
    {
      key: "historyCompletenessPct",
      label: "History Completeness",
      percentage: avg((m) => m.historyCompletenessPct),
    },
    {
      key: "rapportEmpathyPct",
      label: "Rapport & Empathy",
      percentage: avg((m) => m.rapportEmpathyPct),
    },
    {
      key: "questionStructurePct",
      label: "Question Structure",
      percentage: avg((m) => m.questionStructurePct),
    },
    {
      key: "redFlagRecognitionPct",
      label: "Red Flag Recognition",
      percentage: avg((m) => m.redFlagRecognitionPct),
    },
    {
      key: "nextStepManagementPct",
      label: "Next-Step Management",
      percentage: avg((m) => m.nextStepManagementPct),
    },
  ];

  const totalSeconds = sessions.reduce(
    (acc, s) =>
      acc +
      (typeof s.elapsedSeconds === "number" &&
      Number.isFinite(s.elapsedSeconds) &&
      s.elapsedSeconds > 0
        ? s.elapsedSeconds
        : 0),
    0
  );
  const totalMinutes =
    totalSeconds > 0 ? Math.max(1, Math.round(totalSeconds / 60)) : 0;

  const activeDates = new Set<string>();
  for (const s of completedRaw) {
    if (s.completedAt) activeDates.add(s.completedAt);
  }

  const { current: currentStreakDays, longest: longestStreakDays } =
    computeStreaks(activeDates, referenceIsoDate);

  const nextMilestoneDays =
    currentStreakDays < 7 ? 7 : currentStreakDays < 14 ? 14 : 30;
  const streakGoalPct = clampPct(
    (currentStreakDays / nextMilestoneDays) * 100
  );

  const weeklyActivity: DayActivityItem[] = Array.from(
    { length: 7 },
    (_, index) => {
      const offset = index - 6;
      const isoDate = addDays(referenceIsoDate, offset);
      const [y, m, d] = isoDate.split("-").map(Number);
      const dayIndex = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      return {
        isoDate,
        shortLabel: DAY_LABELS[dayIndex],
        active: activeDates.has(isoDate),
      };
    }
  );

  const specialtyStats: SpecialtyStatItem[] = PRACTITIONER_ROLES.map((role) => {
    const matches = completedSessions.filter((s) => s.roleId === role.id);
    const avgPct =
      matches.length > 0
        ? clampPct(
            matches.reduce((acc, s) => acc + s.resolvedMetrics.overallPct, 0) /
              matches.length
          )
        : 0;
    return {
      role,
      completedCount: matches.length,
      averagePct: avgPct,
    };
  });

  return {
    totalSessions,
    completedCount,
    inProgressCount,
    completionRatePct,
    overallScorePct,
    totalMinutes,
    currentStreakDays,
    longestStreakDays,
    nextMilestoneDays,
    streakGoalPct,
    weeklyActivity,
    skillAverages,
    specialtyStats,
    completedSessions,
  };
}
