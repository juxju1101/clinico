"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { GoogleGenAI, Modality, type LiveServerMessage, type Session } from "@google/genai";
import {
  Check,
  Copy,
  Play,
  RotateCcw,
  Square,
  Volume2,
} from "lucide-react";
import { DesktopFrame, DesktopHeader } from "@/components/ui";
import { Button } from "@/components/ui/Button";
import {
  PcmAudioPlayer,
  base64ToInt16,
  ZERO_AUDIO_BANDS,
  type AudioVisemeBands,
} from "@/modules/voice/audioIO";
import {
  CURATED_GEMINI_VOICES,
  DEFAULT_GEMINI_LIVE_MODEL,
} from "@/modules/voice/types";
import { cn } from "@/lib/utils";

const ALL_GEMINI_VOICES = [
  "Aoede",
  "Autonoe",
  "Callirrhoe",
  "Charon",
  "Enceladus",
  "Fenrir",
  "Kore",
  "Leda",
  "Orus",
  "Puck",
  "Umbriel",
  "Zephyr",
] as const;

type AuditionVoiceName = (typeof ALL_GEMINI_VOICES)[number];

const CHARACTER_FIT_TAGS = [
  "Female · Young",
  "Female · Adult",
  "Female · Mature",
  "Male · Young",
  "Male · Adult",
  "Male · Mature",
  "Parent / Caregiver",
  "Calm",
  "Anxious",
] as const;

type CharacterFitTag = (typeof CHARACTER_FIT_TAGS)[number];
type CurationDecision = "keep" | "drop" | null;

interface VoiceCurationEntry {
  decision: CurationDecision;
  tags: CharacterFitTag[];
}

type VoiceCurationMap = Record<AuditionVoiceName, VoiceCurationEntry>;

const STORAGE_KEY = "clinico-voice-audition-curation-v1";
const DEFAULT_TEST_LINE =
  "Hello doctor, I've been feeling quite tired and short of breath lately.";

const QUICK_TEST_LINES = [
  {
    label: "Tired & SOB",
    text: "Hello doctor, I've been feeling quite tired and short of breath lately.",
  },
  {
    label: "Acute Pain",
    text: "It started about two hours ago—this tight pressure right in the center of my chest.",
  },
  {
    label: "Parent",
    text: "Thanks for seeing us so quickly. My son has had a high fever since last night and won't eat.",
  },
] as const;

function createEmptyCuration(): VoiceCurationMap {
  return ALL_GEMINI_VOICES.reduce((acc, voice) => {
    acc[voice] = { decision: null, tags: [] };
    return acc;
  }, {} as VoiceCurationMap);
}

function loadStoredCuration(): VoiceCurationMap {
  const base = createEmptyCuration();
  if (typeof window === "undefined") return base;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<
      Record<string, { decision?: unknown; tags?: unknown }>
    >;
    const validTags = new Set<string>(CHARACTER_FIT_TAGS);
    for (const voice of ALL_GEMINI_VOICES) {
      const item = parsed?.[voice];
      if (!item || typeof item !== "object") continue;
      const decision: CurationDecision =
        item.decision === "keep" || item.decision === "drop"
          ? item.decision
          : null;
      const tags = Array.isArray(item.tags)
        ? (item.tags.filter(
            (t): t is CharacterFitTag => typeof t === "string" && validTags.has(t)
          ) as CharacterFitTag[])
        : [];
      base[voice] = { decision, tags };
    }
    return base;
  } catch {
    return base;
  }
}

const SERVER_EMPTY_CURATION = createEmptyCuration();
let cachedRawCuration: string | null = null;
let cachedParsedCuration: VoiceCurationMap = SERVER_EMPTY_CURATION;
const curationListeners = new Set<() => void>();

function subscribeCuration(listener: () => void): () => void {
  curationListeners.add(listener);
  if (typeof window !== "undefined") {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) listener();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      curationListeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  }
  return () => {
    curationListeners.delete(listener);
  };
}

