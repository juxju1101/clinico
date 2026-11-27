"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { NewCaseRow } from "@/db/schema";
import type {
  AvatarConfig,
  AvatarController,
  AvatarMood,
} from "@/modules/avatar/types";
import { compilePatientPrompt } from "@/modules/patient-engine/promptBuilder";
import {
  resolveGeminiVoiceName,
  resolveOpenAIVoiceName,
  useVoiceSession,
  type VoiceConfigResponse,
  type VoiceEmotion,
  type VoiceEmotionEvent,
  type VoiceProvider,
} from "@/modules/voice";

const AvatarView = dynamic(
  () =>
    import("@/modules/avatar/AvatarView").then((module) => module.AvatarView),
  { ssr: false }
);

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

type LogEntry =
  | {
      kind: "transcript";
      id: string;
      speaker: "student" | "patient";
      text: string;
      isFinal: boolean;
      source: "voice" | "text";
      timestamp: number;
    }
  | {
      kind: "emotion";
      id: string;
      emotion: VoiceEmotion;
      reason?: string;
      timestamp: number;
    };

const GEMINI_VOICES = [
  "Puck",
  "Charon",
  "Fenrir",
  "Aoede",
  "Kore",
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
  "Haha, sounds like your wife had the right idea. How long has this been going on?",
] as const;

const INITIAL_AUTOPILOT_GREETING =
  "Hi there, I'm Dr. Taylor. What brings you in today?";
const AUTOPILOT_MAX_TURNS = 8;
const AUTOPILOT_WAIT_MS = 1200;

const EMOTION_BADGE_CLASSES: Record<VoiceEmotion, string> = {
  calm: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
  anxious: "bg-amber-500/15 text-amber-300 border-amber-500/40",
  defensive: "bg-orange-500/15 text-orange-300 border-orange-500/40",
  in_pain: "bg-rose-500/15 text-rose-300 border-rose-500/40",
  relieved: "bg-sky-500/15 text-sky-300 border-sky-500/40",
};

