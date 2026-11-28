"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  getChatSessionById,
  getChatSessionsServerSnapshot,
  getChatSessionsSnapshot,
  subscribeChatSessions,
  upsertChatSession,
  type SessionPerformanceMetrics,
  type StoredChatSession,
} from "@/lib/chat-sessions";
import {
  getPerformanceTier,
  resolveSessionMetrics,
} from "@/lib/profile-stats";
import type {
  FactCoverage,
  SessionEvaluationResult,
} from "@/lib/session-evaluation";
import type { FactItem } from "@/types/patient";

/**
 * Resolves the canonical set of discovered anamnesis fact IDs so the Fact sheet
 * tab and FactSheetPanel always match the semantic evaluation's Fact Coverage.
 */
export function resolveDiscoveredFactIds(
  anamnesisFacts: FactItem[],
  factCoverage?: FactCoverage | null,
  storedRevealedFactIds?: string[]
): string[] {
  if (anamnesisFacts.length === 0) return [];
  const validIds = new Set(anamnesisFacts.map((f) => f.id));

  if (
    factCoverage &&
    factCoverage.elicited.length + factCoverage.missed.length > 0
  ) {
    const matchedIds = new Set<string>();
    const labelToId = new Map<string, string>();
    for (const fact of anamnesisFacts) {
      labelToId.set(fact.label.trim().toLowerCase(), fact.id);
    }

    for (const item of factCoverage.elicited) {
      if (item.id && validIds.has(item.id)) {
        matchedIds.add(item.id);
        continue;
      }
      const normLabel = item.label.trim().toLowerCase();
      const exactByLabel = labelToId.get(normLabel);
      if (exactByLabel) {
        matchedIds.add(exactByLabel);
        continue;
      }
      const fuzzy = anamnesisFacts.find(
        (f) =>
          !matchedIds.has(f.id) &&
          (f.label.toLowerCase().includes(normLabel) ||
            normLabel.includes(f.label.toLowerCase()))
      );
      if (fuzzy) {
        matchedIds.add(fuzzy.id);
      }
    }

    return Array.from(matchedIds);
  }

  return Array.from(
    new Set((storedRevealedFactIds ?? []).filter((id) => validIds.has(id)))
  );
}

function evaluationToMetrics(
  evaluation: SessionEvaluationResult
): SessionPerformanceMetrics {
  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
  return {
    overallPct: clamp(evaluation.overallScore),
    historyCompletenessPct: clamp(evaluation.domainScores.historyTaking),
    rapportEmpathyPct: clamp(evaluation.domainScores.communication),
    questionStructurePct: clamp(
      (evaluation.domainScores.historyTaking +
        evaluation.domainScores.clinicalReasoning) /
        2
    ),
    redFlagRecognitionPct: clamp(evaluation.domainScores.redFlagScreening),
    nextStepManagementPct: clamp(evaluation.domainScores.clinicalReasoning),
  };
}

