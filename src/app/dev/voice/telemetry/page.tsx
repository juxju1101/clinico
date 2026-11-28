"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Check,
  Copy,
  Download,
  Mic,
  MicOff,
  Moon,
  Play,
  Radio,
  RotateCcw,
  Send,
  Square,
  Sun,
} from "lucide-react";
import { AveliosLogo } from "@/components/avelios/AveliosLogo";
import {
  ClinicalBadge,
  SectionMicroLabel,
  type ClinicalBadgeTone,
} from "@/components/avelios/AveliosPrimitives";
import {
  buildHistogramBuckets,
  exportTelemetryJson,
  exportTelemetryMarkdown,
  useVoiceSession,
  type HistogramBucket,
  type LatencyStats,
  type VoiceTelemetryEventType,
} from "@/modules/voice";

function fmtMs(value: number | null): string {
  return value === null ? "—" : `${value} ms`;
}

function eventTone(type: VoiceTelemetryEventType): ClinicalBadgeTone {
  switch (type) {
    case "session_connected":
    case "reconnect_recovered":
    case "ttfa":
      return "mint";
    case "turn_latency":
    case "emotion_tool":
    case "session_connect_start":
      return "blue";
    case "barge_in":
    case "vad_false_trigger":
    case "reconnect_start":
    case "silence_nudge":
      return "warning";
    case "session_error":
    case "reconnect_failed":
      return "danger";
    default:
      return "neutral";
  }
}

