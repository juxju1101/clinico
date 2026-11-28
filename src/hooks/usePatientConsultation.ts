"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  deleteChatSession,
  getChatSessionById,
  resetChatSession,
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
import {
  isCuratedGeminiVoiceName,
  resolveCuratedVoiceForPersona,
  resolveGeminiVoiceName,
  type CuratedGeminiVoiceName,
  type VoiceHistoryTurn,
  type VoiceSpeakerPersona,
} from "@/modules/voice/types";
import type { ChatBubbleItem, InteractionMode } from "@/components/ui";
import type { EmotionState, FactItem } from "@/types/patient";

function parsePresetDemographics(
  patientMeta: string,
  chartAgeSex?: string
): { age?: number; sex?: "male" | "female" } {
  const combined = `${patientMeta} ${chartAgeSex ?? ""}`;
  const ageMatch = combined.match(/\b(\d{1,3})\s*y(?:rs?|ears?)?\b/i);
  const age = ageMatch ? Number(ageMatch[1]) : undefined;
  const sex: "male" | "female" | undefined = /\bfemale\b/i.test(combined)
    ? "female"
    : /\bmale\b/i.test(combined)
      ? "male"
      : undefined;
  return {
    age: typeof age === "number" && Number.isFinite(age) ? age : undefined,
    sex,
  };
}

function applyVoiceOverrideToPayload(
  payload: ClinicalPatientPayload,
  override: CuratedGeminiVoiceName | null
): ClinicalPatientPayload {
  if (!override) return payload;
  if (payload.speakerMeta) {
    return {
      ...payload,
      speakerMeta: {
        ...payload.speakerMeta,
        voiceName: override,
      },
    };
  }
  return {
    ...payload,
    patientMeta: payload.patientMeta
      ? { ...payload.patientMeta, voiceName: override }
      : { name: "Patient", voiceName: override },
  };
}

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

