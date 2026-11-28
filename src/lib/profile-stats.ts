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

export interface AggregatedStrengthItem {
  skill: string;
  count: number;
  latestEvidence?: string;
}

export interface AggregatedFocusAreaItem {
  skill: string;
  count: number;
  recommendation?: string;
  priority?: "high" | "medium" | "low";
}

export interface ProfileStatsOverview {
  totalSessions: number;
  completedCount: number;
  inProgressCount: number;
  completionRatePct: number;
  overallScorePct: number;
  redFlagDetectionRatePct: number;
  evaluatedCount: number;
  totalMinutes: number;
  currentStreakDays: number;
  longestStreakDays: number;
  nextMilestoneDays: number;
  streakGoalPct: number;
  weeklyActivity: DayActivityItem[];
  skillAverages: SkillAverageItem[];
  specialtyStats: SpecialtyStatItem[];
  topStrengths: AggregatedStrengthItem[];
  topFocusAreas: AggregatedFocusAreaItem[];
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
  if (session.evaluation) {
    const { overallScore, domainScores } = session.evaluation;
    return {
      overallPct: clampPct(overallScore),
      historyCompletenessPct: clampPct(domainScores.historyTaking),
      rapportEmpathyPct: clampPct(domainScores.communication),
      questionStructurePct: clampPct(
        (domainScores.historyTaking + domainScores.clinicalReasoning) / 2
      ),
      redFlagRecognitionPct: clampPct(domainScores.redFlagScreening),
      nextStepManagementPct: clampPct(domainScores.clinicalReasoning),
    };
  }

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

function normalizeSkillKey(skill: string): string {
  return skill.trim().toLowerCase().replace(/\s+/g, " ");
}

const PRIORITY_RANK: Record<"high" | "medium" | "low", number> = {
  high: 3,
  medium: 2,
  low: 1,
};

function computeRedFlagDetectionRate(
  completedSessions: Array<
    StoredChatSession & { resolvedMetrics: SessionPerformanceMetrics }
  >
): number {
  if (completedSessions.length === 0) return 0;

  let elicitedSum = 0;
  let totalSum = 0;

  for (const session of completedSessions) {
    const fc = session.evaluation?.factCoverage;
    if (fc && fc.redFlagsTotal > 0) {
      elicitedSum += Math.min(fc.redFlagsElicited, fc.redFlagsTotal);
      totalSum += fc.redFlagsTotal;
    } else if (
      typeof session.criticalFactsTotalCount === "number" &&
      session.criticalFactsTotalCount > 0
    ) {
      elicitedSum += Math.min(
        session.revealedCriticalFactsCount ?? 0,
        session.criticalFactsTotalCount
      );
      totalSum += session.criticalFactsTotalCount;
    }
  }

  if (totalSum > 0) {
    return clampPct((elicitedSum / totalSum) * 100);
  }

  return clampPct(
    completedSessions.reduce(
      (sum, s) =>
        sum +
        (s.evaluation?.domainScores.redFlagScreening ??
          s.resolvedMetrics.redFlagRecognitionPct),
      0
    ) / completedSessions.length
  );
}

function aggregateStrengths(
  completedSessions: StoredChatSession[]
): AggregatedStrengthItem[] {
  const map = new Map<
    string,
    { skill: string; count: number; latestEvidence?: string }
  >();

  for (const session of completedSessions) {
    if (session.evaluation?.skillsDemonstrated.length) {
      for (const item of session.evaluation.skillsDemonstrated) {
        const key = normalizeSkillKey(item.skill);
        if (!key) continue;
        const existing = map.get(key);
        if (existing) {
          existing.count += 1;
          if (!existing.latestEvidence && item.evidence) {
            existing.latestEvidence = item.evidence;
          }
        } else {
          map.set(key, {
            skill: item.skill.trim(),
            count: 1,
            latestEvidence: item.evidence,
          });
        }
      }
    } else if (session.strengths?.length) {
      for (const label of session.strengths) {
        const key = normalizeSkillKey(label);
        if (!key) continue;
        const existing = map.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          map.set(key, { skill: label.trim(), count: 1 });
        }
      }
    }
  }

  return Array.from(map.values())
    .sort((a, b) => b.count - a.count || a.skill.localeCompare(b.skill))
    .slice(0, 6);
}

function aggregateFocusAreas(
  completedSessions: StoredChatSession[]
): AggregatedFocusAreaItem[] {
  const map = new Map<
    string,
    {
      skill: string;
      count: number;
      recommendation?: string;
      priority?: "high" | "medium" | "low";
    }
  >();

  for (const session of completedSessions) {
    if (session.evaluation?.skillsToWorkOn.length) {
      for (const item of session.evaluation.skillsToWorkOn) {
        const key = normalizeSkillKey(item.skill);
        if (!key) continue;
        const existing = map.get(key);
        if (existing) {
          existing.count += 1;
          if (!existing.recommendation && item.recommendation) {
            existing.recommendation = item.recommendation;
          }
          if (
            item.priority &&
            (!existing.priority ||
              PRIORITY_RANK[item.priority] > PRIORITY_RANK[existing.priority])
          ) {
            existing.priority = item.priority;
          }
        } else {
          map.set(key, {
            skill: item.skill.trim(),
            count: 1,
            recommendation: item.recommendation,
            priority: item.priority,
          });
        }
      }
    } else if (session.improvements?.length) {
      for (const label of session.improvements) {
        const key = normalizeSkillKey(label);
        if (!key) continue;
        const existing = map.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          map.set(key, { skill: label.trim(), count: 1 });
        }
      }
    }
  }

  return Array.from(map.values())
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      const aRank = a.priority ? PRIORITY_RANK[a.priority] : 0;
      const bRank = b.priority ? PRIORITY_RANK[b.priority] : 0;
      if (bRank !== aRank) return bRank - aRank;
      return a.skill.localeCompare(b.skill);
    })
    .slice(0, 6);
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
  const evaluatedCount = completedRaw.filter((s) => Boolean(s.evaluation)).length;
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
  const redFlagDetectionRatePct = computeRedFlagDetectionRate(completedSessions);
  const topStrengths = aggregateStrengths(completedRaw);
  const topFocusAreas = aggregateFocusAreas(completedRaw);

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
    redFlagDetectionRatePct,
    evaluatedCount,
    totalMinutes,
    currentStreakDays,
    longestStreakDays,
    nextMilestoneDays,
    streakGoalPct,
    weeklyActivity,
    skillAverages,
    specialtyStats,
    topStrengths,
    topFocusAreas,
    completedSessions,
  };
}
