"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  getChatSessionById,
  upsertChatSession,
  type ChatSessionStatus,
  type SessionPerformanceMetrics,
  type StoredChatSession,
} from "@/lib/chat-sessions";
import { resolveSessionMetrics } from "@/lib/profile-stats";
import { ROLE_PATIENTS, type PatientProfile } from "@/lib/clinical-presets";
import {
  loadProductionCaseClient,
  readActivePatientCase,
  type LoadedProductionCase,
} from "@/lib/patient-engine-client";
import {
  useClinicalSession,
  useCoachHint,
  type ClinicalPatientPayload,
} from "@/modules/session";
import type { VoiceEmotion } from "@/modules/voice";
import type { ChatBubbleItem, InteractionMode } from "@/components/ui";
import type { EmotionState, FactItem } from "@/types/patient";

function emotionStateToVoiceEmotion(emotion: EmotionState): VoiceEmotion {
  switch (emotion) {
    case "anxious":
    case "confused":
    case "distressed":
      return "anxious";
    case "in_pain":
      return "in_pain";
    case "defensive":
      return "defensive";
    case "relieved":
      return "relieved";
    case "neutral":
    case "cooperative":
    default:
      return "calm";
  }
}

interface EvaluateApiResponse {
  feedback?: {
    overallScore?: number;
    summary?: string;
    strengths?: string[];
    improvements?: string[];
    missedCriticalFacts?: string[];
    skillBreakdown?: Array<{
      dimension:
        | "rapport_empathy"
        | "history_completeness"
        | "question_structure"
        | "red_flag_recognition"
        | "next_step_management";
      score: number;
    }>;
  };
}

function mapEvaluateFeedbackToMetrics(
  feedback: NonNullable<EvaluateApiResponse["feedback"]>,
  fallback: SessionPerformanceMetrics
): SessionPerformanceMetrics {
  const byDim = new Map(
    (feedback.skillBreakdown ?? []).map((item) => [item.dimension, item.score])
  );
  return {
    overallPct:
      typeof feedback.overallScore === "number"
        ? feedback.overallScore
        : fallback.overallPct,
    historyCompletenessPct:
      byDim.get("history_completeness") ?? fallback.historyCompletenessPct,
    rapportEmpathyPct:
      byDim.get("rapport_empathy") ?? fallback.rapportEmpathyPct,
    questionStructurePct:
      byDim.get("question_structure") ?? fallback.questionStructurePct,
    redFlagRecognitionPct:
      byDim.get("red_flag_recognition") ?? fallback.redFlagRecognitionPct,
    nextStepManagementPct:
      byDim.get("next_step_management") ?? fallback.nextStepManagementPct,
  };
}