const STATUS_BADGE_CLASSES: Record<string, string> = {
  idle: "bg-zinc-800 text-zinc-300 border-zinc-700",
  connecting: "bg-amber-500/15 text-amber-300 border-amber-500/40",
  connected: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
  reconnecting: "bg-amber-500/15 text-amber-300 border-amber-500/40",
  disconnected: "bg-zinc-800 text-zinc-400 border-zinc-700",
  error: "bg-rose-500/15 text-rose-300 border-rose-500/40",
};

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function VoiceSandboxClient({ cases }: { cases: NewCaseRow[] }) {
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
    selectedCase?.persona.voice ?? "Puck"
  );

  // Telemetry & logs
  const [latencySamples, setLatencySamples] = useState<number[]>([]);
  const [emotionEvents, setEmotionEvents] = useState<VoiceEmotionEvent[]>([]);
  const [customUtterance, setCustomUtterance] = useState<string>("");
  const [showPromptPreview, setShowPromptPreview] = useState<boolean>(false);
  const [liveAmplitude, setLiveAmplitude] = useState<number>(0);
  const [silenceNudgeEnabled, setSilenceNudgeEnabled] =
    useState<boolean>(false);

  // Auto-Doctor Autopilot state
  const [autopilotActive, setAutopilotActive] = useState<boolean>(false);
  const [autopilotTurn, setAutopilotTurn] = useState<number>(0);
  const [autopilotStatus, setAutopilotStatus] = useState<string>("Idle");
  const [autopilotError, setAutopilotError] = useState<string | null>(null);

  const handleEmotionEvent = useCallback((evt: VoiceEmotionEvent) => {
    setEmotionEvents((prev) => [...prev, evt]);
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

  // Unified chronological log combining transcript turns + [EMOTION] events
  const logEntries = useMemo<LogEntry[]>(() => {
    const items: LogEntry[] = [
      ...session.transcript.map((t) => ({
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

  const logEndRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logEntries.length]);

  const avatarControllerRef = useRef<AvatarController | null>(null);
  const isSpeakingRef = useRef<boolean>(session.isSpeaking);
  useEffect(() => {
    isSpeakingRef.current = session.isSpeaking;
  }, [session.isSpeaking]);

  const avatarConfig = useMemo<AvatarConfig>(
    () => ({
      url: "/avatars/brunette.glb",
      body: "F",
      cameraView: "upper",
      mood: "neutral",
    }),
    []
  );

  const handleAvatarReady = useCallback((controller: AvatarController) => {
    avatarControllerRef.current = controller;
  }, []);

  // Sync live set_emotion tool calls to the 3D avatar mood
  useEffect(() => {
    const { mood, intensity } = voiceEmotionToAvatarMood(session.emotion);
    avatarControllerRef.current?.setMood(mood, intensity);
  }, [session.emotion]);

  // Smooth 60fps RMS amplitude meter + avatar mouth lip-sync from audioAmplitudeRef
  useEffect(() => {
    let rafId = 0;
    const tick = () => {
      const raw = session.audioAmplitudeRef.current;
      setLiveAmplitude(raw);
      const openness = isSpeakingRef.current
        ? Math.min(1, Math.max(0, raw * 2.5))
        : 0;
      avatarControllerRef.current?.setMouthLevel(openness);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [session.audioAmplitudeRef]);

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

  // Sync voice when case changes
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
    setAutopilotStatus("Stopped");
  }, []);

  const startAutopilot = async () => {
    if (!selectedCase) return;
    stopAutopilot();

    const runId = ++autopilotRunIdRef.current;
    setAutopilotActive(true);
    setAutopilotTurn(0);
    setAutopilotError(null);
    setAutopilotStatus("Connecting session...");

    try {
      if (!session.isConnected) {
        await session.connect({
          systemPrompt: compiledPrompt,
          voiceName: resolvedVoice,
          caseId: selectedCase.id,
          initialMuted: true,
        });
      }

      if (runId !== autopilotRunIdRef.current) return;

      setAutopilotTurn(1);
      setAutopilotStatus("Turn 1/8: Sending Dr. Taylor greeting...");
      await session.sendText(INITIAL_AUTOPILOT_GREETING);

      if (runId !== autopilotRunIdRef.current) return;
      setAutopilotStatus("Turn 1/8: Listening to patient...");
    } catch (err) {
      if (runId !== autopilotRunIdRef.current) return;
      setAutopilotError(
        err instanceof Error ? err.message : "Failed to start Auto-Doctor."
      );
      setAutopilotActive(false);
      setAutopilotStatus("Error");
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
          `Completed (${AUTOPILOT_MAX_TURNS}/${AUTOPILOT_MAX_TURNS} turns)`
        );
      }, 0);
      return;
    }

    const nextTurn = autopilotTurn + 1;
    autopilotInFlightRef.current = true;

    autopilotWaitTimerRef.current = setTimeout(async () => {
      autopilotWaitTimerRef.current = null;
      if (runId !== autopilotRunIdRef.current) return;

      setAutopilotStatus(
        `Turn ${nextTurn}/${AUTOPILOT_MAX_TURNS}: Generating Dr. Taylor question (gemini-3.8-flash)...`
      );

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
        setAutopilotStatus(
          `Turn ${nextTurn}/${AUTOPILOT_MAX_TURNS}: Sending question...`
        );
        await session.sendText(data.question);

        if (runId !== autopilotRunIdRef.current) return;
        setAutopilotStatus(
          `Turn ${nextTurn}/${AUTOPILOT_MAX_TURNS}: Listening to patient...`
        );
      } catch (err) {
        if (controller.signal.aborted || runId !== autopilotRunIdRef.current) {
          return;
        }
        setAutopilotError(
          err instanceof Error ? err.message : "Auto-Doctor turn failed."
        );
        setAutopilotActive(false);
        setAutopilotStatus("Error");
      } finally {
        if (autopilotAbortRef.current === controller) {
          autopilotAbortRef.current = null;
        }
        autopilotInFlightRef.current = false;
      }
    }, AUTOPILOT_WAIT_MS);
  }, [
    autopilotActive,
    autopilotTurn,
    selectedCase,
    session,
  ]);

  useEffect(() => {
    return () => {
      stopAutopilot();
    };
  }, [stopAutopilot]);

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 p-4 md:p-6 font-sans">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Header */}
        <header className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between border-b border-zinc-800 pb-4">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="px-2 py-0.5 text-xs font-mono uppercase tracking-wider rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/40">
                Dev Sandbox
              </span>
              <h1 className="text-xl font-semibold tracking-tight">
                Live Voice Patient Tester (`/dev/voice`)
              </h1>
            </div>
            <p className="text-xs text-zinc-400 mt-1">
              Isolated developer harness for Gemini Live &amp; OpenAI Realtime
              sessions with hands-free Auto-Doctor autopilot.
            </p>
          </div>

          {/* Live Provider & Health Badge */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs">
              <span
                className={`h-2 w-2 rounded-full ${
                  health?.ok ? "bg-emerald-400" : "bg-rose-400"
                }`}
              />
              <span className="text-zinc-400">Server:</span>
              <span className="font-mono font-medium text-zinc-100">
                {serverConfig?.provider ?? health?.provider ?? "loading..."}
              </span>
              {health?.model && (
                <span className="font-mono text-zinc-400">
                  ({health.model})
                </span>
              )}
              {typeof health?.latencyMs === "number" && (
                <span className="font-mono text-zinc-500">
                  {health.latencyMs}ms
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => void fetchConfigAndHealth()}
              disabled={healthLoading}
              className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs text-zinc-300 disabled:opacity-50 cursor-pointer"
            >
              {healthLoading ? "Checking..." : "Refresh Health"}
            </button>
          </div>
        </header>

        {health && !health.ok && health.error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
            <span className="font-semibold">Health Check Error:</span>{" "}
            {health.error}
          </div>
        )}

        {(session.error || autopilotError) && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200 flex items-center justify-between gap-4">
            <div>
              <span className="font-semibold">Error:</span>{" "}
              {autopilotError ?? session.error}
            </div>
            <button
              type="button"
              onClick={() => setAutopilotError(null)}
              className="text-rose-300 hover:text-white underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Controls Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column: Case, Provider, Autopilot, Quick Prompts */}
          <div className="lg:col-span-5 space-y-4">
            {/* Case & Provider Card */}
            <section className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-zinc-200">
                  1. Case &amp; Provider Controls
                </h2>
                <span
                  className={`px-2 py-0.5 text-[11px] font-mono rounded border ${
                    STATUS_BADGE_CLASSES[session.status] ??
                    STATUS_BADGE_CLASSES.idle
                  }`}
                >
                  {session.status.toUpperCase()}
                </span>
              </div>

              {/* Case Dropdown */}
              <div className="space-y-1.5">
                <label
                  htmlFor="case-select"
                  className="block text-xs font-medium text-zinc-400"
                >
                  Seeded Patient Case (`compilePatientPrompt`)
                </label>
                <select
                  id="case-select"
                  value={selectedCaseId}
                  onChange={(e) => handleCaseChange(e.target.value)}
                  disabled={session.isConnected || session.isConnecting}
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-indigo-500 disabled:opacity-60"
                >
                  {cases.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.persona.name} — {c.department} (Diff {c.difficulty}/10:{" "}
                      {c.diagnosis})
                    </option>
                  ))}
                </select>
                {selectedCase && (
                  <p className="text-[11px] text-zinc-400">
                    Archetype:{" "}
                    <span className="text-zinc-200 font-mono">
                      {selectedCase.persona.archetype}
                    </span>{" "}
                    · Baseline:{" "}
                    <span className="text-zinc-200 font-mono">
                      {selectedCase.persona.baselineEmotion}
                    </span>{" "}
                    · Facts: {selectedCase.medicalTruth.facts.length}
                  </p>
                )}
              </div>

              {/* Provider Override Toggle + Voice Selector */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-zinc-400">
                    Provider Override
                  </span>
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-zinc-950 border border-zinc-800">
                    {(["gemini", "openai"] as const).map((p) => {
                      const isActive = activeProvider === p;
                      const isConfigured =
                        serverConfig?.availableProviders?.[p] ?? true;
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() => void handleProviderSwap(p)}
                          className={`px-2.5 py-1.5 rounded-md text-xs font-mono transition cursor-pointer ${
                            isActive
                              ? "bg-indigo-600 text-white font-semibold"
                              : "text-zinc-400 hover:text-zinc-200"
                          }`}
                          title={
                            isConfigured
                              ? `Switch to ${p}`
                              : `${p} key not detected in server config`
                          }
                        >
                          {p}
                          {!isConfigured ? " (!)" : ""}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="voice-select"
                    className="block text-xs font-medium text-zinc-400"
                  >
                    Voice ({activeProvider})
                  </label>
                  <select
                    id="voice-select"
                    value={resolvedVoice}
                    onChange={(e) => setSelectedVoice(e.target.value)}
                    disabled={session.isConnected || session.isConnecting}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm font-mono text-zinc-100 focus:outline-none focus:border-indigo-500 disabled:opacity-60"
                  >
                    {voiceOptions.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Connect / Disconnect + Mic PTT */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {!session.isConnected && !session.isReconnecting ? (
                  <button
                    type="button"
                    onClick={() => void handleConnect()}
                    disabled={session.isConnecting || !selectedCase}
                    className="flex-1 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium disabled:opacity-50 cursor-pointer"
                  >
                    {session.isConnecting
                      ? "Connecting..."
                      : "Connect Voice Session"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleDisconnect()}
                    className="flex-1 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-sm font-medium cursor-pointer"
                  >
                    {session.isReconnecting
                      ? "Reconnecting... (Disconnect)"
                      : "Disconnect"}
                  </button>
                )}

                <button
                  type="button"
                  onClick={session.toggleMuted}
                  className={`px-3 py-2 rounded-lg border text-xs font-mono cursor-pointer ${
                    session.isMuted
                      ? "bg-zinc-950 border-zinc-700 text-zinc-300 hover:bg-zinc-800"
                      : "bg-amber-500/20 border-amber-500/50 text-amber-200 hover:bg-amber-500/30"
                  }`}
                  title="Click or hold Spacebar to talk"
                >
                  {session.isPttActive
                    ? "Mic: LIVE (Space)"
                    : session.isMuted
                      ? "Mic: Muted (Hold Space)"
                      : "Mic: LIVE"}
                </button>
              </div>

              <label className="flex items-center gap-2 text-xs text-zinc-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={silenceNudgeEnabled}
                  onChange={(e) => setSilenceNudgeEnabled(e.target.checked)}
                  className="rounded border-zinc-700 bg-zinc-950 text-indigo-500 focus:ring-indigo-500"
                />
                <span>Enable 12s silence nudge (prompts patient if user is quiet)</span>
              </label>

              {/* Compiled Prompt Inspector */}
              <div>
                <button
                  type="button"
                  onClick={() => setShowPromptPreview((v) => !v)}
                  className="text-xs text-indigo-400 hover:text-indigo-300 underline cursor-pointer"
                >
                  {showPromptPreview
                    ? "Hide compiled system prompt"
                    : "Inspect compiled system prompt"}
                </button>
                {showPromptPreview && (
                  <pre className="mt-2 max-h-48 overflow-y-auto rounded-lg bg-zinc-950 border border-zinc-800 p-3 text-[11px] font-mono text-zinc-300 whitespace-pre-wrap">
                    {compiledPrompt}
                  </pre>
                )}
              </div>
            </section>

            {/* Auto-Doctor Autopilot Card */}
            <section className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-zinc-200">
                  2. Hands-Free &ldquo;Auto-Doctor&rdquo; Autopilot
                </h2>
                <span className="text-xs font-mono text-zinc-400">
                  Turn {autopilotTurn} / {AUTOPILOT_MAX_TURNS}
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                Runs an automated 8-turn medical interview using{" "}
                <span className="font-mono text-zinc-200">
                  gemini-3.8-flash
                </span>{" "}
                without microphone input. Waits 1.2s after patient speech ends.
              </p>

              <div className="flex items-center gap-2">
                {!autopilotActive ? (
                  <button
                    type="button"
                    onClick={() => void startAutopilot()}
                    disabled={!selectedCase}
                    className="w-full px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    Start Auto-Doctor (Hands-Free)
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopAutopilot}
                    className="w-full px-4 py-2.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-sm font-semibold cursor-pointer"
                  >
                    Stop Auto-Doctor
                  </button>
                )}
              </div>

              <div className="rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs font-mono text-zinc-300 flex items-center justify-between">
                <span>Status:</span>
                <span className="text-indigo-300 truncate max-w-[70%]">
                  {autopilotStatus}
                </span>
              </div>
            </section>

            {/* 1-Click Quick Prompt Pills */}
            <section className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-3">
              <h2 className="text-sm font-semibold text-zinc-200">
                3. 1-Click Quick Prompt Pills
              </h2>
              <div className="flex flex-wrap gap-2">
                {QUICK_PROMPT_PILLS.map((pill) => (
                  <button
                    key={pill}
                    type="button"
                    onClick={() => void sendUtterance(pill)}
                    disabled={session.isConnecting}
                    className="text-left px-3 py-1.5 rounded-full bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 hover:border-indigo-500/60 text-xs text-zinc-200 transition disabled:opacity-50 cursor-pointer"
                  >
                    {pill}
                  </button>
                ))}
              </div>

              {/* Ad-hoc text input */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const val = customUtterance;
                  setCustomUtterance("");
                  void sendUtterance(val);
                }}
                className="flex gap-2 pt-1"
              >
                <input
                  type="text"
                  value={customUtterance}
                  onChange={(e) => setCustomUtterance(e.target.value)}
                  placeholder="Type a custom doctor utterance..."
                  className="flex-1 rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="submit"
                  disabled={!customUtterance.trim() || session.isConnecting}
                  className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-600 text-xs font-medium text-zinc-100 disabled:opacity-40 cursor-pointer"
                >
                  Send
                </button>
              </form>
            </section>
          </div>

          {/* Right Column: Live 3D Avatar, Telemetry & Scrolling Transcript */}
          <div className="lg:col-span-7 flex flex-col gap-4">
            {/* Live 3D Patient Avatar */}
            <section className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-zinc-200">
                  Live 3D Patient Avatar
                </h2>
                <div className="flex items-center gap-2 text-xs font-mono">
                  <span
                    className={`px-2 py-0.5 rounded border ${
                      EMOTION_BADGE_CLASSES[session.emotion]
                    }`}
                  >
                    {session.emotion} →{" "}
                    {voiceEmotionToAvatarMood(session.emotion).mood}
                  </span>
                  <span className="text-zinc-400">
                    {session.isSpeaking ? "SPEAKING" : "IDLE"}
                  </span>
                </div>
              </div>
              <div className="relative h-72 w-full overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950">
                <AvatarView
                  config={avatarConfig}
                  onReady={handleAvatarReady}
                  className="h-full w-full"
                />
              </div>
            </section>

            {/* Telemetry Panel */}
            <section className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-zinc-200">
                  4. Live Telemetry &amp; Debug Panel
                </h2>
                <span className="text-xs font-mono text-zinc-400">
                  {session.isSpeaking ? "PATIENT SPEAKING" : "PATIENT SILENT"}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {/* Emotion Badge */}
                <div className="rounded-lg bg-zinc-950 border border-zinc-800 p-2.5">
                  <div className="text-[11px] text-zinc-400 mb-1">
                    Current Emotion
                  </div>
                  <span
                    className={`inline-block px-2 py-0.5 text-xs font-mono rounded border ${
                      EMOTION_BADGE_CLASSES[session.emotion]
                    }`}
                  >
                    {session.emotion}
                  </span>
                </div>

                {/* Last Turn Latency */}
                <div className="rounded-lg bg-zinc-950 border border-zinc-800 p-2.5">
                  <div className="text-[11px] text-zinc-400 mb-1">
                    Last Turn Latency
                  </div>
                  <div className="text-sm font-mono font-semibold text-zinc-100">
                    {session.latencyMs !== null
                      ? `${Math.round(session.latencyMs)} ms`
                      : "—"}
                  </div>
                </div>

                {/* Average Latency */}
                <div className="rounded-lg bg-zinc-950 border border-zinc-800 p-2.5">
                  <div className="text-[11px] text-zinc-400 mb-1">
                    Avg Latency ({latencySamples.length})
                  </div>
                  <div className="text-sm font-mono font-semibold text-zinc-100">
                    {avgLatencyMs !== null ? `${avgLatencyMs} ms` : "—"}
                  </div>
                </div>

                {/* RMS Amplitude Numeric */}
                <div className="rounded-lg bg-zinc-950 border border-zinc-800 p-2.5">
                  <div className="text-[11px] text-zinc-400 mb-1">
                    RMS Amplitude
                  </div>
                  <div className="text-sm font-mono font-semibold text-zinc-100">
                    {liveAmplitude.toFixed(3)}
                  </div>
                </div>
              </div>

              {/* RMS Audio Amplitude Bar */}
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-zinc-400 font-mono">
                  <span>Lip-Sync RMS Flow</span>
                  <span>{Math.round(liveAmplitude * 100)}%</span>
                </div>
                <div className="h-3 w-full rounded-full bg-zinc-950 border border-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 via-sky-400 to-indigo-400 transition-[width] duration-75"
                    style={{
                      width: `${Math.min(100, Math.round(liveAmplitude * 100))}%`,
                    }}
                  />
                </div>
              </div>
            </section>

            {/* Scrolling Live Transcript + [EMOTION] Log */}
            <section className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 flex flex-col flex-1 min-h-[420px]">
              <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
                <h2 className="text-sm font-semibold text-zinc-200">
                  Live Transcript &amp; Emotion Event Log
                </h2>
                <button
                  type="button"
                  onClick={handleClearLogs}
                  className="px-2.5 py-1 rounded bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-xs text-zinc-300 cursor-pointer"
                >
                  Clear Log
                </button>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2.5 py-3 pr-1 max-h-[520px]">
                {logEntries.length === 0 ? (
                  <div className="text-xs text-zinc-500 text-center py-12 font-mono">
                    No events yet. Connect a session, click a Quick Prompt Pill,
                    or start Auto-Doctor.
                  </div>
                ) : (
                  logEntries.map((entry) => {
                    if (entry.kind === "emotion") {
                      return (
                        <div
                          key={entry.id}
                          className="flex items-center gap-2 rounded-lg bg-zinc-950/90 border border-zinc-800 px-3 py-1.5 text-xs font-mono"
                        >
                          <span className="text-zinc-500">
                            {formatTime(entry.timestamp)}
                          </span>
                          <span className="text-amber-300 font-semibold">
                            [EMOTION]
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded border text-[11px] ${
                              EMOTION_BADGE_CLASSES[entry.emotion]
                            }`}
                          >
                            {entry.emotion}
                          </span>
                          {entry.reason && (
                            <span className="text-zinc-400 truncate">
                              — {entry.reason}
                            </span>
                          )}
                        </div>
                      );
                    }

                    const isUser = entry.speaker === "student";
                    return (
                      <div
                        key={entry.id}
                        className={`rounded-lg border px-3 py-2 text-sm ${
                          isUser
                            ? "bg-indigo-950/30 border-indigo-500/30 ml-6"
                            : "bg-zinc-950 border-zinc-800 mr-6"
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px] font-mono mb-1">
                          <span
                            className={
                              isUser
                                ? "text-indigo-300 font-semibold"
                                : "text-emerald-300 font-semibold"
                            }
                          >
                            {isUser ? "USER (Dr. Taylor)" : "PATIENT"}{" "}
                            <span className="text-zinc-500 font-normal">
                              [{entry.source}]
                              {!entry.isFinal ? " (streaming...)" : ""}
                            </span>
                          </span>
                          <span className="text-zinc-500">
                            {formatTime(entry.timestamp)}
                          </span>
                        </div>
                        <p className="text-zinc-100 leading-relaxed whitespace-pre-wrap">
                          {entry.text}
                        </p>
                      </div>
                    );
                  })
                )}
                <div ref={logEndRef} />
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
