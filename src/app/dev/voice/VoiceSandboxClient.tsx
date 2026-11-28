"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  Bot,
  ChevronDown,
  ChevronUp,
  Mic,
  MicOff,
  Moon,
  RefreshCw,
  SlidersHorizontal,
  Sun,
} from "lucide-react";
import type { NewCaseRow } from "@/db/schema";
import type {
  AvatarConfig,
  AvatarController,
  AvatarGesture,
  AvatarMood,
} from "@/modules/avatar/types";
import { compilePatientPrompt } from "@/modules/patient-engine/promptBuilder";
import {
  ZERO_AUDIO_BANDS,
  isPlaceholderTranscriptText,
  resolveGeminiVoiceName,
  resolveOpenAIVoiceName,
  useVoiceSession,
  type AudioVisemeBands,
  type VoiceConfigResponse,
  type VoiceEmotion,
  type VoiceEmotionEvent,
  type VoiceProvider,
} from "@/modules/voice";
import { AveliosLogo } from "@/components/avelios/AveliosLogo";
import {
  ClinicalBadge,
  ClinicalSelect,
  SectionMicroLabel,
  type ClinicalBadgeTone,
} from "@/components/avelios/AveliosPrimitives";
import { AnamnesePanel } from "@/components/avelios/AnamnesePanel";
import {
  VoiceTranscriptPanel,
  type TranscriptLogEntry,
} from "@/components/avelios/VoiceTranscriptPanel";

const AvatarView = dynamic(
  () =>
    import("@/modules/avatar/AvatarView").then((module) => module.AvatarView),
  { ssr: false }
);

const AVATAR_CAMERA_VIEWS = ["head", "upper", "mid", "full"] as const;
type AvatarCameraView = (typeof AVATAR_CAMERA_VIEWS)[number];

const AVATAR_MOODS: AvatarMood[] = [
  "neutral",
  "happy",
  "sad",
  "angry",
  "fear",
  "disgust",
  "pain",
  "anxious",
  "tired",
];

const QUICK_GESTURES: { id: AvatarGesture; label: string }[] = [
  { id: "wince", label: "Wince" },
  { id: "grimace", label: "Grimace" },
  { id: "cough", label: "Cough" },
  { id: "sigh", label: "Sigh" },
  { id: "nod", label: "Nod" },
  { id: "shake_head", label: "Shake" },
];

const DEFAULT_AVATAR_URL = "/avatars/brunette.glb";

function bodyForCaseSex(sex?: string): "M" | "F" {
  return sex === "male" ? "M" : "F";
}

function formatPatientHeaderName(fullName?: string): string {
  if (!fullName) return "Patient, Unbekannt";
  const parts = fullName.trim().split(/\s+/);
  if (parts.length < 2) return fullName;
  const last = parts[parts.length - 1];
  const first = parts.slice(0, -1).join(" ");
  return `${last}, ${first}`;
}

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function voiceEmotionToAvatarMood(emotion: VoiceEmotion): {
  mood: AvatarMood;
  intensity: number;
} {
  switch (emotion) {
    case "calm":
      return { mood: "neutral", intensity: 1 };
    case "anxious":
      return { mood: "anxious", intensity: 0.85 };
    case "defensive":
      return { mood: "angry", intensity: 0.5 };
    case "in_pain":
      return { mood: "pain", intensity: 1 };
    case "relieved":
      return { mood: "happy", intensity: 0.75 };
  }
}

interface VoiceHealthResponse {
  ok: boolean;
  provider: VoiceProvider;
  model: string;
  latencyMs: number;
  error?: string;
}

const GEMINI_VOICES = [
  "Aoede",
  "Kore",
  "Puck",
  "Charon",
  "Fenrir",
  "Orus",
  "Zephyr",
  "Leda",
] as const;

const OPENAI_VOICES = [
  "ash",
  "ballad",
  "shimmer",
  "alloy",
  "coral",
  "echo",
  "sage",
  "verse",
] as const;

const QUICK_PROMPT_PILLS = [
  "What brings you in today?",
  "Can you describe the tightness? Does it spread anywhere?",
  "Are you taking any regular medication?",
  "Be honest with me—do you smoke or drink?",
  "How long has this been going on?",
] as const;

const INITIAL_AUTOPILOT_GREETING =
  "Hi there, I'm Dr. Taylor. What brings you in today?";
const AUTOPILOT_MAX_TURNS = 8;
const AUTOPILOT_WAIT_MS = 1200;

const GESTURE_BY_VOICE_EMOTION: Partial<Record<VoiceEmotion, AvatarGesture>> = {
  in_pain: "wince",
  anxious: "look_away",
  relieved: "sigh",
  defensive: "shake_head",
};

const EMOTION_TONES: Record<VoiceEmotion, ClinicalBadgeTone> = {
  calm: "mint",
  anxious: "warning",
  defensive: "warning",
  in_pain: "danger",
  relieved: "blue",
};

