"use client";

import { useMemo, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import {
  getChatSessionsServerSnapshot,
  getChatSessionsSnapshot,
  subscribeChatSessions,
} from "@/lib/chat-sessions";
import {
  getPerformanceTier,
  resolveSessionMetrics,
} from "@/lib/profile-stats";

export function useResultSession() {
  const searchParams = useSearchParams();
  const sessionId = searchParams.get("sessionId");

  const sessions = useSyncExternalStore(
    subscribeChatSessions,
    getChatSessionsSnapshot,
    getChatSessionsServerSnapshot
  );

  return useMemo(() => {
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
}
