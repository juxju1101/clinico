"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  CoachHintEntry,
  CoachHintRequest,
  CoachHintResponse,
  UseCoachHintOptions,
  UseCoachHintReturn,
} from "./types";

const DEFAULT_COOLDOWN_MS = 1500;
const COACH_HINT_TIMEOUT_MS = 8000;

export function useCoachHint(options: UseCoachHintOptions): UseCoachHintReturn {
  const {
    transcript,
    openTopics,
    difficultyLevel,
    caseKey,
    caseId,
    revealedFactIds,
    patientSex,
    patientName,
    intervieweeRelationship,
    previousHintTopics,
    facts,
    cooldownMs = DEFAULT_COOLDOWN_MS,
  } = options;

  const [hint, setHint] = useState<string | null>(null);
  const [targetTopic, setTargetTopic] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [history, setHistory] = useState<CoachHintEntry[]>([]);

  const abortRef = useRef<AbortController | null>(null);
  const lastRequestMsRef = useRef<number>(0);
  const generationRef = useRef<number>(0);
  const shownTopicsRef = useRef<string[]>([]);
  const hadConversationTurnsRef = useRef<boolean>(false);

  useEffect(() => {
    shownTopicsRef.current = [];
  }, [caseKey, caseId]);

  useEffect(() => {
    if (transcript.length > 1) {
      hadConversationTurnsRef.current = true;
    } else if (transcript.length <= 1 && hadConversationTurnsRef.current) {
      hadConversationTurnsRef.current = false;
      shownTopicsRef.current = [];
    }
  }, [transcript.length]);

  const latestInputsRef = useRef({
    transcript,
    openTopics,
    difficultyLevel,
    caseKey,
    caseId,
    revealedFactIds,
    patientSex,
    patientName,
    intervieweeRelationship,
    previousHintTopics,
    facts,
    history,
  });
  useEffect(() => {
    latestInputsRef.current = {
      transcript,
      openTopics,
      difficultyLevel,
      caseKey,
      caseId,
      revealedFactIds,
      patientSex,
      patientName,
      intervieweeRelationship,
      previousHintTopics,
      facts,
      history,
    };
  }, [
    transcript,
    openTopics,
    difficultyLevel,
    caseKey,
    caseId,
    revealedFactIds,
    patientSex,
    patientName,
    intervieweeRelationship,
    previousHintTopics,
    facts,
    history,
  ]);

  const clearHint = useCallback(() => {
    generationRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    setHint(null);
    setTargetTopic(null);
    setError(null);
    setIsLoading(false);
    setLastUpdatedAt(null);
    setHistory([]);
    lastRequestMsRef.current = 0;
  }, []);

  const requestHint = useCallback(
    async (
      override?: Partial<CoachHintRequest>
    ): Promise<CoachHintResponse | null> => {
      const now = Date.now();
      if (now - lastRequestMsRef.current < cooldownMs) {
        return null;
      }
      lastRequestMsRef.current = now;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const reqGeneration = generationRef.current;

      setIsLoading(true);
      setError(null);

      const latest = latestInputsRef.current;
      const historyTopics = [...latest.history]
        .reverse()
        .map((entry) => entry.targetTopic)
        .filter((t): t is string => Boolean(t && t.trim()));
      const combinedShown = Array.from(
        new Set([...shownTopicsRef.current, ...historyTopics])
      );
      const mergedPreviousTopics =
        override?.previousHintTopics ??
        (latest.previousHintTopics
          ? [...latest.previousHintTopics, ...combinedShown]
          : combinedShown);

      const payload: CoachHintRequest = {
        transcript: override?.transcript ?? latest.transcript,
        openTopics: override?.openTopics ?? latest.openTopics,
        difficultyLevel: override?.difficultyLevel ?? latest.difficultyLevel,
        ...(override?.caseKey ?? latest.caseKey
          ? { caseKey: override?.caseKey ?? latest.caseKey }
          : {}),
        ...(override?.caseId ?? latest.caseId
          ? { caseId: override?.caseId ?? latest.caseId }
          : {}),
        ...(override?.revealedFactIds ?? latest.revealedFactIds
          ? {
              revealedFactIds:
                override?.revealedFactIds ?? latest.revealedFactIds,
            }
          : {}),
        ...(override?.patientSex ?? latest.patientSex
          ? { patientSex: override?.patientSex ?? latest.patientSex }
          : {}),
        ...(override?.patientName ?? latest.patientName
          ? { patientName: override?.patientName ?? latest.patientName }
          : {}),
        ...(override?.intervieweeRelationship ?? latest.intervieweeRelationship
          ? {
              intervieweeRelationship:
                override?.intervieweeRelationship ??
                latest.intervieweeRelationship,
            }
          : {}),
        ...(mergedPreviousTopics.length > 0
          ? { previousHintTopics: mergedPreviousTopics.slice(-16) }
          : {}),
        ...(override?.facts ?? latest.facts
          ? { facts: override?.facts ?? latest.facts }
          : {}),
      };

      const timeoutSignal = AbortSignal.timeout(COACH_HINT_TIMEOUT_MS);
      const signal =
        typeof AbortSignal.any === "function"
          ? AbortSignal.any([controller.signal, timeoutSignal])
          : controller.signal;

      try {
        const res = await fetch("/api/voice/coach-hint", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal,
          cache: "no-store",
        });

        const data = (await res.json().catch(() => ({}))) as CoachHintResponse & {
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || `Coach hint failed (HTTP ${res.status}).`);
        }

        if (reqGeneration !== generationRef.current || controller.signal.aborted) {
          return null;
        }

        const ts = Date.now();
        lastRequestMsRef.current = ts;
        if (data.targetTopic?.trim()) {
          shownTopicsRef.current = [
            ...shownTopicsRef.current,
            data.targetTopic.trim(),
          ].slice(-16);
        }
        setHint(data.hint);
        setTargetTopic(data.targetTopic);
        setLastUpdatedAt(ts);
        setHistory((prev) => [
          {
            id: `hint-${ts}-${prev.length + 1}`,
            hint: data.hint,
            targetTopic: data.targetTopic,
            timestamp: ts,
            latencyMs: data.latencyMs,
          },
          ...prev,
        ]);
        return data;
      } catch (err) {
        if (controller.signal.aborted || reqGeneration !== generationRef.current) {
          return null;
        }
        lastRequestMsRef.current = 0;
        const isTimeout =
          timeoutSignal.aborted ||
          (err instanceof Error &&
            (err.name === "TimeoutError" || err.name === "AbortError"));
        const message = isTimeout
          ? `Coach hint timed out after ${COACH_HINT_TIMEOUT_MS / 1000}s. Please try again.`
          : err instanceof Error
            ? err.message
            : "Failed to fetch coaching hint.";
        setError(message);
        return null;
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setIsLoading(false);
        }
      }
    },
    [cooldownMs]
  );

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  return {
    hint,
    targetTopic,
    isLoading,
    error,
    lastUpdatedAt,
    history,
    requestHint,
    clearHint,
  };
}