function statusTone(status: string): ClinicalBadgeTone {
  switch (status) {
    case "connected":
      return "mint";
    case "connecting":
    case "reconnecting":
      return "warning";
    case "error":
      return "danger";
    default:
      return "neutral";
  }
}

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function HistogramCard({
  title,
  stats,
  buckets,
  accentColor,
}: {
  title: string;
  stats: LatencyStats;
  buckets: HistogramBucket[];
  accentColor: string;
}) {
  const maxCount = Math.max(1, ...buckets.map((b) => b.count));

  return (
    <section
      style={{
        backgroundColor: "var(--av-surface)",
        borderColor: "var(--av-border)",
      }}
      className="rounded-lg border p-4 flex flex-col gap-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <SectionMicroLabel>{title}</SectionMicroLabel>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-lg font-semibold font-mono tabular-nums">
              {fmtMs(stats.p50)}
            </span>
            <span
              style={{ color: "var(--av-text-muted)" }}
              className="text-xs font-mono"
            >
              p50 · p95 {fmtMs(stats.p95)} · n={stats.count}
            </span>
          </div>
        </div>
        <ClinicalBadge tone="neutral">
          max {fmtMs(stats.max)}
        </ClinicalBadge>
      </div>

      <div className="flex flex-col gap-2">
        {buckets.map((bucket) => {
          const widthPct =
            stats.count > 0 ? Math.max(2, (bucket.count / maxCount) * 100) : 0;
          return (
            <div
              key={bucket.label}
              className="grid grid-cols-[84px_1fr_56px] items-center gap-2 text-xs font-mono"
            >
              <span style={{ color: "var(--av-text-muted)" }}>
                {bucket.label}
              </span>
              <div
                style={{ backgroundColor: "var(--av-surface-subtle)" }}
                className="h-3.5 rounded-[3px] overflow-hidden"
              >
                <div
                  style={{
                    width: `${bucket.count === 0 ? 0 : widthPct}%`,
                    backgroundColor: accentColor,
                  }}
                  className="h-full transition-all duration-200"
                />
              </div>
              <span className="text-right tabular-nums">
                {bucket.count}
                <span style={{ color: "var(--av-text-muted)" }}>
                  {stats.count > 0 ? ` (${Math.round(bucket.percentage)}%)` : ""}
                </span>
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default function VoiceTelemetryPage() {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [textInput, setTextInput] = useState("");
  const [eventFilter, setEventFilter] = useState<string>("all");
  const [copiedType, setCopiedType] = useState<"json" | "md" | null>(null);

  const voice = useVoiceSession({
    sessionId: "dev-telemetry-diagnostics",
    initialMuted: true,
    silenceNudgeMs: 12000,
  });

  const { telemetry, telemetryCollector, resetTelemetry } = voice;

  const ttfaBuckets = useMemo(
    () => buildHistogramBuckets(telemetry.ttfa.samples),
    [telemetry.ttfa.samples]
  );

  const turnBuckets = useMemo(
    () =>
      buildHistogramBuckets(telemetry.turnLatency.samples, [
        300, 600, 1000, 1500, 2500,
      ]),
    [telemetry.turnLatency.samples]
  );

  const filteredEvents = useMemo(() => {
    const reversed = [...telemetry.events].reverse();
    if (eventFilter === "all") return reversed;
    return reversed.filter((evt) => evt.type === eventFilter);
  }, [telemetry.events, eventFilter]);

  const handleConnect = async () => {
    try {
      await voice.connect({
        systemPrompt:
          "You are a simulated clinical patient presenting with mild chest tightness. Respond concisely in 1-2 sentences.",
        initialMuted: true,
      });
    } catch {
      // Handled by voice.error
    }
  };

  const handleSendTurn = async () => {
    const trimmed = textInput.trim();
    if (!trimmed) return;
    setTextInput("");
    try {
      await voice.sendText(trimmed);
    } catch {
      // Handled by voice.error
    }
  };

  const handleSimulateSampleBurst = () => {
    const samples = [
      { ttfa: 185, turn: 740, emotion: "anxious" },
      { ttfa: 240, turn: 890, emotion: null },
      { ttfa: 310, turn: 1120, emotion: "in_pain" },
      { ttfa: 165, turn: 680, emotion: null },
      { ttfa: 420, turn: 1380, emotion: "relieved" },
    ];

    for (const s of samples) {
      telemetryCollector.record({
        type: "ttfa",
        provider: voice.provider,
        durationMs: s.ttfa,
        message: "Simulated first audio chunk",
      });
      if (s.emotion) {
        telemetryCollector.record({
          type: "emotion_tool",
          provider: voice.provider,
          durationMs: 2.4,
          message: `set_emotion(${s.emotion})`,
          meta: { emotion: s.emotion, deduplicated: false },
        });
      }
      telemetryCollector.record({
        type: "turn_latency",
        provider: voice.provider,
        durationMs: s.turn,
        message: "Simulated turn complete",
      });
    }

    telemetryCollector.record({
      type: "barge_in",
      provider: voice.provider,
      durationMs: 1.8,
      message: "Simulated barge-in audio halt",
      meta: { source: "server_interrupted" },
    });
    telemetryCollector.record({
      type: "vad_false_trigger",
      provider: voice.provider,
      message: "...",
    });
    telemetryCollector.record({
      type: "reconnect_start",
      provider: voice.provider,
      message: "Simulated GoAway",
    });
    telemetryCollector.record({
      type: "reconnect_recovered",
      provider: voice.provider,
      durationMs: 540,
      message: "Simulated WebSocket recovery",
    });
  };

  const handleCopy = async (kind: "json" | "md") => {
    const content =
      kind === "json"
        ? exportTelemetryJson(telemetry)
        : exportTelemetryMarkdown(telemetry);
    await navigator.clipboard.writeText(content);
    setCopiedType(kind);
    setTimeout(() => setCopiedType(null), 1600);
  };

  const latencyRows: Array<{ label: string; stats: LatencyStats }> = [
    { label: "Time-to-First-Audio (TTFA)", stats: telemetry.ttfa },
    { label: "End-to-End Turn Latency", stats: telemetry.turnLatency },
    { label: "set_emotion Tool Latency", stats: telemetry.emotionToolLatency },
    { label: "Barge-In Interruption", stats: telemetry.bargeInLatency },
    { label: "WebSocket Reconnect Recovery", stats: telemetry.reconnectRecovery },
  ];

  return (
    <div
      data-theme={theme}
      style={{
        backgroundColor: "var(--av-bg)",
        color: "var(--av-text)",
      }}
      className="avelios-theme min-h-screen flex flex-col font-sans"
    >
      {/* Top Diagnostic Header */}
      <header
        style={{
          backgroundColor: "var(--av-surface)",
          borderColor: "var(--av-border)",
        }}
        className="border-b px-5 py-3 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3">
          <AveliosLogo />
          <span
            style={{ backgroundColor: "var(--av-border)" }}
            className="h-4 w-px"
          />
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#C2F038]" />
            <h1 className="text-sm font-semibold tracking-tight">
              Voice Pipeline Telemetry
            </h1>
          </div>
          <ClinicalBadge tone={statusTone(voice.status)}>
            {voice.status}
          </ClinicalBadge>
          <ClinicalBadge tone="blue">{voice.provider}</ClinicalBadge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dev/voice"
            style={{
              backgroundColor: "var(--av-surface-subtle)",
              borderColor: "var(--av-border)",
              color: "var(--av-text)",
            }}
            className="h-8 px-3 rounded-md border text-xs font-medium inline-flex items-center hover:opacity-90"
          >
            Voice Sandbox
          </Link>

          <button
            type="button"
            onClick={handleSimulateSampleBurst}
            style={{
              backgroundColor: "var(--av-blue-soft)",
              borderColor: "var(--av-blue-border)",
              color: "var(--av-blue)",
            }}
            className="h-8 px-3 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Radio className="h-3.5 w-3.5" />
            Simulate Burst
          </button>

          <button
            type="button"
            onClick={() => void handleCopy("json")}
            style={{
              backgroundColor: "var(--av-surface-subtle)",
              borderColor: "var(--av-border)",
            }}
            className="h-8 px-2.5 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copiedType === "json" ? (
              <Check className="h-3.5 w-3.5 text-[#C2F038]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            JSON
          </button>

          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                `voice-telemetry-${Date.now()}.json`,
                exportTelemetryJson(telemetry),
                "application/json"
              )
            }
            style={{
              backgroundColor: "var(--av-surface-subtle)",
              borderColor: "var(--av-border)",
            }}
            className="h-8 px-2.5 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            title="Download JSON"
          >
            <Download className="h-3.5 w-3.5" />
            .json
          </button>

          <button
            type="button"
            onClick={() => void handleCopy("md")}
            style={{
              backgroundColor: "var(--av-surface-subtle)",
              borderColor: "var(--av-border)",
            }}
            className="h-8 px-2.5 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copiedType === "md" ? (
              <Check className="h-3.5 w-3.5 text-[#C2F038]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            Markdown
          </button>

          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                `voice-telemetry-${Date.now()}.md`,
                exportTelemetryMarkdown(telemetry),
                "text/markdown"
              )
            }
            style={{
              backgroundColor: "var(--av-mint-soft)",
              borderColor: "var(--av-mint-border)",
              color: "var(--av-mint)",
            }}
            className="h-8 px-2.5 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            title="Download Markdown"
          >
            <Download className="h-3.5 w-3.5" />
            .md
          </button>

          <button
            type="button"
            onClick={resetTelemetry}
            style={{
              backgroundColor: "var(--av-surface-subtle)",
              borderColor: "var(--av-border)",
            }}
            className="h-8 px-2.5 rounded-md border text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
            title="Reset telemetry"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            style={{
              backgroundColor: "var(--av-surface-subtle)",
              borderColor: "var(--av-border)",
            }}
            className="h-8 w-8 rounded-md border inline-flex items-center justify-center cursor-pointer"
            aria-label="Toggle theme"
          >
            {theme === "dark" ? (
              <Sun className="h-3.5 w-3.5" />
            ) : (
              <Moon className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </header>

      <main className="flex-1 p-5 max-w-[1440px] w-full mx-auto flex flex-col gap-5">
        {/* Live Session Control Bar */}
        <section
          style={{
            backgroundColor: "var(--av-surface)",
            borderColor: "var(--av-border)",
          }}
          className="rounded-lg border p-3.5 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            {voice.isConnected || voice.isConnecting ? (
              <button
                type="button"
                onClick={() => void voice.disconnect()}
                style={{
                  backgroundColor: "var(--av-danger-soft)",
                  borderColor: "var(--av-danger-border)",
                  color: "var(--av-danger)",
                }}
                className="h-8 px-3 rounded-md border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Square className="h-3.5 w-3.5" />
                Disconnect
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleConnect()}
                className="h-8 px-3 rounded-full bg-[#C2F038] hover:bg-[#D1F75E] text-[#0B0E11] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="h-3.5 w-3.5" />
                Connect Live Session
              </button>
            )}

            <button
              type="button"
              onClick={voice.toggleMuted}
              disabled={!voice.isConnected}
              style={{
                backgroundColor: "var(--av-surface-subtle)",
                borderColor: "var(--av-border)",
              }}
              className="h-8 px-3 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {voice.isMuted ? (
                <>
                  <MicOff className="h-3.5 w-3.5 text-[#F59E0B]" />
                  Muted
                </>
              ) : (
                <>
                  <Mic className="h-3.5 w-3.5 text-[#C2F038]" />
                  Mic Live
                </>
              )}
            </button>

            {voice.error && (
              <span
                style={{ color: "var(--av-danger)" }}
                className="text-xs font-medium"
              >
                {voice.error}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 flex-1 max-w-md">
            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  void handleSendTurn();
                }
              }}
              placeholder="Send test turn (measures TTFA & turn latency)..."
              disabled={!voice.isConnected}
              style={{
                backgroundColor: "var(--av-surface-subtle)",
                borderColor: "var(--av-border)",
                color: "var(--av-text)",
              }}
              className="h-8 flex-1 rounded-[2px] border px-2.5 text-xs outline-none focus:border-[#C2F038] disabled:opacity-50"
            />
            <button
              type="button"
              onClick={() => void handleSendTurn()}
              disabled={!voice.isConnected || !textInput.trim()}
              className="h-8 px-3.5 rounded-full bg-[#C2F038] hover:bg-[#D1F75E] text-[#0B0E11] text-xs font-medium inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              Send
            </button>
          </div>
        </section>

        {/* KPI Cards */}
        <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            {
              label: "TTFA (p50 / p95)",
              value: fmtMs(telemetry.ttfa.p50),
              sub: `p95 ${fmtMs(telemetry.ttfa.p95)} · n=${telemetry.ttfa.count}`,
            },
            {
              label: "Turn Latency (p50)",
              value: fmtMs(telemetry.turnLatency.p50),
              sub: `max ${fmtMs(telemetry.turnLatency.max)}`,
            },
            {
              label: "set_emotion Latency",
              value: fmtMs(telemetry.emotionToolLatency.p50),
              sub: `calls=${telemetry.emotionToolLatency.count}`,
            },
            {
              label: "Barge-In Halt",
              value: fmtMs(telemetry.bargeInLatency.p50),
              sub: `count=${telemetry.bargeInLatency.count}`,
            },
            {
              label: "VAD False Triggers",
              value: String(telemetry.vadFalseTriggerCount),
              sub: `nudges=${telemetry.silenceNudgeCount}`,
            },
            {
              label: "WS Reconnects",
              value: fmtMs(telemetry.reconnectRecovery.p50),
              sub: `ok=${telemetry.reconnectRecovery.count} / fail=${telemetry.reconnectFailureCount}`,
            },
          ].map((card) => (
            <div
              key={card.label}
              style={{
                backgroundColor: "var(--av-surface)",
                borderColor: "var(--av-border)",
              }}
              className="rounded-lg border p-3.5 flex flex-col gap-1"
            >
              <SectionMicroLabel>{card.label}</SectionMicroLabel>
              <div className="text-xl font-semibold font-mono tabular-nums mt-0.5">
                {card.value}
              </div>
              <div
                style={{ color: "var(--av-text-muted)" }}
                className="text-[11px] font-mono"
              >
                {card.sub}
              </div>
            </div>
          ))}
        </section>

        {/* Live Latency Histograms */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <HistogramCard
            title="Time-to-First-Audio (TTFA) Distribution"
            stats={telemetry.ttfa}
            buckets={ttfaBuckets}
            accentColor="#C2F038"
          />
          <HistogramCard
            title="End-to-End Turn Latency Distribution"
            stats={telemetry.turnLatency}
            buckets={turnBuckets}
            accentColor="#9BA3AE"
          />
        </section>

        {/* Percentile Table */}
        <section
          style={{
            backgroundColor: "var(--av-surface)",
            borderColor: "var(--av-border)",
          }}
          className="rounded-lg border overflow-hidden"
        >
          <div
            style={{ borderColor: "var(--av-border)" }}
            className="px-4 py-2.5 border-b flex items-center justify-between"
          >
            <SectionMicroLabel>Latency Percentile Matrix</SectionMicroLabel>
            <span
              style={{ color: "var(--av-text-muted)" }}
              className="text-[11px] font-mono"
            >
              Total events: {telemetry.totalEvents} · Errors: {telemetry.errorCount}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs font-mono">
              <thead>
                <tr
                  style={{
                    backgroundColor: "var(--av-surface-subtle)",
                    color: "var(--av-text-muted)",
                  }}
                  className="text-left"
                >
                  <th className="px-4 py-2 font-semibold font-sans">Metric</th>
                  <th className="px-3 py-2 text-right">Count</th>
                  <th className="px-3 py-2 text-right">Min</th>
                  <th className="px-3 py-2 text-right">p50</th>
                  <th className="px-3 py-2 text-right">p95</th>
                  <th className="px-3 py-2 text-right">Max</th>
                  <th className="px-4 py-2 text-right">Avg</th>
                </tr>
              </thead>
              <tbody>
                {latencyRows.map((row) => (
                  <tr
                    key={row.label}
                    style={{ borderColor: "var(--av-border)" }}
                    className="border-t"
                  >
                    <td className="px-4 py-2 font-sans font-medium">
                      {row.label}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {row.stats.count}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {fmtMs(row.stats.min)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums font-semibold">
                      {fmtMs(row.stats.p50)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {fmtMs(row.stats.p95)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {fmtMs(row.stats.max)}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {fmtMs(row.stats.avg)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Session Event Log */}
        <section
          style={{
            backgroundColor: "var(--av-surface)",
            borderColor: "var(--av-border)",
          }}
          className="rounded-lg border overflow-hidden flex flex-col"
        >
          <div
            style={{ borderColor: "var(--av-border)" }}
            className="px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2"
          >
            <SectionMicroLabel>
              Session Event Log ({filteredEvents.length})
            </SectionMicroLabel>
            <select
              value={eventFilter}
              onChange={(e) => setEventFilter(e.target.value)}
              aria-label="Filter event type"
              style={{
                backgroundColor: "var(--av-surface-subtle)",
                borderColor: "var(--av-border)",
                color: "var(--av-text)",
              }}
              className="h-7 rounded-md border px-2 text-xs outline-none"
            >
              <option value="all">All Events</option>
              <option value="ttfa">TTFA</option>
              <option value="turn_latency">Turn Latency</option>
              <option value="emotion_tool">set_emotion</option>
              <option value="barge_in">Barge-In</option>
              <option value="vad_false_trigger">VAD False Trigger</option>
              <option value="reconnect_start">Reconnect Start</option>
              <option value="reconnect_recovered">Reconnect Recovered</option>
              <option value="session_error">Session Error</option>
            </select>
          </div>

          <div className="max-h-[340px] overflow-y-auto">
            {filteredEvents.length === 0 ? (
              <div
                style={{ color: "var(--av-text-muted)" }}
                className="p-6 text-center text-xs"
              >
                No telemetry events recorded yet. Connect a live session or click{" "}
                <span className="font-semibold">Simulate Burst</span>.
              </div>
            ) : (
              <table className="w-full text-xs font-mono">
                <tbody>
                  {filteredEvents.map((evt) => {
                    const iso = new Date(evt.timestamp).toISOString();
                    const timePart = iso.split("T")[1]?.replace("Z", "") ?? iso;
                    return (
                      <tr
                        key={evt.id}
                        style={{ borderColor: "var(--av-border)" }}
                        className="border-t"
                      >
                        <td
                          style={{ color: "var(--av-text-muted)" }}
                          className="px-4 py-1.5 whitespace-nowrap w-28"
                        >
                          {timePart}
                        </td>
                        <td className="px-2 py-1.5 whitespace-nowrap w-44">
                          <ClinicalBadge tone={eventTone(evt.type)}>
                            {evt.type}
                          </ClinicalBadge>
                        </td>
                        <td className="px-2 py-1.5 text-right whitespace-nowrap w-24 tabular-nums">
                          {evt.durationMs !== undefined
                            ? `${evt.durationMs} ms`
                            : "—"}
                        </td>
                        <td className="px-4 py-1.5 font-sans">
                          {evt.message ?? "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