export function usePatientConsultation() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const sessionIdParam = searchParams.get("sessionId");
  const roleParam = searchParams.get("role") ?? "family-doctor";
  const difficultyParam = Number(searchParams.get("difficulty") ?? "5");
  const caseKeyParam = searchParams.get("caseKey");
  const personalityIdParam = searchParams.get("personalityId");

  const initialStored = useMemo(() => {
    if (!sessionIdParam) return undefined;
    return getChatSessionById(sessionIdParam);
  }, [sessionIdParam]);

  const effectiveCaseKey = initialStored?.caseKey ?? caseKeyParam;
  const effectivePersonalityId =
    initialStored?.personalityId ?? personalityIdParam;

  const [activeCase, setActiveCase] = useState<LoadedProductionCase | null>(
    () =>
      effectiveCaseKey
        ? readActivePatientCase(effectiveCaseKey, effectivePersonalityId)
        : null
  );
  const [settledCaseRequestKey, setSettledCaseRequestKey] = useState<
    string | null
  >(null);

  const expectedCaseRequestKey = effectiveCaseKey
    ? `${effectiveCaseKey}:${effectivePersonalityId ?? ""}`
    : null;

  const caseMatchesExpected = Boolean(
    effectiveCaseKey &&
      activeCase &&
      activeCase.key === effectiveCaseKey &&
      (!effectivePersonalityId ||
        activeCase.personalityId === effectivePersonalityId)
  );

  const caseLoadSettled =
    !expectedCaseRequestKey ||
    caseMatchesExpected ||
    settledCaseRequestKey === expectedCaseRequestKey;

  useEffect(() => {
    if (!effectiveCaseKey || !expectedCaseRequestKey || caseMatchesExpected) {
      return;
    }
    let cancelled = false;
    void loadProductionCaseClient(
      effectiveCaseKey,
      effectivePersonalityId ?? undefined
    )
      .then((loaded) => {
        if (!cancelled && loaded) {
          setActiveCase(loaded);
        }
      })
      .finally(() => {
        if (!cancelled) setSettledCaseRequestKey(expectedCaseRequestKey);
      });
    return () => {
      cancelled = true;
    };
  }, [
    caseMatchesExpected,
    effectiveCaseKey,
    effectivePersonalityId,
    expectedCaseRequestKey,
  ]);

  const effectiveRoleId = initialStored?.roleId ?? roleParam;
  const difficulty = activeCase
    ? activeCase.difficulty
    : initialStored
      ? initialStored.difficulty
      : Number.isFinite(difficultyParam)
        ? Math.max(1, Math.min(10, Math.round(difficultyParam)))
        : 5;

  const baseProfile = useMemo<PatientProfile>(() => {
    return ROLE_PATIENTS[effectiveRoleId] ?? ROLE_PATIENTS["family-doctor"];
  }, [effectiveRoleId]);

  const profile = useMemo<PatientProfile>(() => {
    if (!activeCase || !activeCase.payload.patientMeta) return baseProfile;
    const meta = activeCase.payload.patientMeta;
    const speaker = activeCase.payload.speakerMeta;
    const viaLabel =
      speaker && speaker.relationship !== "self"
        ? ` · via ${speaker.name ? `${speaker.name} (${speaker.relationship})` : speaker.relationship}`
        : "";
    const sexTag = meta.sex ? ` · ${meta.sex}` : "";
    return {
      roleId: baseProfile.roleId,
      roleName: meta.department ?? baseProfile.roleName,
      patientName: meta.name,
      patientMeta: `${meta.age}y${sexTag}${viaLabel}`,
      summary: meta.chiefComplaint ?? activeCase.chart.chiefComplaint,
      openingLine: activeCase.openingLine,
      initialEmotion: baseProfile.initialEmotion,
      chart: activeCase.chart,
    };
  }, [activeCase, baseProfile]);

  const facts = useMemo<FactItem[]>(
    () => activeCase?.facts ?? [],
    [activeCase]
  );
  const [revealedFactIds, setRevealedFactIds] = useState<string[]>(
    () => initialStored?.revealedFactIds ?? []
  );
  const revealedFactIdsRef = useRef<string[]>(revealedFactIds);
  useEffect(() => {
    revealedFactIdsRef.current = revealedFactIds;
  }, [revealedFactIds]);

  const [sessionId] = useState<string>(
    () => initialStored?.id ?? `session-${crypto.randomUUID()}`
  );
  const [status, setStatus] = useState<ChatSessionStatus>(
    () => initialStored?.status ?? "in_progress"
  );
  const [mode, setMode] = useState<InteractionMode>("talk");
  const [seedMessages] = useState<ChatBubbleItem[]>(
    () =>
      initialStored?.messages ?? [
        {
          id: "opening-line",
          speaker: "patient",
          text: profile.openingLine,
        },
      ]
  );
  const [fallbackMessages, setFallbackMessages] = useState<ChatBubbleItem[]>(
    []
  );
  const [draftText, setDraftText] = useState("");
  const [fallbackIsThinking, setFallbackIsThinking] = useState(false);
  const [fallbackIsSpeaking, setFallbackIsSpeaking] = useState(false);
  const [fallbackEmotion, setFallbackEmotion] = useState<EmotionState>(
    () => initialStored?.emotion ?? profile.initialEmotion
  );
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [isCompleting, setIsCompleting] = useState(false);

  const [elapsedSeconds, setElapsedSeconds] = useState<number>(
    () => initialStored?.elapsedSeconds ?? 0
  );
  const [startedAt] = useState<string>(
    () => initialStored?.startedAt ?? new Date().toISOString().slice(0, 10)
  );

  const speakTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const elapsedSecondsRef = useRef<number>(elapsedSeconds);
  const statusRef = useRef<ChatSessionStatus>(status);
  const startedAtRef = useRef<string>(startedAt);
  const completedAtRef = useRef<string | undefined>(initialStored?.completedAt);
  const metricsRef = useRef<SessionPerformanceMetrics | undefined>(
    initialStored?.metrics
  );
  const processedTurnIdsRef = useRef<Set<string>>(new Set());
  const startedPayloadKeyRef = useRef<string | null>(null);
  const isCompletingRef = useRef(false);

  useEffect(() => {
    elapsedSecondsRef.current = elapsedSeconds;
  }, [elapsedSeconds]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    startedAtRef.current = startedAt;
  }, [startedAt]);

  // Real-time voice + 3D avatar session
  const clinicalSession = useClinicalSession({
    initialMuted: false,
    enableSpacebarPtt: true,
    initialCameraView: "upper",
  });
  const {
    startSession: startClinicalSession,
    endSession: endClinicalSession,
    sendMessage: sendClinicalMessage,
    toggleMuted: toggleClinicalMuted,
    setMuted: setClinicalMuted,
  } = clinicalSession;

  const resolvedPayload = useMemo<ClinicalPatientPayload>(() => {
    if (activeCase?.payload) {
      return activeCase.payload;
    }
    return {
      systemPrompt: [
        `You are ${profile.patientName} (${profile.patientMeta}), a simulated patient consulting a ${profile.roleName}.`,
        `Chief complaint / context: ${profile.summary}`,
        `Your opening line was: "${profile.openingLine}"`,
        `Difficulty level: ${difficulty}/10 (higher means more guarded, terse, or emotionally complex until rapport is built).`,
        "Stay strictly in character as the patient. Respond naturally in 1–3 concise spoken sentences.",
        "Call set_emotion whenever your emotional state shifts during the consultation.",
      ].join("\n"),
      difficultyLevel: difficulty,
      patientMeta: {
        name: profile.patientName,
        department: profile.roleName,
        chiefComplaint: profile.summary,
        baselineEmotion: emotionStateToVoiceEmotion(profile.initialEmotion),
      },
    };
  }, [activeCase, difficulty, profile]);

  // Auto-connect the realtime voice session once the case payload is ready
  useEffect(() => {
    if (!caseLoadSettled) return;
    const payloadKey = `${sessionId}:${activeCase?.key ?? "fallback"}:${activeCase?.personalityId ?? ""}`;
    if (startedPayloadKeyRef.current === payloadKey) return;
    startedPayloadKeyRef.current = payloadKey;
    void startClinicalSession(resolvedPayload);
  }, [
    activeCase?.key,
    activeCase?.personalityId,
    caseLoadSettled,
    resolvedPayload,
    sessionId,
    startClinicalSession,
  ]);

  // Elapsed timer
  useEffect(() => {
    const id = setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(id);
  }, []);

  // Merge seed/opening messages + finalized live transcript + text fallback messages
  const messages = useMemo<ChatBubbleItem[]>(() => {
    const liveFinalized: ChatBubbleItem[] = clinicalSession.transcript
      .filter((t) => t.isFinal && t.text.trim().length > 0)
      .map((t) => ({
        id: t.id,
        speaker: t.speaker === "student" ? "doctor" : "patient",
        text: t.text,
      }));

    const combined = [...seedMessages, ...liveFinalized, ...fallbackMessages];
    const seen = new Set<string>();
    return combined.filter((m) => {
      if (seen.has(m.id)) return false;
      seen.add(m.id);
      return true;
    });
  }, [clinicalSession.transcript, fallbackMessages, seedMessages]);

  const interimVoiceText = useMemo(() => {
    for (let i = clinicalSession.transcript.length - 1; i >= 0; i -= 1) {
      const entry = clinicalSession.transcript[i];
      if (!entry.isFinal && entry.speaker === "student" && entry.text.trim()) {
        return entry.text;
      }
    }
    return "";
  }, [clinicalSession.transcript]);

  const emotion: EmotionState =
    clinicalSession.isConnected || clinicalSession.emotionHistory.length > 0
      ? clinicalSession.avatarEmotion
      : fallbackEmotion;

  const isListening = clinicalSession.isConnected && !clinicalSession.isMuted;
  const isSpeaking = clinicalSession.isConnected
    ? clinicalSession.isSpeaking
    : fallbackIsSpeaking;
  const isThinking =
    clinicalSession.isConnecting ||
    clinicalSession.isReconnecting ||
    fallbackIsThinking;

  const activeCaseKey = activeCase?.key;

  const runFactExtraction = useCallback(
    (currentMessages: ChatBubbleItem[]) => {
      if (!activeCaseKey) return;
      void fetch("/api/engine/extract-facts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caseKey: activeCaseKey,
          transcript: currentMessages.map((m) => ({
            speaker: m.speaker === "doctor" ? "student" : "patient",
            text: m.text,
          })),
          revealedFactIds: revealedFactIdsRef.current,
          elapsedSec: elapsedSecondsRef.current,
        }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((extracted: { allRevealedFactIds?: string[] } | null) => {
          if (extracted?.allRevealedFactIds) {
            setRevealedFactIds(extracted.allRevealedFactIds);
          }
        })
        .catch(() => {
          // Non-blocking fact extraction
        });
    },
    [activeCaseKey]
  );

  // Trigger incremental fact extraction on finalized live patient turns
  useEffect(() => {
    if (!activeCase?.key) return;
    const newPatientTurns = clinicalSession.transcript.filter(
      (t) =>
        t.isFinal &&
        t.speaker === "patient" &&
        t.text.trim().length > 0 &&
        !processedTurnIdsRef.current.has(t.id)
    );
    if (newPatientTurns.length === 0) return;

    for (const t of newPatientTurns) {
      processedTurnIdsRef.current.add(t.id);
    }
    runFactExtraction(messages);
  }, [activeCase?.key, clinicalSession.transcript, messages, runFactExtraction]);

  // Socratic Coach Hint hook
  const openTopics = useMemo(() => {
    if (facts.length > 0) {
      const revealedSet = new Set(revealedFactIds);
      const unrevealedCategories = Array.from(
        new Set(
          facts
            .filter((f) => !revealedSet.has(f.id))
            .map((f) => f.category.replace(/_/g, " "))
        )
      );
      if (unrevealedCategories.length > 0) return unrevealedCategories;
    }
    return activeCase?.payload.openTopics;
  }, [activeCase?.payload.openTopics, facts, revealedFactIds]);

  const coachTranscript = useMemo(
    () =>
      messages.map((m) => ({
        speaker: (m.speaker === "doctor" ? "student" : "patient") as
          | "student"
          | "patient",
        text: m.text,
      })),
    [messages]
  );

  const coachHint = useCoachHint({
    transcript: coachTranscript,
    openTopics,
    difficultyLevel: difficulty,
  });

  // Persist session updates on conversation/status changes and unmount
  useEffect(() => {
    const criticalFacts = facts.filter((f) => f.isCritical);
    const revealedSet = new Set(revealedFactIdsRef.current);
    const revealedCriticalCount = criticalFacts.filter((f) =>
      revealedSet.has(f.id)
    ).length;

    const persist = () => {
      upsertChatSession({
        id: sessionId,
        roleId: profile.roleId,
        roleName: profile.roleName,
        patientName: profile.patientName,
        patientMeta: profile.patientMeta,
        difficulty,
        status: statusRef.current,
        elapsedSeconds: elapsedSecondsRef.current,
        updatedAt: "Just now",
        startedAt: startedAtRef.current,
        completedAt: completedAtRef.current,
        emotion,
        messages,
        metrics: metricsRef.current,
        caseKey: activeCase?.key ?? effectiveCaseKey ?? undefined,
        caseId: activeCase?.caseId ?? initialStored?.caseId,
        personalityId:
          activeCase?.personalityId ?? effectivePersonalityId ?? undefined,
        revealedFactIds: revealedFactIdsRef.current,
        factsTotalCount: facts.length > 0 ? facts.length : undefined,
        criticalFactsTotalCount:
          criticalFacts.length > 0 ? criticalFacts.length : undefined,
        revealedCriticalFactsCount:
          criticalFacts.length > 0 ? revealedCriticalCount : undefined,
        avgLatencyMs: clinicalSession.latencyMs ?? undefined,
      });
    };
    persist();
    return persist;
  }, [
    sessionId,
    profile,
    difficulty,
    status,
    emotion,
    messages,
    activeCase,
    effectiveCaseKey,
    effectivePersonalityId,
    initialStored?.caseId,
    revealedFactIds,
    facts,
    clinicalSession.latencyMs,
  ]);

  useEffect(() => {
    return () => {
      if (speakTimerRef.current) clearTimeout(speakTimerRef.current);
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const speakFallbackReply = useCallback(
    (text: string) => {
      if (speakTimerRef.current) {
        clearTimeout(speakTimerRef.current);
      }
      setFallbackIsSpeaking(true);
      const fallbackDuration = Math.min(
        5500,
        Math.max(1600, text.length * 42)
      );

      if (
        audioEnabled &&
        typeof window !== "undefined" &&
        "speechSynthesis" in window
      ) {
        try {
          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(text);
          utterance.rate = 1;
          utterance.onend = () => setFallbackIsSpeaking(false);
          utterance.onerror = () => setFallbackIsSpeaking(false);
          window.speechSynthesis.speak(utterance);
          speakTimerRef.current = setTimeout(
            () => setFallbackIsSpeaking(false),
            fallbackDuration + 2500
          );
          return;
        } catch {
          // Fall through to visual lip-sync timer
        }
      }

      speakTimerRef.current = setTimeout(
        () => setFallbackIsSpeaking(false),
        fallbackDuration
      );
    },
    [audioEnabled]
  );

  const sendMessage = useCallback(
    async (rawText: string, via: InteractionMode) => {
      const trimmed = rawText.trim();
      if (!trimmed || fallbackIsThinking) return;

      if (via === "write") setDraftText("");
      setStatus("in_progress");

      // Prefer the live realtime voice session when connected
      if (clinicalSession.isConnected) {
        try {
          await sendClinicalMessage(trimmed);
          return;
        } catch {
          // Fall through to HTTP chat fallback if live send fails
        }
      }

      const userMsg: ChatBubbleItem = {
        id: crypto.randomUUID(),
        speaker: "doctor",
        text: trimmed,
      };
      const nextHistory = [...messages, userMsg];
      setFallbackMessages((prev) => [...prev, userMsg]);
      setFallbackIsThinking(true);

      try {
        const res = await fetch("/api/patient/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            roleName: profile.roleName,
            patientName: profile.patientName,
            patientSummary: profile.summary,
            difficulty,
            ...(activeCase?.payload.systemPrompt
              ? { systemPrompt: activeCase.payload.systemPrompt }
              : {}),
            messages: nextHistory.map((m) => ({
              speaker: m.speaker,
              text: m.text,
            })),
          }),
        });

        const data = (await res.json()) as {
          reply?: string;
          emotion?: EmotionState;
        };

        const replyText =
          data.reply ??
          "Could you ask that one more time? I want to make sure I understood you.";
        if (data.emotion) {
          setFallbackEmotion(data.emotion);
        }

        const patientMsg: ChatBubbleItem = {
          id: crypto.randomUUID(),
          speaker: "patient",
          text: replyText,
        };
        const updatedMessages = [...nextHistory, patientMsg];
        setFallbackMessages((prev) => [...prev, patientMsg]);
        setFallbackIsThinking(false);
        speakFallbackReply(replyText);
        runFactExtraction(updatedMessages);
      } catch {
        setFallbackIsThinking(false);
        const fallbackText =
          "Sorry, I lost my train of thought for a second. Could you repeat that?";
        setFallbackMessages((prev) => [
          ...prev,
          { id: crypto.randomUUID(), speaker: "patient", text: fallbackText },
        ]);
        speakFallbackReply(fallbackText);
      }
    },
    [
      activeCase,
      clinicalSession.isConnected,
      difficulty,
      fallbackIsThinking,
      messages,
      profile,
      runFactExtraction,
      sendClinicalMessage,
      speakFallbackReply,
    ]
  );

  const toggleVoiceRecording = useCallback(() => {
    if (clinicalSession.isConnected) {
      toggleClinicalMuted();
      return;
    }
    if (!clinicalSession.isConnecting) {
      void startClinicalSession(resolvedPayload);
    }
  }, [
    clinicalSession.isConnected,
    clinicalSession.isConnecting,
    resolvedPayload,
    startClinicalSession,
    toggleClinicalMuted,
  ]);

  const handleModeChange = useCallback(
    (nextMode: InteractionMode) => {
      if (nextMode === "write" && clinicalSession.isConnected && !clinicalSession.isMuted) {
        setClinicalMuted(true);
      }
      setMode(nextMode);
    },
    [clinicalSession.isConnected, clinicalSession.isMuted, setClinicalMuted]
  );

  const handleToggleAudio = useCallback(() => {
    setAudioEnabled((prev) => {
      const next = !prev;
      if (
        !next &&
        typeof window !== "undefined" &&
        "speechSynthesis" in window
      ) {
        window.speechSynthesis.cancel();
        setFallbackIsSpeaking(false);
      }
      return next;
    });
  }, []);

  const handleCompleteSession = useCallback(async () => {
    if (isCompletingRef.current) return;
    isCompletingRef.current = true;
    setIsCompleting(true);

    await endClinicalSession().catch(() => {});

    const completedAt = new Date().toISOString().slice(0, 10);
    const criticalFacts = facts.filter((f) => f.isCritical);
    const revealedSet = new Set(revealedFactIdsRef.current);
    const revealedCriticalCount = criticalFacts.filter((f) =>
      revealedSet.has(f.id)
    ).length;

    const baseSession: StoredChatSession = {
      id: sessionId,
      roleId: profile.roleId,
      roleName: profile.roleName,
      patientName: profile.patientName,
      patientMeta: profile.patientMeta,
      difficulty,
      status: "completed",
      elapsedSeconds: elapsedSecondsRef.current,
      updatedAt: "Just now",
      startedAt: startedAtRef.current,
      completedAt,
      emotion,
      messages,
      caseKey: activeCase?.key ?? effectiveCaseKey ?? undefined,
      caseId: activeCase?.caseId ?? initialStored?.caseId,
      personalityId:
        activeCase?.personalityId ?? effectivePersonalityId ?? undefined,
      revealedFactIds: revealedFactIdsRef.current,
      factsTotalCount: facts.length > 0 ? facts.length : undefined,
      criticalFactsTotalCount:
        criticalFacts.length > 0 ? criticalFacts.length : undefined,
      revealedCriticalFactsCount:
        criticalFacts.length > 0 ? revealedCriticalCount : undefined,
      avgLatencyMs: clinicalSession.latencyMs ?? undefined,
    };

    let metrics = resolveSessionMetrics(baseSession);
    let evaluationExtras: Pick<
      StoredChatSession,
      "evaluationSummary" | "strengths" | "improvements" | "missedCriticalFacts"
    > = {};

    const evalCaseId = activeCase?.caseId ?? initialStored?.caseId;
    if (evalCaseId && messages.length > 0) {
      try {
        const res = await fetch("/api/sessions/evaluate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(6000),
          body: JSON.stringify({
            caseId: evalCaseId,
            durationSec: elapsedSecondsRef.current,
            revealedFactIds: revealedFactIdsRef.current,
            transcript: messages.map((m) => ({
              speaker: m.speaker === "doctor" ? "student" : "patient",
              text: m.text,
            })),
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as EvaluateApiResponse;
          if (data.feedback) {
            metrics = mapEvaluateFeedbackToMetrics(data.feedback, metrics);
            evaluationExtras = {
              evaluationSummary: data.feedback.summary,
              strengths: data.feedback.strengths,
              improvements: data.feedback.improvements,
              missedCriticalFacts: data.feedback.missedCriticalFacts,
            };
          }
        }
      } catch {
        // Fallback to deterministic fact-sheet metrics when evaluate API/DB is unavailable
      }
    }

    statusRef.current = "completed";
    completedAtRef.current = completedAt;
    metricsRef.current = metrics;
    setStatus("completed");

    upsertChatSession({
      ...baseSession,
      metrics,
      ...evaluationExtras,
    });

    router.push(`/results?sessionId=${encodeURIComponent(sessionId)}`);
  }, [
    activeCase?.caseId,
    activeCase?.key,
    activeCase?.personalityId,
    clinicalSession.latencyMs,
    difficulty,
    effectiveCaseKey,
    effectivePersonalityId,
    emotion,
    endClinicalSession,
    facts,
    initialStored?.caseId,
    messages,
    profile,
    router,
    sessionId,
  ]);

  const avatarMode: "avatar" | "audio_only" =
    activeCase && !activeCase.presentation.avatar.supported
      ? "audio_only"
      : clinicalSession.avatarMode;
  const avatarUrl = activeCase
    ? activeCase.presentation.avatar.supported
      ? activeCase.presentation.avatar.avatarUrl
      : undefined
    : clinicalSession.avatarStageProps.avatarUrl;

  return {
    profile,
    activeCase,
    facts,
    revealedFactIds,
    avatarMode,
    avatarUrl,
    avatarStageProps: clinicalSession.avatarStageProps,
    voiceStatus: clinicalSession.voiceStatus,
    voiceProvider: clinicalSession.provider,
    isVoiceConnected: clinicalSession.isConnected,
    isVoiceConnecting: clinicalSession.isConnecting,
    coachHint,
    difficulty,
    mode,
    messages,
    emotion,
    draftText,
    setDraftText,
    interimVoiceText,
    isListening,
    isThinking,
    isSpeaking,
    audioEnabled,
    voiceError: clinicalSession.error,
    elapsedSeconds,
    isCompleting,
    sendMessage,
    toggleVoiceRecording,
    handleModeChange,
    handleToggleAudio,
    handleCompleteSession,
  };
}
