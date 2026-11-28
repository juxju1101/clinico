"use client";

import { useMemo, useSyncExternalStore } from "react";
import {
  getChatSessionsServerSnapshot,
  getChatSessionsSnapshot,
  subscribeChatSessions,
  type StoredChatSession,
} from "@/lib/chat-sessions";
import {
  computeProfileStats,
  type ProfileStatsOverview,
} from "@/lib/profile-stats";

const SERVER_REFERENCE_DATE = "2026-11-27";

function subscribeNoop(): () => void {
  return () => {};
}

function getClientDateSnapshot(): string {
  return new Date().toISOString().slice(0, 10);
}

function getServerDateSnapshot(): string {
  return SERVER_REFERENCE_DATE;
}

export interface UseProfileStatsResult extends ProfileStatsOverview {
  sessions: StoredChatSession[];
  referenceIsoDate: string;
}

export function useProfileStats(): UseProfileStatsResult {
  const sessions = useSyncExternalStore(
    subscribeChatSessions,
    getChatSessionsSnapshot,
    getChatSessionsServerSnapshot
  );

  const referenceIsoDate = useSyncExternalStore(
    subscribeNoop,
    getClientDateSnapshot,
    getServerDateSnapshot
  );

  const overview = useMemo(
    () => computeProfileStats(sessions, referenceIsoDate),
    [sessions, referenceIsoDate]
  );

  return useMemo(
    () => ({
      ...overview,
      sessions,
      referenceIsoDate,
    }),
    [overview, sessions, referenceIsoDate]
  );
}
