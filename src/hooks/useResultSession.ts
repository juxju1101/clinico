"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";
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
  const router = useRouter();
  const searchParams = useSearchParams();
  const sessionId = searchParams.get("sessionId");

  const sessions = useSyncExternalStore(
    subscribeChatSessions,
    getChatSessionsSnapshot,
    getChatSessionsServerSnapshot
  );

  const result = useMemo(() => {
    const completed = sessions.filter((s) => s.status === "completed");
    const session =
      (sessionId ? sessions.find((s) => s.id === sessionId) : undefined) ??
      completed[0] ??
      sessions[0];

    const metrics = resolveSessionMetrics(session);
    const tier = getPerformanceTier(metrics.overallPct);

    const redoHref = `/patient?role=${encodeURIComponent(session.roleId)}&difficulty=${session.difficulty}`;

    return {
      session,
      metrics,
      tier,
      redoHref,
    };
  }, [sessions, sessionId]);

  const handleRedo = useCallback(() => {
    router.push(
      `${result.redoHref}&chat=${crypto.randomUUID()}`
    );
  }, [router, result.redoHref]);

  return {
    ...result,
    handleRedo,
  };
}