function voiceEmotionToEmotionState(
  emotion?: VoiceEmotion
): EmotionState | undefined {
  switch (emotion) {
    case "calm":
      return "neutral";
    case "anxious":
      return "anxious";
    case "in_pain":
      return "in_pain";
    case "defensive":
      return "defensive";
    case "relieved":
      return "relieved";
    default:
      return undefined;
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

const emptySubscribe = () => () => {};

export function usePatientConsultation() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const sessionIdParam = searchParams.get("sessionId");
  const roleParam = searchParams.get("role") ?? "family-doctor";
  const rawDifficultyParam = searchParams.get("difficulty") ?? "";
  const difficultyParam = Number(rawDifficultyParam || "5");
  const caseKeyParam = searchParams.get("caseKey");
  const personalityIdParam = searchParams.get("personalityId");
  const routeSignature = `${sessionIdParam ?? ""}|${roleParam}|${rawDifficultyParam}|${caseKeyParam ?? ""}|${personalityIdParam ?? ""}`;

  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const [activeRouteSignature, setActiveRouteSignature] =
    useState<string>(routeSignature);
  const isSwitchingRoute = activeRouteSignature !== routeSignature;
  const [sessionRevision, setSessionRevision] = useState(0);

  const storedSession = useMemo(() => {
    if (!isHydrated || !sessionIdParam) return undefined;
    void sessionRevision;
    return getChatSessionById(sessionIdParam);
  }, [isHydrated, sessionIdParam, sessionRevision]);

  const effectiveCaseKey = storedSession?.caseKey ?? caseKeyParam;
  const effectivePersonalityId =
    storedSession?.personalityId ?? personalityIdParam;

  const cachedLocalCase = useMemo(() => {
    if (!isHydrated || !effectiveCaseKey) return null;
    return readActivePatientCase(effectiveCaseKey, effectivePersonalityId);
  }, [effectiveCaseKey, effectivePersonalityId, isHydrated]);

  const savedPatientCase = useMemo(() => {
    const candidate = storedSession?.patientCase;
    if (!candidate) return null;
    if (effectiveCaseKey && candidate.key !== effectiveCaseKey) return null;
    if (
      effectivePersonalityId &&
      candidate.personalityId !== effectivePersonalityId
    ) {
      return null;
    }
    return candidate;
  }, [effectiveCaseKey, effectivePersonalityId, storedSession?.patientCase]);

  const [fetchedCase, setFetchedCase] = useState<LoadedProductionCase | null>(
    null
  );
  const scopedFetchedCase = isSwitchingRoute ? null : fetchedCase;
  const activeCase = scopedFetchedCase ?? savedPatientCase ?? cachedLocalCase;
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
    if (
      !isHydrated ||
      isSwitchingRoute ||
      !effectiveCaseKey ||
      !expectedCaseRequestKey ||
      caseMatchesExpected
    ) {
      return;
    }
    let cancelled = false;
    void loadProductionCaseClient(
      effectiveCaseKey,
      effectivePersonalityId ?? undefined
    )
      .then((loaded) => {
        if (!cancelled && loaded) {
          setFetchedCase(loaded);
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
    isHydrated,
    isSwitchingRoute,
  ]);

  const effectiveRoleId = storedSession?.roleId ?? roleParam;
  const difficulty = activeCase
    ? activeCase.difficulty
    : storedSession
      ? storedSession.difficulty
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
      initialEmotion:
        voiceEmotionToEmotionState(
          speaker?.baselineEmotion ?? meta.baselineEmotion
        ) ?? baseProfile.initialEmotion,
      chart: activeCase.chart,
    };
  }, [activeCase, baseProfile]);

  const facts = useMemo<FactItem[]>(
    () => activeCase?.facts ?? [],
    [activeCase]
  );
  const [extraRevealedFactIds, setExtraRevealedFactIds] = useState<
    string[] | null
  >(null);
  const revealedFactIds = useMemo(
    () =>
      isSwitchingRoute
        ? (storedSession?.revealedFactIds ?? [])
        : (extraRevealedFactIds ?? storedSession?.revealedFactIds ?? []),
    [extraRevealedFactIds, isSwitchingRoute, storedSession?.revealedFactIds]
  );
  const revealedFactIdsRef = useRef<string[]>(revealedFactIds);
  useEffect(() => {
    revealedFactIdsRef.current = revealedFactIds;
  }, [revealedFactIds]);

  const [generatedSessionId, setGeneratedSessionId] = useState<string>(
    () => `session-${crypto.randomUUID()}`
  );
  const isInvalidSessionId = Boolean(
    isHydrated && sessionIdParam && !storedSession
  );
  const isInvalidCaseKey = Boolean(
    isHydrated &&
      !isSwitchingRoute &&
      effectiveCaseKey &&
      caseLoadSettled &&
      !activeCase
  );
  const sessionId = storedSession?.id ?? generatedSessionId;

  const [dismissedRecoveryRoute, setDismissedRecoveryRoute] = useState<
    string | null
  >(null);
  const rawRecoveryNotice = isInvalidSessionId
    ? "Requested session was not found — started a fresh default consultation."
    : isInvalidCaseKey
      ? "Requested case could not be loaded — recovered with a default clinical scenario."
      : null;
  const recoveryNotice =
    dismissedRecoveryRoute === routeSignature ? null : rawRecoveryNotice;
  const dismissRecoveryNotice = useCallback(() => {
    setDismissedRecoveryRoute(routeSignature);
  }, [routeSignature]);

  const [localStatus, setLocalStatus] = useState<ChatSessionStatus | null>(
    null
  );
  const status: ChatSessionStatus =
    localStatus ?? storedSession?.status ?? "in_progress";

  const [mode, setMode] = useState<InteractionMode>("talk");
  const seedMessages = useMemo<ChatBubbleItem[]>(() => {
    if (storedSession?.messages) return storedSession.messages;
    return [
      {
        id: "opening-line",
        speaker: "patient",
        text: profile.openingLine,
      },
    ];
  }, [profile.openingLine, storedSession?.messages]);
  const [fallbackMessages, setFallbackMessages] = useState<ChatBubbleItem[]>(
    []
  );
  const [draftText, setDraftText] = useState("");
  const [pendingLiveTurnCount, setPendingLiveTurnCount] = useState<
    number | null
  >(null);
  const [fallbackIsThinking, setFallbackIsThinking] = useState(false);
  const [fallbackIsSpeaking, setFallbackIsSpeaking] = useState(false);
  const [localFallbackEmotion, setLocalFallbackEmotion] =
    useState<EmotionState | null>(null);
  const fallbackEmotion: EmotionState =
    localFallbackEmotion ?? storedSession?.emotion ?? profile.initialEmotion;
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [voiceOverride, setVoiceOverride] =
    useState<CuratedGeminiVoiceName | null>(null);
  const [isCompleting, setIsCompleting] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  const [tickSeconds, setTickSeconds] = useState<number>(0);
  const elapsedSeconds = (storedSession?.elapsedSeconds ?? 0) + tickSeconds;
  const [defaultStartedAt, setDefaultStartedAt] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const startedAt = storedSession?.startedAt ?? defaultStartedAt;

  const speakTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const elapsedSecondsRef = useRef<number>(elapsedSeconds);
  const statusRef = useRef<ChatSessionStatus>(status);
  const startedAtRef = useRef<string>(startedAt);
  const completedAtRef = useRef<string | undefined>(storedSession?.completedAt);
  const metricsRef = useRef<SessionPerformanceMetrics | undefined>(
    storedSession?.metrics
  );
  const evaluationExtrasRef = useRef<
    Pick<
      StoredChatSession,
      "evaluationSummary" | "strengths" | "improvements" | "missedCriticalFacts"
    >
  >({
    evaluationSummary: storedSession?.evaluationSummary,
    strengths: storedSession?.strengths,
    improvements: storedSession?.improvements,
    missedCriticalFacts: storedSession?.missedCriticalFacts,
  });
  const processedTurnIdsRef = useRef<Set<string>>(new Set());
  const wasSpeakingRef = useRef(false);
  const startedPayloadKeyRef = useRef<string | null>(null);
  const isCompletingRef = useRef(false);
  const deletedRef = useRef(false);

  useEffect(() => {
    if (storedSession?.completedAt && !completedAtRef.current) {
      completedAtRef.current = storedSession.completedAt;
    }
    if (storedSession?.metrics && !metricsRef.current) {
      metricsRef.current = storedSession.metrics;
    }
    if (
      storedSession?.evaluationSummary &&
      !evaluationExtrasRef.current.evaluationSummary
    ) {
      evaluationExtrasRef.current = {
        evaluationSummary: storedSession.evaluationSummary,
        strengths: storedSession.strengths,
        improvements: storedSession.improvements,
        missedCriticalFacts: storedSession.missedCriticalFacts,
      };
    }
  }, [
    storedSession?.completedAt,
    storedSession?.evaluationSummary,
    storedSession?.improvements,
    storedSession?.metrics,
    storedSession?.missedCriticalFacts,
    storedSession?.strengths,
  ]);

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
    enableSpacebarPtt: mode === "talk",
    initialCameraView: "upper",
  });
  const {
    startSession: startClinicalSession,
    endSession: endClinicalSession,
    resetSession: resetClinicalSession,
    sendMessage: sendClinicalMessage,
    toggleMuted: toggleClinicalMuted,
    setMuted: setClinicalMuted,
    setOutputMuted: setClinicalOutputMuted,
    resumeOutputAudio: resumeClinicalOutputAudio,
  } = clinicalSession;

  const basePayload = useMemo<ClinicalPatientPayload>(() => {
    if (activeCase?.payload) {
      return activeCase.payload;
    }

    const parsed = parsePresetDemographics(
      profile.patientMeta,
      profile.chart?.ageSex
    );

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
        age: parsed.age,
        sex: parsed.sex,
        department: profile.roleName,
        chiefComplaint: profile.summary,
        baselineEmotion: emotionStateToVoiceEmotion(profile.initialEmotion),
      },
    };
  }, [activeCase, difficulty, profile]);

  const resolvedPayload = useMemo<ClinicalPatientPayload>(() => {
    if (!storedSession || storedSession.messages.length <= 1) {
      return basePayload;
    }
    const resumedContextBlock = [
      "",
      "[Resumed Consultation History — continue naturally from this point]",
      ...storedSession.messages.map(
        (m) =>
          `${m.speaker === "doctor" ? "Clinician" : "Patient"}: ${m.text}`
      ),
    ].join("\n");

    return {
      ...basePayload,
      systemPrompt: `${basePayload.systemPrompt}${resumedContextBlock}`,
    };
  }, [basePayload, storedSession]);

  const resolvedVoiceName = useMemo<CuratedGeminiVoiceName>(() => {
    const explicitVoice =
      resolvedPayload.speakerMeta?.voiceName ??
      resolvedPayload.patientMeta?.voiceName;
    if (
      explicitVoice &&
      explicitVoice.trim().toLowerCase() !== "auto" &&
      isCuratedGeminiVoiceName(explicitVoice)
    ) {
      return resolveGeminiVoiceName(explicitVoice);
    }
    const speaker = resolvedPayload.speakerMeta;
    const rawSex = speaker ? speaker.sex : resolvedPayload.patientMeta?.sex;
    const persona: VoiceSpeakerPersona = {
      sex:
        rawSex === "M" || rawSex === "male"
          ? "male"
          : rawSex === "F" || rawSex === "female"
            ? "female"
            : rawSex,
      age: speaker ? speaker.age : resolvedPayload.patientMeta?.age,
      isCaregiver: Boolean(
        speaker?.relationship && speaker.relationship.toLowerCase() !== "self"
      ),
      affect:
        speaker?.emotionalBaseline ??
        speaker?.baselineEmotion ??
        resolvedPayload.patientMeta?.baselineEmotion,
    };
    return resolveCuratedVoiceForPersona(persona).name;
  }, [resolvedPayload]);

  // Reset auto-connect guard on unmount so React StrictMode remounts reconnect cleanly
  useEffect(() => {
    return () => {
      startedPayloadKeyRef.current = null;
    };
  }, []);

  // Auto-connect the realtime voice session once storage hydration and case payload are ready
  useEffect(() => {
    if (!isHydrated || isSwitchingRoute || !caseLoadSettled) return;
    const payloadKey = `${sessionId}:${activeCase?.key ?? "fallback"}:${activeCase?.personalityId ?? ""}`;
    if (startedPayloadKeyRef.current === payloadKey) return;
    startedPayloadKeyRef.current = payloadKey;
    void startClinicalSession(resolvedPayload);
  }, [
    activeCase?.key,
    activeCase?.personalityId,
    caseLoadSettled,
    isHydrated,
    isSwitchingRoute,
    resolvedPayload,
    sessionId,
    startClinicalSession,
  ]);

  // Elapsed timer
  useEffect(() => {
    const id = setInterval(() => {
      setTickSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(id);
  }, []);

  // Merge seed/opening messages + finalized live transcript + text fallback messages
  const messages = useMemo<ChatBubbleItem[]>(() => {
    if (isSwitchingRoute) {
      return seedMessages;
    }
    const liveFinalized: ChatBubbleItem[] = clinicalSession.transcript
      .filter(
        (t) =>
          t.text.trim().length > 0 &&
          (t.isFinal || t.speaker === "patient")
      )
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
  }, [
    clinicalSession.transcript,
    fallbackMessages,
    isSwitchingRoute,
    seedMessages,
  ]);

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

  const finalizedPatientTurnCount = useMemo(
    () =>
      clinicalSession.transcript.filter(
        (t) => t.isFinal && t.speaker === "patient" && t.text.trim().length > 0
      ).length,
    [clinicalSession.transcript]
  );

  const isListening = clinicalSession.isConnected && !clinicalSession.isMuted;
  const isSpeaking = clinicalSession.isConnected
    ? clinicalSession.isSpeaking
    : fallbackIsSpeaking;
  const isLiveSessionActive =
    clinicalSession.isConnected ||
    clinicalSession.isConnecting ||
    clinicalSession.voiceStatus === "connecting" ||
    clinicalSession.isReconnecting;
  const isLiveThinking =
    pendingLiveTurnCount !== null &&
    isLiveSessionActive &&
    !clinicalSession.error &&
    finalizedPatientTurnCount <= pendingLiveTurnCount;
  const isThinking = isLiveThinking || fallbackIsThinking;

  // Safety resets so isThinking always clears when speaking finishes or times out.
  useEffect(() => {
    const finishedSpeaking =
      wasSpeakingRef.current && !clinicalSession.isSpeaking;
    wasSpeakingRef.current = clinicalSession.isSpeaking;
    if (!finishedSpeaking || pendingLiveTurnCount === null) return;
    const timer = setTimeout(() => setPendingLiveTurnCount(null), 0);
    return () => clearTimeout(timer);
  }, [clinicalSession.isSpeaking, pendingLiveTurnCount]);

  useEffect(() => {
    if (pendingLiveTurnCount === null) return;
    if (!isLiveSessionActive || clinicalSession.error) {
      const timer = setTimeout(() => setPendingLiveTurnCount(null), 0);
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(() => setPendingLiveTurnCount(null), 15000);
    return () => clearTimeout(timer);
  }, [clinicalSession.error, isLiveSessionActive, pendingLiveTurnCount]);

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
            setExtraRevealedFactIds(extracted.allRevealedFactIds);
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
      const unrevealed = facts
        .filter((f) => !revealedSet.has(f.id))
        .sort((a, b) => {
          const aPriority = a.category === "red_flag" ? 2 : a.isCritical ? 1 : 0;
          const bPriority = b.category === "red_flag" ? 2 : b.isCritical ? 1 : 0;
          if (aPriority !== bPriority) return bPriority - aPriority;
          return (b.points ?? 0) - (a.points ?? 0);
        });
      const unrevealedCategories = Array.from(
        new Set(unrevealed.map((f) => f.category.replace(/_/g, " ")))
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
  const { clearHint } = coachHint;

  // Clean reset when /patient switches to a different sessionId, caseKey, personalityId, or role
  useEffect(() => {
    if (routeSignature === activeRouteSignature) return;

    let cancelled = false;
    if (speakTimerRef.current) {
      clearTimeout(speakTimerRef.current);
      speakTimerRef.current = null;
    }

    revealedFactIdsRef.current = storedSession?.revealedFactIds ?? [];
    statusRef.current = storedSession?.status ?? "in_progress";
    elapsedSecondsRef.current = storedSession?.elapsedSeconds ?? 0;
    startedAtRef.current =
      storedSession?.startedAt ?? new Date().toISOString().slice(0, 10);
    completedAtRef.current = storedSession?.completedAt;
    metricsRef.current = storedSession?.metrics;
    evaluationExtrasRef.current = {
      evaluationSummary: storedSession?.evaluationSummary,
      strengths: storedSession?.strengths,
      improvements: storedSession?.improvements,
      missedCriticalFacts: storedSession?.missedCriticalFacts,
    };
    processedTurnIdsRef.current = new Set();
    wasSpeakingRef.current = false;
    startedPayloadKeyRef.current = null;
    isCompletingRef.current = false;
    deletedRef.current = false;

    clearHint();
    void resetClinicalSession().then(() => {
      if (cancelled) return;
      setGeneratedSessionId(`session-${crypto.randomUUID()}`);
      setFetchedCase(null);
      setSettledCaseRequestKey(null);
      setExtraRevealedFactIds(null);
      setLocalStatus(null);
      setFallbackMessages([]);
      setDraftText("");
      setPendingLiveTurnCount(null);
      setFallbackIsThinking(false);
      setFallbackIsSpeaking(false);
      setLocalFallbackEmotion(null);
      setVoiceOverride(null);
      setIsCompleting(false);
      setIsResetting(false);
      setTickSeconds(0);
      setDefaultStartedAt(new Date().toISOString().slice(0, 10));
      setActiveRouteSignature(routeSignature);
    });

    return () => {
      cancelled = true;
    };
  }, [
    activeRouteSignature,
    clearHint,
    resetClinicalSession,
    routeSignature,
    storedSession,
  ]);

  // Persist session updates on conversation/status changes and unmount
  useEffect(() => {
    if (!isHydrated || isSwitchingRoute || !caseLoadSettled || deletedRef.current)
      return;
    const criticalFacts = facts.filter((f) => f.isCritical);
    const revealedSet = new Set(revealedFactIdsRef.current);
    const revealedCriticalCount = criticalFacts.filter((f) =>
      revealedSet.has(f.id)
    ).length;

    const persist = () => {
      if (deletedRef.current) return;
      upsertChatSession({
        id: sessionId,
        sessionId,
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
        ...evaluationExtrasRef.current,
        caseKey: activeCase?.key ?? storedSession?.caseKey ?? undefined,
        caseId: activeCase?.caseId ?? storedSession?.caseId,
        personalityId:
          activeCase?.personalityId ?? storedSession?.personalityId ?? undefined,
        patientCase: activeCase ?? storedSession?.patientCase ?? undefined,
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
    isHydrated,
    isSwitchingRoute,
    caseLoadSettled,
    storedSession?.caseId,
    storedSession?.caseKey,
    storedSession?.patientCase,
    storedSession?.personalityId,
    revealedFactIds,
    facts,
    clinicalSession.latencyMs,
  ]);

  useEffect(() => {
    return () => {
      if (speakTimerRef.current) clearTimeout(speakTimerRef.current);
    };
  }, []);

  const speakFallbackReply = useCallback((text: string) => {
    if (speakTimerRef.current) {
      clearTimeout(speakTimerRef.current);
    }
    setFallbackIsSpeaking(true);
    const fallbackDuration = Math.min(
      5500,
      Math.max(1600, text.length * 42)
    );
    speakTimerRef.current = setTimeout(
      () => setFallbackIsSpeaking(false),
      fallbackDuration
    );
  }, []);

  const sendMessage = useCallback(
    async (rawText: string, via: InteractionMode) => {
      const trimmed = rawText.trim();
      if (!trimmed || isThinking) return;

      if (via === "write") setDraftText("");
      setLocalStatus("in_progress");
      resumeClinicalOutputAudio();

      // Prefer the live realtime voice session when connected or still connecting
      if (isLiveSessionActive) {
        setPendingLiveTurnCount(finalizedPatientTurnCount);
        try {
          await sendClinicalMessage(trimmed);
          return;
        } catch {
          setPendingLiveTurnCount(null);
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

      let streamedAnyText = false;
      const patientMsgId = crypto.randomUUID();

      const upsertStreamingPatientMessage = (text: string) => {
        setFallbackMessages((prev) => {
          const idx = prev.findIndex((m) => m.id === patientMsgId);
          if (idx === -1) {
            return [...prev, { id: patientMsgId, speaker: "patient", text }];
          }
          const next = [...prev];
          next[idx] = { ...next[idx], text };
          return next;
        });
      };

      try {
        const res = await fetch("/api/patient/chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "text/event-stream, application/json",
          },
          body: JSON.stringify({
            roleName: profile.roleName,
            patientName: profile.patientName,
            patientSummary: profile.summary,
            difficulty,
            stream: true,
            ...(activeCase?.payload.systemPrompt
              ? { systemPrompt: activeCase.payload.systemPrompt }
              : {}),
            messages: nextHistory.map((m) => ({
              speaker: m.speaker,
              text: m.text,
            })),
          }),
        });

        const contentType = res.headers.get("content-type") ?? "";
        let replyText = "";
        let replyEmotion: EmotionState | undefined;

        if (contentType.includes("text/event-stream") && res.body) {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";

          try {
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });

              const frames = buffer.split(/\r?\n\r?\n/);
              buffer = frames.pop() ?? "";

              for (const frame of frames) {
                for (const line of frame.split(/\r?\n/)) {
                  const trimmedLine = line.trim();
                  if (!trimmedLine.startsWith("data:")) continue;
                  const rawPayload = trimmedLine.slice(5).trim();
                  if (!rawPayload || rawPayload === "[DONE]") continue;

                  try {
                    const evt = JSON.parse(rawPayload) as {
                      type?: string;
                      text?: string;
                      reply?: string;
                      emotion?: EmotionState;
                    };
                    if (evt.type === "delta" && evt.text) {
                      replyText += evt.text;
                      if (!streamedAnyText) {
                        streamedAnyText = true;
                        setFallbackIsThinking(false);
                      }
                      upsertStreamingPatientMessage(replyText);
                    } else if (evt.type === "done") {
                      if (evt.reply) replyText = evt.reply;
                      if (evt.emotion) replyEmotion = evt.emotion;
                    }
                  } catch {
                    // Ignore malformed SSE event
                  }
                }
              }
            }
          } finally {
            reader.releaseLock();
          }

          if (!replyText) {
            replyText =
              "Could you ask that one more time? I want to make sure I understood you.";
          }
        } else {
          const data = (await res.json()) as {
            reply?: string;
            emotion?: EmotionState;
          };

          replyText =
            data.reply ??
            "Could you ask that one more time? I want to make sure I understood you.";
          replyEmotion = data.emotion;
        }

        if (replyEmotion) {
          setLocalFallbackEmotion(replyEmotion);
        }

        const patientMsg: ChatBubbleItem = {
          id: patientMsgId,
          speaker: "patient",
          text: replyText,
        };
        const updatedMessages = [...nextHistory, patientMsg];
        upsertStreamingPatientMessage(replyText);
        speakFallbackReply(replyText);
        runFactExtraction(updatedMessages);
      } catch {
        if (!streamedAnyText) {
          const fallbackText =
            "Sorry, I lost my train of thought for a second. Could you repeat that?";
          upsertStreamingPatientMessage(fallbackText);
          speakFallbackReply(fallbackText);
        }
      } finally {
        setFallbackIsThinking(false);
      }
    },
    [
      activeCase,
      difficulty,
      finalizedPatientTurnCount,
      isLiveSessionActive,
      isThinking,
      messages,
      profile,
      resumeClinicalOutputAudio,
      runFactExtraction,
      sendClinicalMessage,
      speakFallbackReply,
    ]
  );

  const toggleVoiceRecording = useCallback(() => {
    resumeClinicalOutputAudio();
    if (clinicalSession.isConnected) {
      toggleClinicalMuted();
      return;
    }
    if (!clinicalSession.isConnecting) {
      void startClinicalSession(
        applyVoiceOverrideToPayload(resolvedPayload, voiceOverride)
      );
    }
  }, [
    clinicalSession.isConnected,
    clinicalSession.isConnecting,
    resolvedPayload,
    resumeClinicalOutputAudio,
    startClinicalSession,
    toggleClinicalMuted,
    voiceOverride,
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
    const next = !audioEnabled;
    setAudioEnabled(next);
    setClinicalOutputMuted(!next);
    if (next) {
      resumeClinicalOutputAudio();
    }
  }, [audioEnabled, resumeClinicalOutputAudio, setClinicalOutputMuted]);

  const handleVoiceOverrideChange = useCallback(
    (nextVoice: CuratedGeminiVoiceName | null) => {
      setVoiceOverride(nextVoice);
      const historyTurns: VoiceHistoryTurn[] = messages
        .filter((m) => m.text.trim().length > 0)
        .map((m) => ({
          speaker: m.speaker === "doctor" ? "student" : "patient",
          text: m.text.trim(),
        }));
      const nextPayload = applyVoiceOverrideToPayload(
        resolvedPayload,
        nextVoice
      );
      void startClinicalSession(nextPayload, {
        historyTurns: historyTurns.length > 0 ? historyTurns : undefined,
        preserveTranscript: true,
      });
    },
    [messages, resolvedPayload, startClinicalSession]
  );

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
      sessionId,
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
      caseKey: activeCase?.key ?? storedSession?.caseKey ?? undefined,
      caseId: activeCase?.caseId ?? storedSession?.caseId,
      personalityId:
        activeCase?.personalityId ?? storedSession?.personalityId ?? undefined,
      patientCase: activeCase ?? storedSession?.patientCase ?? undefined,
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

    const evalCaseId = activeCase?.caseId ?? storedSession?.caseId;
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
    evaluationExtrasRef.current = evaluationExtras;
    setLocalStatus("completed");

    upsertChatSession({
      ...baseSession,
      metrics,
      ...evaluationExtras,
    });

    router.push(`/results?sessionId=${encodeURIComponent(sessionId)}`);
  }, [
    activeCase,
    clinicalSession.latencyMs,
    difficulty,
    emotion,
    endClinicalSession,
    facts,
    storedSession?.caseId,
    storedSession?.caseKey,
    storedSession?.patientCase,
    storedSession?.personalityId,
    messages,
    profile,
    router,
    sessionId,
  ]);

  const handleResetSession = useCallback(async () => {
    if (isResetting || deletedRef.current) return;
    setIsResetting(true);
    try {
      if (speakTimerRef.current) {
        clearTimeout(speakTimerRef.current);
        speakTimerRef.current = null;
      }

      resetChatSession(sessionId);
      setSessionRevision((r) => r + 1);

      const todayIso = new Date().toISOString().slice(0, 10);
      revealedFactIdsRef.current = [];
      elapsedSecondsRef.current = 0;
      statusRef.current = "in_progress";
      startedAtRef.current = todayIso;
      completedAtRef.current = undefined;
      metricsRef.current = undefined;
      evaluationExtrasRef.current = {};
      processedTurnIdsRef.current = new Set();
      wasSpeakingRef.current = false;
      isCompletingRef.current = false;
      startedPayloadKeyRef.current = null;

      setFallbackMessages([]);
      setExtraRevealedFactIds([]);
      setTickSeconds(0);
      setLocalStatus("in_progress");
      setLocalFallbackEmotion(null);
      setDraftText("");
      setPendingLiveTurnCount(null);
      setFallbackIsThinking(false);
      setFallbackIsSpeaking(false);
      setIsCompleting(false);
      setDefaultStartedAt(todayIso);

      clearHint();
      await resetClinicalSession();

      if (deletedRef.current) return;
      const payloadKey = `${sessionId}:${activeCase?.key ?? "fallback"}:${activeCase?.personalityId ?? ""}`;
      startedPayloadKeyRef.current = payloadKey;
      void startClinicalSession(
        applyVoiceOverrideToPayload(basePayload, voiceOverride)
      );
    } finally {
      setIsResetting(false);
    }
  }, [
    activeCase?.key,
    activeCase?.personalityId,
    basePayload,
    clearHint,
    isResetting,
    resetClinicalSession,
    sessionId,
    startClinicalSession,
    voiceOverride,
  ]);

  const handleDeleteSession = useCallback(() => {
    deletedRef.current = true;
    void endClinicalSession().catch(() => {});
    deleteChatSession(sessionId);
    router.push("/");
  }, [endClinicalSession, router, sessionId]);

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
    sessionId,
    profile,
    activeCase,
    facts,
    revealedFactIds,
    avatarMode,
    avatarUrl,
    avatarStageProps: clinicalSession.avatarStageProps,
    cameraView: clinicalSession.cameraView,
    setCameraView: clinicalSession.setCameraView,
    voiceStatus: clinicalSession.voiceStatus,
    voiceProvider: clinicalSession.provider,
    resolvedVoiceName,
    voiceOverride,
    handleVoiceOverrideChange,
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
    isMicMuted: clinicalSession.isMuted,
    isThinking,
    isSpeaking,
    audioEnabled,
    voiceError: clinicalSession.error,
    elapsedSeconds,
    isCompleting,
    isResetting,
    recoveryNotice,
    dismissRecoveryNotice,
    sendMessage,
    toggleVoiceRecording,
    handleModeChange,
    handleToggleAudio,
    handleCompleteSession,
    handleResetSession,
    handleDeleteSession,
  };
}
