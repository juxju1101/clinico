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
import type { ChatBubbleItem, InteractionMode } from "@/components/ui";
import type { EmotionState, FactItem } from "@/types/patient";

interface BrowserSpeechRecognitionEvent {
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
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

  useEffect(() => {
    if (!effectiveCaseKey) return;
    if (
      activeCase &&
      activeCase.key === effectiveCaseKey &&
      (!effectivePersonalityId ||
        activeCase.personalityId === effectivePersonalityId)
    ) {
      return;
    }
    let cancelled = false;
    void loadProductionCaseClient(
      effectiveCaseKey,
      effectivePersonalityId ?? undefined
    ).then((loaded) => {
      if (!cancelled && loaded) {
        setActiveCase(loaded);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeCase, effectiveCaseKey, effectivePersonalityId]);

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
  const [messages, setMessages] = useState<ChatBubbleItem[]>(
    () =>
      initialStored?.messages ?? [
        {
          id: "opening-line",
          speaker: "patient",
          text: profile.openingLine,
        },
      ]
  );
  const [emotion, setEmotion] = useState<EmotionState>(
    () => initialStored?.emotion ?? profile.initialEmotion
  );
  const [draftText, setDraftText] = useState("");
  const [interimVoiceText, setInterimVoiceText] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(
    () => initialStored?.elapsedSeconds ?? 0
  );

  const [startedAt] = useState<string>(
    () => initialStored?.startedAt ?? new Date().toISOString().slice(0, 10)
  );
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const speakTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const elapsedSecondsRef = useRef<number>(elapsedSeconds);
  const statusRef = useRef<ChatSessionStatus>(status);
  const startedAtRef = useRef<string>(startedAt);
  const completedAtRef = useRef<string | undefined>(initialStored?.completedAt);
  const metricsRef = useRef<SessionPerformanceMetrics | undefined>(
    initialStored?.metrics
  );

  useEffect(() => {
    elapsedSecondsRef.current = elapsedSeconds;
  }, [elapsedSeconds]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    startedAtRef.current = startedAt;
  }, [startedAt]);

  // Elapsed timer
  useEffect(() => {
    const id = setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(id);
  }, []);

  // Persist session updates on conversation/status changes and unmount
  useEffect(() => {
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
  ]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (speakTimerRef.current) clearTimeout(speakTimerRef.current);
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const speakReply = useCallback(
    (text: string) => {
      if (speakTimerRef.current) {
        clearTimeout(speakTimerRef.current);
      }
      setIsSpeaking(true);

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
          utterance.onend = () => setIsSpeaking(false);
          utterance.onerror = () => setIsSpeaking(false);
          window.speechSynthesis.speak(utterance);
          speakTimerRef.current = setTimeout(
            () => setIsSpeaking(false),
            fallbackDuration + 2500
          );
          return;
        } catch {
          // Fall through to visual lip-sync timer
        }
      }

      speakTimerRef.current = setTimeout(
        () => setIsSpeaking(false),
        fallbackDuration
      );
    },
    [audioEnabled]
  );

  const sendMessage = useCallback(
    async (rawText: string, via: InteractionMode) => {
      const trimmed = rawText.trim();
      if (!trimmed || isThinking) return;

      const userMsg: ChatBubbleItem = {
        id: crypto.randomUUID(),
        speaker: "doctor",
        text: trimmed,
      };

      const nextHistory = [...messages, userMsg];
      setMessages(nextHistory);
      setStatus("in_progress");
      if (via === "write") setDraftText("");
      setInterimVoiceText("");
      setIsThinking(true);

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
          setEmotion(data.emotion);
        }

        const updatedMessages: ChatBubbleItem[] = [
          ...nextHistory,
          { id: crypto.randomUUID(), speaker: "patient", text: replyText },
        ];
        setMessages(updatedMessages);
        setIsThinking(false);
        speakReply(replyText);

        // Trigger incremental fact extraction when backed by a PatientCaseV1
        if (activeCase?.key) {
          void fetch("/api/engine/extract-facts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              caseKey: activeCase.key,
              transcript: updatedMessages.map((m) => ({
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
        }
      } catch {
        setIsThinking(false);
        const fallbackText =
          "Sorry, I lost my train of thought for a second. Could you repeat that?";
        setMessages((prev) => [
          ...prev,
          { id: crypto.randomUUID(), speaker: "patient", text: fallbackText },
        ]);
        speakReply(fallbackText);
      }
    },
    [activeCase, difficulty, isThinking, messages, profile, speakReply]
  );

  const toggleVoiceRecording = useCallback(() => {
    setVoiceError(null);

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      if (interimVoiceText.trim()) {
        void sendMessage(interimVoiceText, "talk");
      }
      return;
    }

    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechRec = win.SpeechRecognition ?? win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceError(
        "Voice recognition is unavailable in this browser. Switch to Write mode below."
      );
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = "en-US";
      recognition.interimResults = true;
      recognition.continuous = false;

      let latestTranscript = "";

      recognition.onresult = (event) => {
        let combined = "";
        let hasFinal = false;
        for (let i = 0; i < event.results.length; i++) {
          const result = event.results[i];
          combined += result[0]?.transcript ?? "";
          if (result.isFinal) hasFinal = true;
        }
        latestTranscript = combined.trim();
        setInterimVoiceText(latestTranscript);
        if (hasFinal && latestTranscript) {
          recognition.stop();
          setIsListening(false);
          void sendMessage(latestTranscript, "talk");
          latestTranscript = "";
        }
      };

      recognition.onerror = () => {
        setIsListening(false);
        setVoiceError(
          "Could not access microphone. You can switch to Write mode anytime."
        );
      };

      recognition.onend = () => {
        setIsListening(false);
        if (latestTranscript) {
          void sendMessage(latestTranscript, "talk");
          latestTranscript = "";
        }
      };

      recognitionRef.current = recognition;
      setInterimVoiceText("");
      setIsListening(true);
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceError("Could not start microphone. Try Write mode instead.");
    }
  }, [interimVoiceText, isListening, sendMessage]);

  const handleModeChange = useCallback(
    (nextMode: InteractionMode) => {
      if (nextMode === "write" && isListening) {
        recognitionRef.current?.stop();
        setIsListening(false);
      }
      setMode(nextMode);
    },
    [isListening]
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
        setIsSpeaking(false);
      }
      return next;
    });
  }, []);

  const handleCompleteSession = useCallback(() => {
    const completedAt = new Date().toISOString().slice(0, 10);
    const baseSession: StoredChatSession = {
      id: sessionId,
      roleId: profile.roleId,
      roleName: profile.roleName,
      patientName: profile.patientName,
      patientMeta: profile.patientMeta,
      difficulty,
      status: "completed",
      elapsedSeconds,
      updatedAt: "Just now",
      startedAt,
      completedAt,
      emotion,
      messages,
    };
    const metrics = resolveSessionMetrics(baseSession);

    statusRef.current = "completed";
    startedAtRef.current = startedAt;
    completedAtRef.current = completedAt;
    metricsRef.current = metrics;
    setStatus("completed");

    upsertChatSession({
      ...baseSession,
      metrics,
    });
    router.push(`/results?sessionId=${encodeURIComponent(sessionId)}`);
  }, [
    difficulty,
    elapsedSeconds,
    emotion,
    messages,
    profile,
    router,
    sessionId,
    startedAt,
  ]);

  const avatarMode: "avatar" | "audio_only" =
    activeCase && !activeCase.presentation.avatar.supported
      ? "audio_only"
      : "avatar";
  const avatarUrl = activeCase?.presentation.avatar.supported
    ? activeCase.presentation.avatar.avatarUrl
    : undefined;

  return {
    profile,
    activeCase,
    facts,
    revealedFactIds,
    avatarMode,
    avatarUrl,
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
    voiceError,
    elapsedSeconds,
    sendMessage,
    toggleVoiceRecording,
    handleModeChange,
    handleToggleAudio,
    handleCompleteSession,
  };
}