function getCurationSnapshot(): VoiceCurationMap {
  if (typeof window === "undefined") return SERVER_EMPTY_CURATION;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw !== cachedRawCuration) {
      cachedRawCuration = raw;
      cachedParsedCuration = loadStoredCuration();
    }
    return cachedParsedCuration;
  } catch {
    return SERVER_EMPTY_CURATION;
  }
}

function getCurationServerSnapshot(): VoiceCurationMap {
  return SERVER_EMPTY_CURATION;
}

function saveCurationSnapshot(next: VoiceCurationMap): void {
  cachedParsedCuration = next;
  if (typeof window !== "undefined") {
    try {
      const raw = JSON.stringify(next);
      cachedRawCuration = raw;
      window.localStorage.setItem(STORAGE_KEY, raw);
    } catch {
      // Ignore storage quota errors
    }
  }
  curationListeners.forEach((listener) => listener());
}

type AuditionStatus = "idle" | "connecting" | "speaking" | "error";

export function VoiceAuditionSandbox() {
  const [testLine, setTestLine] = useState<string>(DEFAULT_TEST_LINE);
  const curation = useSyncExternalStore(
    subscribeCuration,
    getCurationSnapshot,
    getCurationServerSnapshot
  );
  const [filterMode, setFilterMode] = useState<
    "all" | "keep" | "drop" | "unreviewed"
  >("all");
  const [copiedSpec, setCopiedSpec] = useState(false);

  const [activeVoice, setActiveVoice] = useState<AuditionVoiceName | null>(null);
  const [auditionStatus, setAuditionStatus] = useState<AuditionStatus>("idle");
  const [auditionError, setAuditionError] = useState<string | null>(null);
  const [lastTranscript, setLastTranscript] = useState<string>("");
  const [audioBands, setAudioBands] = useState<AudioVisemeBands>(ZERO_AUDIO_BANDS);

  const sessionRef = useRef<Session | null>(null);
  const playerRef = useRef<PcmAudioPlayer | null>(null);
  const runSeqRef = useRef(0);
  const playbackPollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const curatedLookup = useMemo(() => {
    return new Map(CURATED_GEMINI_VOICES.map((v) => [v.name.toLowerCase(), v]));
  }, []);

  const stopPlaybackPoll = useCallback(() => {
    if (playbackPollRef.current !== null) {
      clearInterval(playbackPollRef.current);
      playbackPollRef.current = null;
    }
  }, []);

  const stopAudition = useCallback(async () => {
    runSeqRef.current += 1;
    stopPlaybackPoll();

    const session = sessionRef.current;
    sessionRef.current = null;
    if (session) {
      try {
        session.close();
      } catch {
        // Ignore close errors
      }
    }

    if (playerRef.current) {
      playerRef.current.interrupt();
    }

    setActiveVoice(null);
    setAuditionStatus("idle");
    setAudioBands(ZERO_AUDIO_BANDS);
  }, [stopPlaybackPoll]);

  useEffect(() => {
    return () => {
      runSeqRef.current += 1;
      stopPlaybackPoll();
      try {
        sessionRef.current?.close();
      } catch {
        // Ignore
      }
      void playerRef.current?.dispose();
    };
  }, [stopPlaybackPoll]);

  const handleAuditionVoice = useCallback(
    async (voice: AuditionVoiceName) => {
      if (activeVoice === voice && auditionStatus !== "error") {
        await stopAudition();
        return;
      }

      await stopAudition();
      const seq = ++runSeqRef.current;
      setActiveVoice(voice);
      setAuditionStatus("connecting");
      setAuditionError(null);
      setLastTranscript("");

      try {
        if (!playerRef.current) {
          playerRef.current = new PcmAudioPlayer(undefined, (bands) => {
            if (seq === runSeqRef.current) {
              setAudioBands(bands);
            }
          });
        }
        await playerRef.current.ensureReady();
        if (seq !== runSeqRef.current) return;

        const tokenRes = await fetch("/api/voice/gemini-token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model: DEFAULT_GEMINI_LIVE_MODEL }),
        });
        const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
          token?: string;
          model?: string;
          error?: string;
        };

        if (!tokenRes.ok || !tokenJson.token) {
          throw new Error(
            tokenJson.error ||
              `Failed to mint Gemini Live token (HTTP ${tokenRes.status}).`
          );
        }

        if (seq !== runSeqRef.current) return;

        const model = tokenJson.model?.trim() || DEFAULT_GEMINI_LIVE_MODEL;
        const ai = new GoogleGenAI({
          apiKey: tokenJson.token,
          httpOptions: { apiVersion: "v1alpha" },
        });

        let setupResolved = false;
        let resolveSetup: (() => void) | null = null;
        const setupPromise = new Promise<void>((resolve) => {
          resolveSetup = resolve;
        });

        const lineToSpeak = testLine.trim() || DEFAULT_TEST_LINE;
        let turnCompleted = false;

        const session = await ai.live.connect({
          model,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: voice,
                },
              },
            },
            systemInstruction: {
              parts: [
                {
                  text: "You are a voice audition narrator for a clinical patient simulator. Speak ONLY the exact line provided by the user naturally in character, with no extra commentary or preamble.",
                },
              ],
            },
            outputAudioTranscription: {},
          },
          callbacks: {
            onmessage: (message: LiveServerMessage) => {
              if (seq !== runSeqRef.current) return;

              if (message.setupComplete && !setupResolved) {
                setupResolved = true;
                resolveSetup?.();
              }

              const serverContent = message.serverContent;
              if (!serverContent) return;

              if (serverContent.outputTranscription?.text) {
                setLastTranscript((prev) =>
                  `${prev}${serverContent.outputTranscription?.text ?? ""}`
                );
              }

              const parts = serverContent.modelTurn?.parts ?? [];
              for (const part of parts) {
                if (part.inlineData?.data) {
                  setAuditionStatus("speaking");
                  const pcm16 = base64ToInt16(part.inlineData.data);
                  playerRef.current?.enqueuePcm16(pcm16);
                }
              }

              if (serverContent.turnComplete && !turnCompleted) {
                turnCompleted = true;
                stopPlaybackPoll();
                playbackPollRef.current = setInterval(() => {
                  if (seq !== runSeqRef.current) {
                    stopPlaybackPoll();
                    return;
                  }
                  if (!playerRef.current?.isPlaying) {
                    stopPlaybackPoll();
                    try {
                      sessionRef.current?.close();
                    } catch {
                      // Ignore
                    }
                    sessionRef.current = null;
                    setActiveVoice(null);
                    setAuditionStatus("idle");
                    setAudioBands(ZERO_AUDIO_BANDS);
                  }
                }, 120);
              }
            },
            onerror: (event: { message?: string }) => {
              if (seq !== runSeqRef.current) return;
              setAuditionError(
                event?.message || `Gemini Live connection error for ${voice}.`
              );
              setAuditionStatus("error");
              setActiveVoice(null);
            },
            onclose: () => {
              if (seq !== runSeqRef.current) return;
              if (!turnCompleted) {
                setActiveVoice(null);
                setAuditionStatus("idle");
                setAudioBands(ZERO_AUDIO_BANDS);
              }
            },
          },
        });

        if (seq !== runSeqRef.current) {
          try {
            session.close();
          } catch {
            // Ignore
          }
          return;
        }

        sessionRef.current = session;

        // Wait briefly for setupComplete before sending the audition prompt
        await Promise.race([
          setupPromise,
          new Promise<void>((resolve) => setTimeout(resolve, 1500)),
        ]);

        if (seq !== runSeqRef.current) return;

        session.sendClientContent({
          turns: [
            {
              role: "user",
              parts: [
                {
                  text: `Say this line naturally: "${lineToSpeak}"`,
                },
              ],
            },
          ],
          turnComplete: true,
        });
      } catch (err) {
        if (seq !== runSeqRef.current) return;
        setAuditionError(
          err instanceof Error ? err.message : "Failed to audition voice."
        );
        setAuditionStatus("error");
        setActiveVoice(null);
        setAudioBands(ZERO_AUDIO_BANDS);
      }
    },
    [activeVoice, auditionStatus, stopAudition, stopPlaybackPoll, testLine]
  );

  const toggleDecision = (voice: AuditionVoiceName, next: "keep" | "drop") => {
    const current = curation[voice];
    saveCurationSnapshot({
      ...curation,
      [voice]: {
        ...current,
        decision: current.decision === next ? null : next,
      },
    });
  };

  const toggleTag = (voice: AuditionVoiceName, tag: CharacterFitTag) => {
    const current = curation[voice];
    const exists = current.tags.includes(tag);
    saveCurationSnapshot({
      ...curation,
      [voice]: {
        ...current,
        tags: exists
          ? current.tags.filter((t) => t !== tag)
          : [...current.tags, tag],
      },
    });
  };

  const handleResetCuration = () => {
    saveCurationSnapshot(createEmptyCuration());
  };

  const counts = useMemo(() => {
    let keep = 0;
    let drop = 0;
    for (const voice of ALL_GEMINI_VOICES) {
      if (curation[voice].decision === "keep") keep += 1;
      else if (curation[voice].decision === "drop") drop += 1;
    }
    return {
      total: ALL_GEMINI_VOICES.length,
      keep,
      drop,
      unreviewed: ALL_GEMINI_VOICES.length - keep - drop,
    };
  }, [curation]);

  const filteredVoices = useMemo(() => {
    return ALL_GEMINI_VOICES.filter((voice) => {
      const d = curation[voice].decision;
      if (filterMode === "keep") return d === "keep";
      if (filterMode === "drop") return d === "drop";
      if (filterMode === "unreviewed") return d === null;
      return true;
    });
  }, [curation, filterMode]);

  const handleCopyCuratedSpec = async () => {
    const kept = ALL_GEMINI_VOICES.filter(
      (voice) => curation[voice].decision === "keep"
    ).map((voice) => ({
      voice,
      tags: curation[voice].tags,
    }));

    const dropped = ALL_GEMINI_VOICES.filter(
      (voice) => curation[voice].decision === "drop"
    );

    const mdLines = [
      `### Curated Gemini Live Voice Roster (${DEFAULT_GEMINI_LIVE_MODEL})`,
      "",
      `**Keep (${kept.length}):**`,
      ...(kept.length > 0
        ? kept.map(
            (item) =>
              `- **${item.voice}**: ${item.tags.length > 0 ? item.tags.join(", ") : "_untagged_"}`
          )
        : ["- _None selected yet_"]),
      "",
      ...(dropped.length > 0 ? [`**Drop (${dropped.length}):** ${dropped.join(", ")}`, ""] : []),
      "```json",
      JSON.stringify({ model: DEFAULT_GEMINI_LIVE_MODEL, keep: kept, drop: dropped }, null, 2),
      "```",
    ];

    try {
      await navigator.clipboard.writeText(mdLines.join("\n"));
      setCopiedSpec(true);
      setTimeout(() => setCopiedSpec(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const waveformBars = [
    audioBands.low,
    audioBands.mid,
    audioBands.high,
    audioBands.rms,
    audioBands.mid * 0.9,
    audioBands.low * 0.8,
  ];

  return (
    <DesktopFrame label="Gemini Live Voice Audition Sandbox">
      <DesktopHeader
        brand="Clinico"
        subtitle="Voice Audition"
        backLabel="Dashboard"
        backHref="/"
        center={
          <div className="hidden items-center gap-2 font-mono text-xs tabular-nums text-[var(--text-secondary)] md:flex">
            <span>{DEFAULT_GEMINI_LIVE_MODEL}</span>
            <span className="text-[var(--text-muted)]">/</span>
            <span className="text-[var(--text-primary)]">
              {counts.keep} Keep · {counts.drop} Drop · {counts.unreviewed} Open
            </span>
          </div>
        }
        right={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleResetCuration}
              title="Reset all curation selections"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => void handleCopyCuratedSpec()}
            >
              {copiedSpec ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Copied Spec
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Curated Spec
                </>
              )}
            </Button>
          </div>
        }
      />

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-6 py-8 sm:px-8 lg:px-12">
        {/* Top Audition Controls Bar */}
        <section className="flex flex-col gap-4 border-b border-[var(--border-hairline)] pb-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--text-muted)]">
                Dev Sandbox // {DEFAULT_GEMINI_LIVE_MODEL}
              </div>
              <h1 className="mt-1.5 text-2xl font-semibold tracking-[-0.03em] text-[var(--text-primary)]">
                Gemini Live Voice Audition
              </h1>
            </div>

            {/* Filter Pills */}
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: "all", label: `All (${counts.total})` },
                  { id: "keep", label: `Keep (${counts.keep})` },
                  { id: "drop", label: `Drop (${counts.drop})` },
                  { id: "unreviewed", label: `Open (${counts.unreviewed})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterMode(tab.id)}
                  className={cn(
                    "rounded-[2px] border px-2.5 py-1 font-mono text-xs tabular-nums transition-colors",
                    filterMode === tab.id
                      ? "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]"
                      : "border-[var(--border-hairline)] bg-transparent text-[var(--text-muted)] hover:border-[var(--border-bracket)] hover:text-[var(--text-secondary)]"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Configurable Test Line */}
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="voice-audition-test-line"
                className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]"
              >
                Audition Test Line
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                {QUICK_TEST_LINES.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setTestLine(preset.text)}
                    className="rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-bracket)] hover:text-[var(--text-primary)]"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                id="voice-audition-test-line"
                type="text"
                value={testLine}
                onChange={(e) => setTestLine(e.target.value)}
                placeholder={DEFAULT_TEST_LINE}
                className="flex-1 rounded-[2px] border border-[var(--border-input)] bg-[var(--bg-surface-elevated)] px-3.5 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
              {activeVoice && (
                <Button
                  variant="outline"
                  size="md"
                  onClick={() => void stopAudition()}
                >
                  <Square className="h-3.5 w-3.5" />
                  Stop ({activeVoice})
                </Button>
              )}
            </div>
          </div>

          {/* Live Status / Error Strip */}
          {(auditionError || activeVoice || lastTranscript) && (
            <div
              className={cn(
                "flex items-center justify-between gap-3 rounded-[2px] border px-3.5 py-2 text-xs",
                auditionError
                  ? "border-[#F43F5E]/40 bg-[#F43F5E]/10 text-[var(--text-primary)]"
                  : "border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)]"
              )}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <Volume2
                  className={cn(
                    "h-3.5 w-3.5 shrink-0",
                    auditionError
                      ? "text-[#F43F5E]"
                      : activeVoice
                        ? "text-[var(--accent-primary)]"
                        : "text-[var(--text-muted)]"
                  )}
                />
                <span className="truncate font-mono">
                  {auditionError
                    ? auditionError
                    : activeVoice
                      ? `${activeVoice}: ${auditionStatus === "connecting" ? "Connecting to Gemini Live…" : "Playing audio sample…"}`
                      : lastTranscript
                        ? `Last output: "${lastTranscript.trim()}"`
                        : "Ready"}
                </span>
              </div>

              {activeVoice && (
                <div className="flex h-4 items-end gap-0.5" aria-hidden="true">
                  {waveformBars.map((level, idx) => (
                    <span
                      key={idx}
                      className="w-1 rounded-[1px] bg-[var(--accent-primary)]"
                      style={{
                        height: `${Math.max(20, Math.min(100, Math.round(level * 100)))}%`,
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* 12-Voice LiDAR Grid */}
        <section
          aria-label="Gemini Live voices"
          className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
        >
          {filteredVoices.map((voice) => {
            const entry = curation[voice];
            const isThisActive = activeVoice === voice;
            const existingMeta = curatedLookup.get(voice.toLowerCase());

            return (
              <article
                key={voice}
                className={cn(
                  "flex flex-col justify-between gap-4 rounded-[2px] border bg-[var(--bg-surface-elevated)] p-4 transition-colors",
                  isThisActive
                    ? "border-[var(--accent-primary)]"
                    : entry.decision === "keep"
                      ? "border-[var(--accent-secondary)]/50"
                      : entry.decision === "drop"
                        ? "border-[var(--border-hairline)] opacity-65"
                        : "border-[var(--border-hairline)]"
                )}
              >
                <div className="flex flex-col gap-3">
                  {/* Card Header: Name + Keep/Drop Toggle */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            "h-1.5 w-1.5 rounded-full",
                            isThisActive
                              ? "bg-[var(--accent-primary)]"
                              : entry.decision === "keep"
                                ? "bg-[var(--accent-secondary)]"
                                : "bg-[var(--dot-subtle)]"
                          )}
                        />
                        <h2 className="text-base font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                          {voice}
                        </h2>
                      </div>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-[var(--text-muted)]">
                        {existingMeta
                          ? `${existingMeta.gender} · ${existingMeta.affectArchetype}`
                          : "Unreviewed Gemini Live voice"}
                      </p>
                    </div>

                    {/* Keep / Drop Segmented Pill */}
                    <div
                      role="group"
                      aria-label={`Curation for ${voice}`}
                      className="inline-grid shrink-0 grid-cols-2 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] font-mono text-[11px]"
                    >
                      <button
                        type="button"
                        aria-pressed={entry.decision === "keep"}
                        onClick={() => toggleDecision(voice, "keep")}
                        className={cn(
                          "px-2.5 py-1 transition-colors",
                          entry.decision === "keep"
                            ? "bg-[var(--accent-secondary-soft)] font-medium text-[var(--accent-secondary)]"
                            : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        )}
                      >
                        Keep
                      </button>
                      <button
                        type="button"
                        aria-pressed={entry.decision === "drop"}
                        onClick={() => toggleDecision(voice, "drop")}
                        className={cn(
                          "border-l border-[var(--border-hairline)] px-2.5 py-1 transition-colors",
                          entry.decision === "drop"
                            ? "bg-[#F43F5E]/15 font-medium text-[#F43F5E]"
                            : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        )}
                      >
                        Drop
                      </button>
                    </div>
                  </div>

                  {/* Character-Fit Tag Pills */}
                  <div className="flex flex-wrap gap-1.5">
                    {CHARACTER_FIT_TAGS.map((tag) => {
                      const active = entry.tags.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleTag(voice, tag)}
                          className={cn(
                            "rounded-[2px] border px-2 py-0.5 font-mono text-[10px] tracking-[0.04em] transition-colors",
                            active
                              ? "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]"
                              : "border-[var(--border-hairline)] bg-transparent text-[var(--text-muted)] hover:border-[var(--border-bracket)] hover:text-[var(--text-secondary)]"
                          )}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Audition Action + Live Waveform */}
                <div className="flex items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-3">
                  <Button
                    variant={isThisActive ? "outline" : "primary"}
                    size="sm"
                    onClick={() => void handleAuditionVoice(voice)}
                    className="flex-1"
                  >
                    {isThisActive ? (
                      <>
                        <Square className="h-3 w-3" />
                        {auditionStatus === "connecting"
                          ? "Connecting…"
                          : "Stop"}
                      </>
                    ) : (
                      <>
                        <Play className="h-3 w-3" />
                        Audition Voice
                      </>
                    )}
                  </Button>

                  <div
                    className="flex h-6 w-12 items-end justify-end gap-0.5"
                    aria-hidden="true"
                  >
                    {waveformBars.map((level, idx) => (
                      <span
                        key={idx}
                        className={cn(
                          "w-1 rounded-[1px]",
                          isThisActive
                            ? "bg-[var(--accent-primary)]"
                            : "bg-[var(--border-hairline)]"
                        )}
                        style={{
                          height: isThisActive
                            ? `${Math.max(18, Math.min(100, Math.round(level * 100)))}%`
                            : "18%",
                        }}
                      />
                    ))}
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      </main>
    </DesktopFrame>
  );
}