export function VoiceSandboxClient({ cases }: { cases: NewCaseRow[] }) {
  // Theme: Dark default + 1-click Light switch
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  const [selectedCaseId, setSelectedCaseId] = useState<string>(
    cases[0]?.id ?? ""
  );
  const selectedCase = useMemo(
    () => cases.find((c) => c.id === selectedCaseId) ?? cases[0],
    [cases, selectedCaseId]
  );

  // Server config & health
  const [serverConfig, setServerConfig] = useState<VoiceConfigResponse | null>(
    null
  );
  const [health, setHealth] = useState<VoiceHealthResponse | null>(null);
  const [healthLoading, setHealthLoading] = useState<boolean>(false);

  // Local provider override ('gemini' | 'openai')
  const [providerOverride, setProviderOverride] = useState<
    VoiceProvider | undefined
  >(undefined);

  // Voice selection
  const [selectedVoice, setSelectedVoice] = useState<string>(
    selectedCase?.persona.voice ?? "Aoede"
  );

  // Telemetry & logs
  const [latencySamples, setLatencySamples] = useState<number[]>([]);
  const [emotionEvents, setEmotionEvents] = useState<VoiceEmotionEvent[]>([]);
  const [customUtterance, setCustomUtterance] = useState<string>("");
  const [showPromptPreview, setShowPromptPreview] = useState<boolean>(false);
  const [liveBands, setLiveBands] = useState<AudioVisemeBands>(ZERO_AUDIO_BANDS);
  const [silenceNudgeEnabled, setSilenceNudgeEnabled] =
    useState<boolean>(false);

  // Session timer (seconds)
  const [elapsedSec, setElapsedSec] = useState<number>(0);

  // Avatar customization controls (collapsed by default)
  const [avatarView, setAvatarView] = useState<AvatarCameraView>("upper");
  const [avatarBodyOverride, setAvatarBodyOverride] = useState<
    "auto" | "F" | "M"
  >("auto");
  const [avatarUrl, setAvatarUrl] = useState<string>(DEFAULT_AVATAR_URL);
  const [avatarUrlDraft, setAvatarUrlDraft] =
    useState<string>(DEFAULT_AVATAR_URL);
  const [avatarMood, setAvatarMood] = useState<AvatarMood>("neutral");
  const [avatarIntensity, setAvatarIntensity] = useState<number>(1);
  const [showAvatarDrawer, setShowAvatarDrawer] = useState<boolean>(false);

  // Auto-Doctor Autopilot state
  const [autopilotActive, setAutopilotActive] = useState<boolean>(false);
  const [autopilotTurn, setAutopilotTurn] = useState<number>(0);
  const [autopilotStatus, setAutopilotStatus] = useState<string>("Bereit");
  const [autopilotError, setAutopilotError] = useState<string | null>(null);

  const avatarControllerRef = useRef<AvatarController | null>(null);
  const lastVoiceEmotionRef = useRef<VoiceEmotion | null>(null);

  const handleEmotionEvent = useCallback((evt: VoiceEmotionEvent) => {
    setEmotionEvents((prev) => [...prev, evt]);
    const { mood, intensity } = voiceEmotionToAvatarMood(evt.emotion);
    setAvatarMood(mood);
    setAvatarIntensity(intensity);
    avatarControllerRef.current?.setMood(mood, intensity);
    if (evt.emotion !== lastVoiceEmotionRef.current) {
      lastVoiceEmotionRef.current = evt.emotion;
      const gesture = GESTURE_BY_VOICE_EMOTION[evt.emotion];
      if (gesture) {
        avatarControllerRef.current?.playGesture(gesture);
      }
    }
  }, []);

  const handleLatencyEvent = useCallback((ms: number) => {
    setLatencySamples((prev) => [...prev, ms]);
  }, []);

  const session = useVoiceSession({
    providerOverride,
    initialMuted: true,
    enableSpacebarPtt: true,
    silenceNudgeMs: silenceNudgeEnabled ? 12000 : undefined,
    onEmotion: handleEmotionEvent,
    onLatency: handleLatencyEvent,
  });

  // Live session timer
  useEffect(() => {
    if (!session.isConnected) return;
    const interval = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [session.isConnected]);

  const activeProvider: VoiceProvider =
    providerOverride ?? serverConfig?.provider ?? session.provider;

  const voiceOptions =
    activeProvider === "openai" ? OPENAI_VOICES : GEMINI_VOICES;

  const resolvedVoice = useMemo(() => {
    return activeProvider === "openai"
      ? resolveOpenAIVoiceName(selectedVoice)
      : resolveGeminiVoiceName(selectedVoice);
  }, [activeProvider, selectedVoice]);

  const compiledPrompt = useMemo(() => {
    if (!selectedCase) return "";
    return compilePatientPrompt(selectedCase);
  }, [selectedCase]);

  const avgLatencyMs = useMemo(() => {
    if (latencySamples.length === 0) return null;
    const sum = latencySamples.reduce((acc, v) => acc + v, 0);
    return Math.round(sum / latencySamples.length);
  }, [latencySamples]);

  const logEntries = useMemo<TranscriptLogEntry[]>(() => {
    const items: TranscriptLogEntry[] = [
      ...session.transcript
        .filter((t) => !isPlaceholderTranscriptText(t.text))
        .map((t) => ({
          kind: "transcript" as const,
          id: t.id,
          speaker: t.speaker,
          text: t.text,
          isFinal: t.isFinal,
          source: t.source,
          timestamp: t.timestamp,
        })),
      ...emotionEvents.map((e, idx) => ({
        kind: "emotion" as const,
        id: `emotion-${e.timestamp}-${idx}`,
        emotion: e.emotion,
        reason: e.reason,
        timestamp: e.timestamp,
      })),
    ];
    items.sort((a, b) => a.timestamp - b.timestamp);
    return items;
  }, [session.transcript, emotionEvents]);

  const combinedTranscriptText = useMemo(
    () => session.transcript.map((t) => t.text).join(" "),
    [session.transcript]
  );

  const avatarMoodRef = useRef<AvatarMood>(avatarMood);
  const avatarIntensityRef = useRef<number>(avatarIntensity);
  useEffect(() => {
    avatarMoodRef.current = avatarMood;
    avatarIntensityRef.current = avatarIntensity;
  }, [avatarMood, avatarIntensity]);

  const latestPatientTextRef = useRef<string>("");
  useEffect(() => {
    for (let i = session.transcript.length - 1; i >= 0; i--) {
      if (session.transcript[i].speaker === "patient") {
        latestPatientTextRef.current = session.transcript[i].text;
        return;
      }
    }
    latestPatientTextRef.current = "";
  }, [session.transcript]);

  const resolvedAvatarBody: "M" | "F" =
    avatarBodyOverride === "auto"
      ? bodyForCaseSex(selectedCase?.persona.sex)
      : avatarBodyOverride;

  const avatarConfig = useMemo<AvatarConfig>(
    () => ({
      url: avatarUrl,
      body: resolvedAvatarBody,
      cameraView: avatarView,
      mood: avatarMood,
    }),
    [avatarUrl, resolvedAvatarBody, avatarView, avatarMood]
  );

  const handleAvatarReady = useCallback((controller: AvatarController) => {
    avatarControllerRef.current = controller;
    controller.setMood(avatarMoodRef.current, avatarIntensityRef.current);
  }, []);

  const applyAvatarMood = useCallback(
    (nextMood: AvatarMood, nextIntensity = avatarIntensityRef.current) => {
      setAvatarMood(nextMood);
      setAvatarIntensity(nextIntensity);
      avatarControllerRef.current?.setMood(nextMood, nextIntensity);
    },
    []
  );

  const triggerAvatarGesture = useCallback((gesture: AvatarGesture) => {
    avatarControllerRef.current?.playGesture(gesture);
  }, []);

  // 60fps multi-band speech telemetry + multi-viseme lip-sync
  useEffect(() => {
    let rafId = 0;
    const tick = () => {
      const bands = session.audioBandsRef.current;
      setLiveBands(bands);
      avatarControllerRef.current?.setAudioBands(
        {
          rms: Math.min(1, bands.rms * 1.45),
          low: bands.low,
          mid: bands.mid,
          high: bands.high,
        },
        latestPatientTextRef.current
      );
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [session.audioBandsRef]);

  const fetchConfigAndHealth = useCallback(async () => {
    setHealthLoading(true);
    try {
      const [configRes, healthRes] = await Promise.all([
        fetch("/api/voice/config", { cache: "no-store" }),
        fetch("/api/voice/health", { cache: "no-store" }),
      ]);
      if (configRes.ok) {
        const cfg = (await configRes.json()) as VoiceConfigResponse;
        setServerConfig(cfg);
      }
      const healthData = (await healthRes.json()) as VoiceHealthResponse;
      setHealth(healthData);
    } catch (err) {
      setHealth({
        ok: false,
        provider: activeProvider,
        model: "unknown",
        latencyMs: 0,
        error: err instanceof Error ? err.message : "Health check failed.",
      });
    } finally {
      setHealthLoading(false);
    }
  }, [activeProvider]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/voice/config", { cache: "no-store" }),
      fetch("/api/voice/health", { cache: "no-store" }),
    ])
      .then(async ([configRes, healthRes]) => {
        if (cancelled) return;
        if (configRes.ok) {
          const cfg = (await configRes.json()) as VoiceConfigResponse;
          if (!cancelled) setServerConfig(cfg);
        }
        const healthData = (await healthRes.json()) as VoiceHealthResponse;
        if (!cancelled) setHealth(healthData);
      })
      .catch((err) => {
        if (cancelled) return;
        setHealth({
          ok: false,
          provider: "gemini",
          model: "unknown",
          latencyMs: 0,
          error: err instanceof Error ? err.message : "Health check failed.",
        });
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleCaseChange = (caseId: string) => {
    setSelectedCaseId(caseId);
    const nextCase = cases.find((c) => c.id === caseId);
    if (nextCase?.persona.voice) {
      setSelectedVoice(nextCase.persona.voice);
    }
  };

  const handleProviderSwap = async (next: VoiceProvider) => {
    if (session.isConnected || session.isConnecting) {
      await session.disconnect().catch(() => {});
    }
    setProviderOverride(next);
    setSelectedVoice((prev) =>
      next === "openai"
        ? resolveOpenAIVoiceName(prev)
        : resolveGeminiVoiceName(prev)
    );
  };

  const handleConnect = async () => {
    if (!selectedCase) return;
    setAutopilotError(null);
    setElapsedSec(0);
    await session.connect({
      systemPrompt: compiledPrompt,
      voiceName: resolvedVoice,
      caseId: selectedCase.id,
      initialMuted: session.isMuted,
    });
  };

  const handleDisconnect = async () => {
    stopAutopilot();
    await session.disconnect();
  };

  const handleClearLogs = () => {
    session.clearTranscript();
    setEmotionEvents([]);
    setLatencySamples([]);
  };

  const sendUtterance = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (!session.isConnected) {
      await handleConnect();
    }
    await session.sendText(trimmed);
  };

  // --- Auto-Doctor Autopilot State Machine ---
  const autopilotRunIdRef = useRef<number>(0);
  const autopilotWaitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const autopilotAbortRef = useRef<AbortController | null>(null);
  const autopilotInFlightRef = useRef<boolean>(false);
  const prevIsSpeakingRef = useRef<boolean>(false);
  const transcriptRef = useRef(session.transcript);
  useEffect(() => {
    transcriptRef.current = session.transcript;
  }, [session.transcript]);

  const stopAutopilot = useCallback(() => {
    autopilotRunIdRef.current++;
    if (autopilotWaitTimerRef.current !== null) {
      clearTimeout(autopilotWaitTimerRef.current);
      autopilotWaitTimerRef.current = null;
    }
    if (autopilotAbortRef.current) {
      autopilotAbortRef.current.abort();
      autopilotAbortRef.current = null;
    }
    autopilotInFlightRef.current = false;
    setAutopilotActive(false);
    setAutopilotStatus("Gestoppt");
  }, []);

  const startAutopilot = async () => {
    if (!selectedCase) return;
    stopAutopilot();

    const runId = ++autopilotRunIdRef.current;
    setAutopilotActive(true);
    setAutopilotTurn(0);
    setAutopilotError(null);
    setAutopilotStatus("Verbinde...");

    try {
      if (!session.isConnected) {
        setElapsedSec(0);
        await session.connect({
          systemPrompt: compiledPrompt,
          voiceName: resolvedVoice,
          caseId: selectedCase.id,
          initialMuted: true,
        });
      }

      if (runId !== autopilotRunIdRef.current) return;

      setAutopilotTurn(1);
      setAutopilotStatus("Turn 1/8 · Begrüßung");
      await session.sendText(INITIAL_AUTOPILOT_GREETING);

      if (runId !== autopilotRunIdRef.current) return;
      setAutopilotStatus("Turn 1/8 · Patient spricht");
    } catch (err) {
      if (runId !== autopilotRunIdRef.current) return;
      setAutopilotError(
        err instanceof Error ? err.message : "Failed to start Auto-Doctor."
      );
      setAutopilotActive(false);
      setAutopilotStatus("Fehler");
    }
  };

  useEffect(() => {
    const wasSpeaking = prevIsSpeakingRef.current;
    prevIsSpeakingRef.current = session.isSpeaking;

    if (!autopilotActive || !session.isConnected) return;
    if (!(wasSpeaking && !session.isSpeaking)) return;
    if (autopilotInFlightRef.current) return;

    const runId = autopilotRunIdRef.current;

    if (autopilotTurn >= AUTOPILOT_MAX_TURNS) {
      autopilotWaitTimerRef.current = setTimeout(() => {
        autopilotWaitTimerRef.current = null;
        if (runId !== autopilotRunIdRef.current) return;
        setAutopilotActive(false);
        setAutopilotStatus(
          `Abgeschlossen (${AUTOPILOT_MAX_TURNS}/${AUTOPILOT_MAX_TURNS})`
        );
      }, 0);
      return;
    }

    const nextTurn = autopilotTurn + 1;
    autopilotInFlightRef.current = true;

    autopilotWaitTimerRef.current = setTimeout(async () => {
      autopilotWaitTimerRef.current = null;
      if (runId !== autopilotRunIdRef.current) return;

      setAutopilotStatus(`Turn ${nextTurn}/${AUTOPILOT_MAX_TURNS} · Frage...`);

      const controller = new AbortController();
      autopilotAbortRef.current = controller;

      try {
        const res = await fetch("/api/dev/voice-autopilot", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            transcript: transcriptRef.current.map((t) => ({
              speaker: t.speaker,
              text: t.text,
            })),
            caseSummary: selectedCase
              ? {
                  name: selectedCase.persona.name,
                  department: selectedCase.department,
                  setting: selectedCase.medicalTruth.setting,
                }
              : undefined,
            turnNumber: nextTurn,
            maxTurns: AUTOPILOT_MAX_TURNS,
          }),
        });

        const data = (await res.json()) as {
          question?: string;
          error?: string;
        };

        if (runId !== autopilotRunIdRef.current) return;

        if (!res.ok || !data.question) {
          throw new Error(
            data.error || `Autopilot request failed (HTTP ${res.status}).`
          );
        }

        setAutopilotTurn(nextTurn);
        setAutopilotStatus(`Turn ${nextTurn}/${AUTOPILOT_MAX_TURNS} · Sende`);
        await session.sendText(data.question);

        if (runId !== autopilotRunIdRef.current) return;
        setAutopilotStatus(
          `Turn ${nextTurn}/${AUTOPILOT_MAX_TURNS} · Patient spricht`
        );
      } catch (err) {
        if (controller.signal.aborted || runId !== autopilotRunIdRef.current) {
          return;
        }
        setAutopilotError(
          err instanceof Error ? err.message : "Auto-Doctor turn failed."
        );
        setAutopilotActive(false);
        setAutopilotStatus("Fehler");
      } finally {
        if (autopilotAbortRef.current === controller) {
          autopilotAbortRef.current = null;
        }
        autopilotInFlightRef.current = false;
      }
    }, AUTOPILOT_WAIT_MS);
  }, [autopilotActive, autopilotTurn, selectedCase, session]);

  useEffect(() => {
    return () => {
      stopAutopilot();
    };
  }, [stopAutopilot]);

  const careModeTag =
    selectedCase?.department === "ER" ? "STATIONÄR" : "AMBULANT";
  const patientSexCode =
    selectedCase?.persona.sex === "male"
      ? "M"
      : selectedCase?.persona.sex === "female"
        ? "W"
        : "D";
  const formattedDuration = formatDuration(elapsedSec);
  const micActive = session.isPttActive || !session.isMuted;

  return (
    <div
      data-theme={theme}
      className="avelios-theme h-screen flex flex-col overflow-hidden font-sans"
      style={{
        backgroundColor: "var(--av-bg)",
        color: "var(--av-text)",
      }}
    >
      {/* 1. Top Bar (56px height, 1px hairline border-b) */}
      <header
        className="h-14 shrink-0 border-b px-5 flex items-center justify-between gap-3"
        style={{
          backgroundColor: "var(--av-surface)",
          borderColor: "var(--av-border)",
        }}
      >
        {/* Left: Avelios Mark + Divider + Patient Clinical Header Strip */}
        <div className="flex items-center gap-3 min-w-0">
          <AveliosLogo />

          <div
            className="h-6 w-px shrink-0"
            style={{ backgroundColor: "var(--av-border)" }}
          />

          {selectedCase && (
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="text-sm font-semibold tracking-[-0.02em] truncate"
                style={{
                  color: "var(--av-text)",
                  fontFamily: "var(--font-heading)",
                }}
              >
                {formatPatientHeaderName(selectedCase.persona.name)}
              </span>
              <span
                className="text-xs font-mono tabular-nums shrink-0"
                style={{ color: "var(--av-text-muted)" }}
              >
                · {patientSexCode} · {selectedCase.persona.age} J.
              </span>
              <div className="hidden xl:flex items-center gap-1.5 shrink-0">
                <ClinicalBadge tone="blue">{careModeTag}</ClinicalBadge>
                <ClinicalBadge tone="neutral">
                  {selectedCase.department}
                </ClinicalBadge>
                <ClinicalBadge tone={EMOTION_TONES[session.emotion]}>
                  {session.emotion}
                </ClinicalBadge>
              </div>
            </div>
          )}
        </div>

        {/* Right: Case, Voice, Provider, Dark/Light Switch, Primary CTA */}
        <div className="flex items-center gap-2 shrink-0">
          <ClinicalSelect
            id="case-select"
            ariaLabel="Patientenfall auswählen"
            value={selectedCaseId}
            onChange={handleCaseChange}
            disabled={session.isConnected || session.isConnecting}
            className="max-w-[190px]"
          >
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.persona.name} ({c.department})
              </option>
            ))}
          </ClinicalSelect>

          <ClinicalSelect
            id="voice-select"
            ariaLabel="Stimme auswählen"
            value={resolvedVoice}
            onChange={setSelectedVoice}
            disabled={session.isConnected || session.isConnecting}
            className="w-[100px] font-mono"
          >
            {voiceOptions.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </ClinicalSelect>

          <ClinicalSelect
            id="provider-select"
            ariaLabel="Voice Provider"
            value={activeProvider}
            onChange={(val) => void handleProviderSwap(val as VoiceProvider)}
            className="w-[96px] font-mono"
          >
            <option value="gemini">gemini</option>
            <option value="openai">openai</option>
          </ClinicalSelect>

          {/* Dark / Light Mode Toggle */}
          <div
            className="inline-flex items-center rounded-lg p-0.5 h-8"
            style={{
              backgroundColor: "var(--av-surface-subtle)",
            }}
            role="group"
            aria-label="Darstellung wechseln"
          >
            <button
              type="button"
              onClick={() => setTheme("dark")}
              title="Dark Mode"
              style={{
                backgroundColor:
                  theme === "dark" ? "var(--av-surface)" : "transparent",
                color:
                  theme === "dark"
                    ? "var(--av-text)"
                    : "var(--av-text-muted)",
              }}
              className="h-7 w-7 inline-flex items-center justify-center rounded-md transition-colors cursor-pointer"
            >
              <Moon className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setTheme("light")}
              title="Light Mode"
              style={{
                backgroundColor:
                  theme === "light" ? "var(--av-surface)" : "transparent",
                color:
                  theme === "light"
                    ? "var(--av-text)"
                    : "var(--av-text-muted)",
              }}
              className="h-7 w-7 inline-flex items-center justify-center rounded-md transition-colors cursor-pointer"
            >
              <Sun className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Primary CTA: Sitzung starten / Beenden */}
          {!session.isConnected && !session.isReconnecting ? (
            <button
              type="button"
              onClick={() => void handleConnect()}
              disabled={session.isConnecting || !selectedCase}
              className="h-8 px-4 rounded-full bg-[#C2F038] hover:bg-[#D1F75E] text-[#0B0E11] text-sm font-medium transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {session.isConnecting ? "Verbinde..." : "Sitzung starten"}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleDisconnect()}
              style={{
                backgroundColor: "var(--av-danger-soft)",
                borderColor: "var(--av-danger-border)",
                color: "var(--av-danger)",
              }}
              className="h-8 px-4 rounded-md border text-sm font-medium transition-colors hover:opacity-90 cursor-pointer whitespace-nowrap"
            >
              {session.isReconnecting ? "Trennen..." : "Beenden"}
            </button>
          )}
        </div>
      </header>

      {/* Inline Error Banner (if any) */}
      {(session.error || autopilotError || (health && !health.ok && health.error)) && (
        <div
          className="px-4 py-1.5 border-b text-xs flex items-center justify-between gap-4 shrink-0"
          style={{
            backgroundColor: "var(--av-danger-soft)",
            borderColor: "var(--av-danger-border)",
            color: "var(--av-danger)",
          }}
        >
          <span className="truncate">
            <strong className="font-semibold">Systemhinweis:</strong>{" "}
            {autopilotError ?? session.error ?? health?.error}
          </span>
          {autopilotError && (
            <button
              type="button"
              onClick={() => setAutopilotError(null)}
              className="underline cursor-pointer shrink-0"
            >
              Schließen
            </button>
          )}
        </div>
      )}

      {/* 2. 3-Column Architectural KIS Grid */}
      <main
        className="flex-1 min-h-0 grid grid-cols-12 divide-x"
        style={{ borderColor: "var(--av-border)" }}
      >
        {/* Left Column (col-span-5): 3D Patient Stage & Clinical Telemetry */}
        <section
          className="col-span-5 flex flex-col h-full min-h-0"
          style={{
            borderColor: "var(--av-border)",
            backgroundColor: "var(--av-bg)",
          }}
        >
          {/* 3D Clinical Viewport */}
          <div className="flex-1 min-h-0 p-4 flex flex-col gap-3">
            <div
              className="relative flex-1 min-h-[240px] rounded-lg border overflow-hidden"
              style={{
                borderColor: "var(--av-border)",
                backgroundColor: "var(--av-surface)",
                backgroundImage:
                  "linear-gradient(to right, var(--av-grid-line) 1px, transparent 1px), linear-gradient(to bottom, var(--av-grid-line) 1px, transparent 1px)",
                backgroundSize: "40px 40px",
              }}
            >
              {/* Subtle Architectural Corner Crosshairs */}
              <div
                className="pointer-events-none absolute top-2 left-2 h-3 w-3 border-t border-l z-10"
                style={{ borderColor: "var(--av-label)" }}
              />
              <div
                className="pointer-events-none absolute top-2 right-2 h-3 w-3 border-t border-r z-10"
                style={{ borderColor: "var(--av-label)" }}
              />
              <div
                className="pointer-events-none absolute bottom-2 left-2 h-3 w-3 border-b border-l z-10"
                style={{ borderColor: "var(--av-label)" }}
              />
              <div
                className="pointer-events-none absolute bottom-2 right-2 h-3 w-3 border-b border-r z-10"
                style={{ borderColor: "var(--av-label)" }}
              />

              {/* Top Overlay Status Line */}
              <div className="absolute top-3 left-3 right-3 z-10 flex items-center justify-between gap-2 pointer-events-none">
                <div
                  className="inline-flex items-center gap-2 rounded-md px-2.5 py-1 text-xs font-mono tabular-nums"
                  style={{
                    backgroundColor: "var(--av-bg)",
                    color: "var(--av-text)",
                  }}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{
                      backgroundColor: session.isConnected
                        ? "var(--av-danger)"
                        : "var(--av-label)",
                    }}
                  />
                  <span>{formattedDuration}</span>
                  <span style={{ color: "var(--av-border)" }}>|</span>
                  <span style={{ color: "var(--av-text-muted)" }}>
                    {session.isSpeaking ? "SPEAKING" : session.status.toUpperCase()}
                  </span>
                </div>

                <div
                  className="inline-flex items-center gap-2 rounded-md px-2.5 py-1 text-xs font-mono tabular-nums"
                  style={{
                    backgroundColor: "var(--av-bg)",
                    color: "var(--av-text-muted)",
                  }}
                >
                  <span>
                    {session.latencyMs !== null
                      ? `${Math.round(session.latencyMs)} ms`
                      : avgLatencyMs !== null
                        ? `${avgLatencyMs} ms`
                        : "— ms"}
                  </span>
                </div>
              </div>

              {/* 3D Avatar Canvas */}
              <AvatarView
                config={avatarConfig}
                onReady={handleAvatarReady}
                className="h-full w-full"
              />
            </div>

            {/* Bottom Control Bar: Hold Space / Mikrofon + Auto-Doctor */}
            <div className="grid grid-cols-12 gap-2 shrink-0">
              <button
                type="button"
                onClick={session.toggleMuted}
                style={{
                  backgroundColor: micActive
                    ? "var(--av-mint-soft)"
                    : "var(--av-surface)",
                  borderColor: micActive
                    ? "var(--av-mint-border)"
                    : "var(--av-border)",
                  color: micActive ? "var(--av-mint)" : "var(--av-text)",
                }}
                className="col-span-7 h-10 rounded-md border px-3 flex items-center justify-between gap-3 text-xs font-medium transition-colors cursor-pointer"
                title="Klicken oder Leertaste gedrückt halten zum Sprechen"
              >
                <span className="inline-flex items-center gap-2 truncate">
                  {micActive ? (
                    <Mic className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <MicOff className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span className="truncate">
                    {session.isPttActive
                      ? "Mikrofon aktiv (Space)"
                      : micActive
                        ? "Mikrofon aktiv"
                        : "Hold Space / Mikrofon"}
                  </span>
                </span>

                {/* Clean Audio Level Bar */}
                <div
                  className="w-16 h-1.5 rounded-full overflow-hidden shrink-0"
                  style={{
                    backgroundColor: "var(--av-bg)",
                  }}
                >
                  <div
                    className="h-full transition-[width] duration-75"
                    style={{
                      backgroundColor: "var(--av-mint)",
                      width: `${Math.min(100, Math.round(liveBands.rms * 100))}%`,
                    }}
                  />
                </div>
              </button>

              <button
                type="button"
                onClick={() =>
                  autopilotActive ? stopAutopilot() : void startAutopilot()
                }
                disabled={!selectedCase}
                style={{
                  backgroundColor: autopilotActive
                    ? "var(--av-blue-soft)"
                    : "var(--av-surface)",
                  borderColor: autopilotActive
                    ? "var(--av-blue-border)"
                    : "var(--av-border)",
                  color: autopilotActive ? "var(--av-blue)" : "var(--av-text)",
                }}
                className="col-span-5 h-10 rounded-md border px-3 flex items-center justify-between gap-2 text-xs font-medium transition-colors disabled:opacity-50 cursor-pointer"
                title={autopilotStatus}
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Bot className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    {autopilotActive ? "Auto-Doctor Stop" : "Auto-Doctor"}
                  </span>
                </span>
                <span
                  className="font-mono text-[10px] tabular-nums shrink-0"
                  style={{ color: "var(--av-text-muted)" }}
                >
                  {autopilotTurn}/{AUTOPILOT_MAX_TURNS}
                </span>
              </button>
            </div>

            {/* Compact Patient Gestures Row */}
            <div className="flex items-center gap-1.5 shrink-0">
              <SectionMicroLabel className="mr-1 shrink-0">
                Gesten
              </SectionMicroLabel>
              <div className="flex-1 grid grid-cols-6 gap-1">
                {QUICK_GESTURES.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => triggerAvatarGesture(g.id)}
                    style={{
                      backgroundColor: "var(--av-surface-subtle)",
                      color: "var(--av-text-muted)",
                    }}
                    className="h-7 rounded-md text-[11px] font-medium transition-opacity hover:opacity-85 cursor-pointer truncate px-1"
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Collapsible "Avatar & Audio Parameter" Drawer (Collapsed by default) */}
          <div
            className="border-t shrink-0"
            style={{
              borderColor: "var(--av-border)",
              backgroundColor: "var(--av-surface)",
            }}
          >
            <button
              type="button"
              onClick={() => setShowAvatarDrawer((v) => !v)}
              className="w-full h-10 px-4 flex items-center justify-between text-xs font-medium cursor-pointer"
              style={{ color: "var(--av-text)" }}
            >
              <span className="inline-flex items-center gap-2">
                <SlidersHorizontal
                  className="h-3.5 w-3.5"
                  style={{ color: "var(--av-label)" }}
                />
                <span>Avatar &amp; Audio Parameter</span>
              </span>
              {showAvatarDrawer ? (
                <ChevronDown
                  className="h-4 w-4"
                  style={{ color: "var(--av-label)" }}
                />
              ) : (
                <ChevronUp
                  className="h-4 w-4"
                  style={{ color: "var(--av-label)" }}
                />
              )}
            </button>

            {showAvatarDrawer && (
              <div
                className="px-4 pb-4 pt-2 border-t space-y-3 max-h-[280px] overflow-y-auto text-xs"
                style={{ borderColor: "var(--av-border)" }}
              >
                {/* Camera View & Body Rig */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <SectionMicroLabel>Camera View</SectionMicroLabel>
                    <div className="grid grid-cols-4 gap-1">
                      {AVATAR_CAMERA_VIEWS.map((view) => {
                        const active = avatarView === view;
                        return (
                          <button
                            key={view}
                            type="button"
                            onClick={() => setAvatarView(view)}
                            style={{
                              backgroundColor: active
                                ? "var(--av-blue-soft)"
                                : "var(--av-canvas)",
                              borderColor: active
                                ? "var(--av-blue-border)"
                                : "var(--av-border)",
                              color: active
                                ? "var(--av-blue)"
                                : "var(--av-text-secondary)",
                            }}
                            className="py-1 rounded-[4px] border font-mono text-[11px] cursor-pointer"
                          >
                            {view}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <SectionMicroLabel>Body Rig</SectionMicroLabel>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: "auto", label: "Auto" },
                          { id: "F", label: "F" },
                          { id: "M", label: "M" },
                        ] as const
                      ).map((opt) => {
                        const active = avatarBodyOverride === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setAvatarBodyOverride(opt.id)}
                            style={{
                              backgroundColor: active
                                ? "var(--av-blue-soft)"
                                : "var(--av-canvas)",
                              borderColor: active
                                ? "var(--av-blue-border)"
                                : "var(--av-border)",
                              color: active
                                ? "var(--av-blue)"
                                : "var(--av-text-secondary)",
                            }}
                            className="py-1 rounded-[4px] border font-mono text-[11px] cursor-pointer"
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* GLB URL */}
                <div className="space-y-1">
                  <SectionMicroLabel>Avatar GLB URL</SectionMicroLabel>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const next = avatarUrlDraft.trim();
                      if (next) setAvatarUrl(next);
                    }}
                    className="flex gap-1.5"
                  >
                    <input
                      type="text"
                      value={avatarUrlDraft}
                      onChange={(e) => setAvatarUrlDraft(e.target.value)}
                      placeholder={DEFAULT_AVATAR_URL}
                      style={{
                        backgroundColor: "var(--av-canvas)",
                        borderColor: "var(--av-border)",
                        color: "var(--av-text)",
                      }}
                      className="flex-1 h-7 rounded-[2px] border px-2 font-mono text-[11px] outline-none focus:border-[#C2F038]"
                    />
                    <button
                      type="submit"
                      disabled={
                        !avatarUrlDraft.trim() ||
                        avatarUrlDraft.trim() === avatarUrl
                      }
                      style={{
                        backgroundColor: "var(--av-hover)",
                        borderColor: "var(--av-border)",
                        color: "var(--av-text)",
                      }}
                      className="h-7 px-2.5 rounded-[4px] border text-[11px] font-medium disabled:opacity-40 cursor-pointer"
                    >
                      Load
                    </button>
                  </form>
                </div>

                {/* Mood & Intensity */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <SectionMicroLabel>Mood &amp; Intensity</SectionMicroLabel>
                    <span
                      className="font-mono text-[11px] tabular-nums"
                      style={{ color: "var(--av-text-secondary)" }}
                    >
                      {avatarMood} · {avatarIntensity.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {AVATAR_MOODS.map((m) => {
                      const active = avatarMood === m;
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() => applyAvatarMood(m)}
                          style={{
                            backgroundColor: active
                              ? "var(--av-blue-soft)"
                              : "var(--av-canvas)",
                            borderColor: active
                              ? "var(--av-blue-border)"
                              : "var(--av-border)",
                            color: active
                              ? "var(--av-blue)"
                              : "var(--av-text-secondary)",
                          }}
                          className="px-2 py-0.5 rounded-[4px] border font-mono text-[11px] cursor-pointer"
                        >
                          {m}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    type="range"
                    aria-label="Mood intensity"
                    min={0.25}
                    max={1}
                    step={0.25}
                    value={avatarIntensity}
                    onChange={(e) =>
                      applyAvatarMood(avatarMood, Number(e.target.value))
                    }
                    className="w-full accent-[#C2F038] cursor-pointer"
                  />
                </div>

                {/* 3-Band Audio Meters */}
                <div className="space-y-1.5">
                  <SectionMicroLabel>3-Band Audio Meters</SectionMicroLabel>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { label: "Low", value: liveBands.low },
                        { label: "Mid", value: liveBands.mid },
                        { label: "High", value: liveBands.high },
                      ] as const
                    ).map((band) => (
                      <div key={band.label} className="space-y-1">
                        <div
                          className="flex justify-between text-[10px] font-mono tabular-nums"
                          style={{ color: "var(--av-text-secondary)" }}
                        >
                          <span>{band.label}</span>
                          <span>{Math.round(band.value * 100)}%</span>
                        </div>
                        <div
                          className="h-1.5 w-full rounded-full overflow-hidden border"
                          style={{
                            backgroundColor: "var(--av-canvas)",
                            borderColor: "var(--av-border)",
                          }}
                        >
                          <div
                            className="h-full transition-[width] duration-75"
                            style={{
                              backgroundColor: "var(--av-mint)",
                              width: `${Math.min(100, Math.round(band.value * 100))}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Silence Nudge + Health + Prompt Inspector */}
                <div
                  className="pt-2 border-t flex flex-wrap items-center justify-between gap-2"
                  style={{ borderColor: "var(--av-border)" }}
                >
                  <label
                    className="inline-flex items-center gap-2 text-[11px] cursor-pointer select-none"
                    style={{ color: "var(--av-text-secondary)" }}
                  >
                    <input
                      type="checkbox"
                      checked={silenceNudgeEnabled}
                      onChange={(e) => setSilenceNudgeEnabled(e.target.checked)}
                      className="rounded-[2px] accent-[#C2F038]"
                    />
                    <span>12s Silence Nudge</span>
                  </label>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void fetchConfigAndHealth()}
                      disabled={healthLoading}
                      style={{
                        backgroundColor: "var(--av-canvas)",
                        borderColor: "var(--av-border)",
                        color: "var(--av-text-secondary)",
                      }}
                      className="h-6 px-2 rounded-[4px] border text-[11px] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span>
                        {health?.ok ? `OK (${health.latencyMs}ms)` : "Health"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowPromptPreview((v) => !v)}
                      style={{ color: "var(--av-blue)" }}
                      className="text-[11px] underline cursor-pointer"
                    >
                      {showPromptPreview ? "Prompt ausblenden" : "System Prompt"}
                    </button>
                  </div>
                </div>

                {showPromptPreview && (
                  <pre
                    className="max-h-36 overflow-y-auto rounded-[4px] border p-2 text-[10px] font-mono whitespace-pre-wrap"
                    style={{
                      backgroundColor: "var(--av-canvas)",
                      borderColor: "var(--av-border)",
                      color: "var(--av-text-secondary)",
                    }}
                  >
                    {compiledPrompt}
                  </pre>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Middle Column (col-span-3): Strukturierte Anamnese / Clinical Checklist */}
        <div
          className="col-span-3 min-h-0"
          style={{ borderColor: "var(--av-border)" }}
        >
          <AnamnesePanel
            selectedCase={selectedCase}
            transcriptText={combinedTranscriptText}
            isSessionActive={session.isConnected}
          />
        </div>

        {/* Right Column (col-span-4): Avelios Voice AI Live Transcript Panel */}
        <div
          className="col-span-4 min-h-0"
          style={{ borderColor: "var(--av-border)" }}
        >
          <VoiceTranscriptPanel
            entries={logEntries}
            formattedDuration={formattedDuration}
            isRecording={session.isConnected}
            isConnecting={session.isConnecting}
            isPatientSpeaking={session.isSpeaking}
            quickPrompts={QUICK_PROMPT_PILLS}
            customUtterance={customUtterance}
            onCustomUtteranceChange={setCustomUtterance}
            onSendUtterance={(text) => void sendUtterance(text)}
            onClearLogs={handleClearLogs}
          />
        </div>
      </main>
    </div>
  );
}