export function useResultSession() {
  const { isLoading: isAuthLoading } = useAuth();
  const searchParams = useSearchParams();
  const sessionId = searchParams.get("sessionId");

  const sessions = useSyncExternalStore(
    subscribeChatSessions,
    getChatSessionsSnapshot,
    getChatSessionsServerSnapshot
  );

  const [evaluatingSessionId, setEvaluatingSessionId] = useState<string | null>(
    null
  );
  const [evaluationError, setEvaluationError] = useState<string | null>(null);
  const autoAttemptedRef = useRef<Set<string>>(new Set());
  const inFlightRef = useRef<string | null>(null);

  const base = useMemo(() => {
    const completed = sessions.filter((s) => s.status === "completed");
    const session =
      (sessionId ? sessions.find((s) => s.id === sessionId) : undefined) ??
      completed[0] ??
      sessions[0];

    if (!session) {
      return {
        session: null,
        metrics: null,
        tier: null,
        redoHref: "/",
      };
    }

    const metrics = resolveSessionMetrics(session);
    const tier = getPerformanceTier(metrics.overallPct);

    const redoParams = new URLSearchParams({
      role: session.roleId,
      difficulty: String(session.difficulty),
    });
    if (session.caseKey) redoParams.set("caseKey", session.caseKey);
    if (session.personalityId) {
      redoParams.set("personalityId", session.personalityId);
    }
    const redoHref = `/patient?${redoParams.toString()}`;

    return {
      session,
      metrics,
      tier,
      redoHref,
    };
  }, [sessions, sessionId]);

  const runEvaluation = useCallback(async (target: StoredChatSession) => {
    if (inFlightRef.current === target.id) return;
    inFlightRef.current = target.id;
    setEvaluatingSessionId(target.id);
    setEvaluationError(null);

    try {
      const response = await fetch("/api/session/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript: target.messages.map((m) => ({
            speaker: m.speaker === "doctor" ? "doctor" : "patient",
            text: m.text,
          })),
          caseKey: target.caseKey,
          caseId: target.caseId,
          personalityId: target.personalityId,
          roleName: target.roleName,
          patientName: target.patientName,
          chiefComplaint:
            target.patientCase?.chart.chiefComplaint ?? target.patientMeta,
          difficulty: target.difficulty,
          elapsedSeconds: target.elapsedSeconds,
          revealedFactIds: target.revealedFactIds,
          facts: target.patientCase?.facts,
          doctorWrapUp: target.doctorWrapUp,
        }),
      });

      if (!response.ok) {
        const errBody = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(
          errBody?.error ?? `Evaluation request failed (HTTP ${response.status})`
        );
      }

      const data = (await response.json()) as {
        evaluation?: SessionEvaluationResult;
      };
      if (!data.evaluation) {
        throw new Error("Evaluation response missing evaluation payload.");
      }

      const evaluation = data.evaluation;
      const latest = getChatSessionById(target.id) ?? target;
      const anamnesisFacts = (latest.patientCase?.facts ?? []).filter(
        (f) => !f.onFile
      );
      const syncedRevealedIds =
        anamnesisFacts.length > 0
          ? resolveDiscoveredFactIds(
              anamnesisFacts,
              evaluation.factCoverage,
              latest.revealedFactIds
            )
          : latest.revealedFactIds;
      const syncedRevealedSet = new Set(syncedRevealedIds ?? []);
      const criticalFacts = anamnesisFacts.filter((f) => f.isCritical);
      const syncedCriticalCount =
        criticalFacts.length > 0
          ? criticalFacts.filter((f) => syncedRevealedSet.has(f.id)).length
          : latest.revealedCriticalFactsCount;

      upsertChatSession({
        ...latest,
        evaluation,
        evaluationStatus: "completed",
        metrics: evaluationToMetrics(evaluation),
        evaluationSummary: evaluation.summary,
        strengths: evaluation.skillsDemonstrated.map((s) => s.skill),
        improvements: evaluation.skillsToWorkOn.map((s) => s.skill),
        missedCriticalFacts: evaluation.factCoverage.missed
          .filter((f) => f.isRedFlag)
          .map((f) => f.label),
        revealedFactIds: syncedRevealedIds,
        revealedCriticalFactsCount: syncedCriticalCount,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to evaluate session.";
      setEvaluationError(message);
      const latest = getChatSessionById(target.id) ?? target;
      if (!latest.evaluation) {
        upsertChatSession({
          ...latest,
          evaluationStatus: "failed",
        });
      }
    } finally {
      if (inFlightRef.current === target.id) {
        inFlightRef.current = null;
      }
      setEvaluatingSessionId((prev) => (prev === target.id ? null : prev));
    }
  }, []);

  // Automatically trigger semantic evaluation for newly completed or unevaluated sessions
  useEffect(() => {
    const current = base.session;
    if (!current || current.status !== "completed") return;
    if (current.messages.length === 0) return;

    const needsEval =
      current.evaluationStatus === "pending" ||
      (!current.evaluation && current.evaluationStatus !== "failed");
    if (!needsEval) return;
    if (autoAttemptedRef.current.has(current.id)) return;

    autoAttemptedRef.current.add(current.id);
    void runEvaluation(current);
  }, [base.session, runEvaluation]);

  const reEvaluate = useCallback(async () => {
    if (!base.session) return;
    autoAttemptedRef.current.add(base.session.id);
    await runEvaluation(base.session);
  }, [base.session, runEvaluation]);

  const isEvaluating =
    Boolean(base.session) &&
    (evaluatingSessionId === base.session?.id ||
      (base.session?.status === "completed" &&
        base.session.messages.length > 0 &&
        !base.session.evaluation &&
        base.session.evaluationStatus !== "failed" &&
        !evaluationError));

  return {
    ...base,
    evaluation: base.session?.evaluation ?? null,
    isEvaluating,
    evaluationError,
    isAuthLoading,
    reEvaluate,
  };
}
