import type { VoiceProvider } from "./types";

export type VoiceTelemetryEventType =
  | "session_connect_start"
  | "session_connected"
  | "session_disconnected"
  | "session_error"
  | "ttfa"
  | "turn_latency"
  | "emotion_tool"
  | "barge_in"
  | "vad_false_trigger"
  | "reconnect_start"
  | "reconnect_recovered"
  | "reconnect_failed"
  | "provider_failover"
  | "silence_nudge";

export interface VoiceTelemetryEvent {
  id: string;
  type: VoiceTelemetryEventType;
  timestamp: number;
  durationMs?: number;
  provider?: VoiceProvider;
  message?: string;
  meta?: Record<string, string | number | boolean | null>;
}

export interface LatencyStats {
  count: number;
  min: number | null;
  p50: number | null;
  p95: number | null;
  max: number | null;
  avg: number | null;
  last: number | null;
  samples: number[];
}

export interface HistogramBucket {
  label: string;
  minMs: number;
  maxMs: number | null;
  count: number;
  percentage: number;
}

export interface VoiceTelemetrySnapshot {
  sessionId: string;
  provider: VoiceProvider | null;
  startedAt: number | null;
  updatedAt: number;
  ttfa: LatencyStats;
  turnLatency: LatencyStats;
  emotionToolLatency: LatencyStats;
  bargeInLatency: LatencyStats;
  reconnectRecovery: LatencyStats;
  vadFalseTriggerCount: number;
  reconnectCount: number;
  reconnectFailureCount: number;
  silenceNudgeCount: number;
  errorCount: number;
  totalEvents: number;
  events: VoiceTelemetryEvent[];
}

export interface VoiceTelemetryCollectorOptions {
  sessionId?: string;
  maxEvents?: number;
  maxSamples?: number;
}

const DEFAULT_MAX_EVENTS = 500;
const DEFAULT_MAX_SAMPLES = 500;
const DEFAULT_BUCKET_EDGES_MS = [150, 300, 500, 800, 1200] as const;

function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(p * sorted.length) - 1)
  );
  return sorted[idx];
}

export function computeLatencyStats(samples: readonly number[]): LatencyStats {
  if (samples.length === 0) {
    return {
      count: 0,
      min: null,
      p50: null,
      p95: null,
      max: null,
      avg: null,
      last: null,
      samples: [],
    };
  }

  const copy = samples.slice();
  const sorted = copy.slice().sort((a, b) => a - b);
  let sum = 0;
  for (let i = 0; i < copy.length; i++) {
    sum += copy[i];
  }

  return {
    count: copy.length,
    min: sorted[0],
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    max: sorted[sorted.length - 1],
    avg: Math.round((sum / copy.length) * 10) / 10,
    last: copy[copy.length - 1],
    samples: copy,
  };
}

export function buildHistogramBuckets(
  samples: readonly number[],
  edgesMs: readonly number[] = DEFAULT_BUCKET_EDGES_MS
): HistogramBucket[] {
  const sortedEdges = [...edgesMs].sort((a, b) => a - b);
  const buckets: { label: string; minMs: number; maxMs: number | null; count: number }[] = [];

  let prev = 0;
  for (const edge of sortedEdges) {
    buckets.push({
      label: prev === 0 ? `<${edge}ms` : `${prev}–${edge}ms`,
      minMs: prev,
      maxMs: edge,
      count: 0,
    });
    prev = edge;
  }
  buckets.push({
    label: `>=${prev}ms`,
    minMs: prev,
    maxMs: null,
    count: 0,
  });

  for (const value of samples) {
    for (const bucket of buckets) {
      if (bucket.maxMs === null || value < bucket.maxMs) {
        bucket.count++;
        break;
      }
    }
  }

  const total = samples.length;
  return buckets.map((b) => ({
    ...b,
    percentage: total > 0 ? Math.round((b.count / total) * 1000) / 10 : 0,
  }));
}

function pushBounded<T>(arr: T[], item: T, maxLength: number): void {
  arr.push(item);
  if (arr.length > maxLength) {
    arr.splice(0, arr.length - maxLength);
  }
}

export class VoiceTelemetryCollector {
  private sessionId: string;
  private readonly maxEvents: number;
  private readonly maxSamples: number;

  private provider: VoiceProvider | null = null;
  private startedAt: number | null = null;
  private updatedAt: number = Date.now();

  private ttfaSamples: number[] = [];
  private turnLatencySamples: number[] = [];
  private emotionToolSamples: number[] = [];
  private bargeInSamples: number[] = [];
  private reconnectSamples: number[] = [];

  private vadFalseTriggerCount = 0;
  private reconnectCount = 0;
  private reconnectFailureCount = 0;
  private silenceNudgeCount = 0;
  private errorCount = 0;
  private totalEvents = 0;

  private events: VoiceTelemetryEvent[] = [];
  private listeners = new Set<(snapshot: VoiceTelemetrySnapshot) => void>();
  private cachedSnapshot: VoiceTelemetrySnapshot | null = null;

  constructor(options: VoiceTelemetryCollectorOptions = {}) {
    this.sessionId = options.sessionId ?? "voice-session";
    this.maxEvents = Math.max(10, options.maxEvents ?? DEFAULT_MAX_EVENTS);
    this.maxSamples = Math.max(10, options.maxSamples ?? DEFAULT_MAX_SAMPLES);
  }

  setSessionId(sessionId: string): void {
    if (this.sessionId === sessionId) return;
    this.sessionId = sessionId;
    this.invalidateAndNotify();
  }

  record(
    input: Omit<VoiceTelemetryEvent, "id" | "timestamp"> & {
      id?: string;
      timestamp?: number;
    }
  ): VoiceTelemetryEvent {
    const now = input.timestamp ?? Date.now();
    const event: VoiceTelemetryEvent = {
      id: input.id ?? crypto.randomUUID(),
      type: input.type,
      timestamp: now,
      durationMs:
        typeof input.durationMs === "number" && Number.isFinite(input.durationMs)
          ? Math.max(0, Math.round(input.durationMs * 100) / 100)
          : undefined,
      provider: input.provider,
      message: input.message,
      meta: input.meta,
    };

    if (event.provider) {
      this.provider = event.provider;
    }
    if (this.startedAt === null) {
      this.startedAt = now;
    }
    this.updatedAt = now;
    this.totalEvents++;

    switch (event.type) {
      case "ttfa":
        if (event.durationMs !== undefined) {
          pushBounded(this.ttfaSamples, event.durationMs, this.maxSamples);
        }
        break;
      case "turn_latency":
        if (event.durationMs !== undefined) {
          pushBounded(this.turnLatencySamples, event.durationMs, this.maxSamples);
        }
        break;
      case "emotion_tool":
        if (event.durationMs !== undefined) {
          pushBounded(this.emotionToolSamples, event.durationMs, this.maxSamples);
        }
        break;
      case "barge_in":
        if (event.durationMs !== undefined) {
          pushBounded(this.bargeInSamples, event.durationMs, this.maxSamples);
        }
        break;
      case "reconnect_recovered":
        if (event.durationMs !== undefined) {
          pushBounded(this.reconnectSamples, event.durationMs, this.maxSamples);
        }
        break;
      case "reconnect_start":
        this.reconnectCount++;
        break;
      case "reconnect_failed":
        this.reconnectFailureCount++;
        break;
      case "vad_false_trigger":
        this.vadFalseTriggerCount++;
        break;
      case "silence_nudge":
        this.silenceNudgeCount++;
        break;
      case "session_error":
        this.errorCount++;
        break;
      default:
        break;
    }

    pushBounded(this.events, event, this.maxEvents);
    this.invalidateAndNotify();
    return event;
  }

  getSnapshot(): VoiceTelemetrySnapshot {
    if (this.cachedSnapshot) {
      return this.cachedSnapshot;
    }

    this.cachedSnapshot = {
      sessionId: this.sessionId,
      provider: this.provider,
      startedAt: this.startedAt,
      updatedAt: this.updatedAt,
      ttfa: computeLatencyStats(this.ttfaSamples),
      turnLatency: computeLatencyStats(this.turnLatencySamples),
      emotionToolLatency: computeLatencyStats(this.emotionToolSamples),
      bargeInLatency: computeLatencyStats(this.bargeInSamples),
      reconnectRecovery: computeLatencyStats(this.reconnectSamples),
      vadFalseTriggerCount: this.vadFalseTriggerCount,
      reconnectCount: this.reconnectCount,
      reconnectFailureCount: this.reconnectFailureCount,
      silenceNudgeCount: this.silenceNudgeCount,
      errorCount: this.errorCount,
      totalEvents: this.totalEvents,
      events: this.events.slice(),
    };

    return this.cachedSnapshot;
  }

  subscribe(listener: (snapshot: VoiceTelemetrySnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  reset(): void {
    this.startedAt = null;
    this.updatedAt = Date.now();
    this.ttfaSamples = [];
    this.turnLatencySamples = [];
    this.emotionToolSamples = [];
    this.bargeInSamples = [];
    this.reconnectSamples = [];
    this.vadFalseTriggerCount = 0;
    this.reconnectCount = 0;
    this.reconnectFailureCount = 0;
    this.silenceNudgeCount = 0;
    this.errorCount = 0;
    this.totalEvents = 0;
    this.events = [];
    this.invalidateAndNotify();
  }

  private invalidateAndNotify(): void {
    this.cachedSnapshot = null;
    if (this.listeners.size === 0) return;
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }
}

function fmtMs(value: number | null): string {
  return value === null ? "—" : `${value} ms`;
}

export function exportTelemetryJson(snapshot: VoiceTelemetrySnapshot): string {
  return JSON.stringify(snapshot, null, 2);
}

export function exportTelemetryMarkdown(snapshot: VoiceTelemetrySnapshot): string {
  const rows = [
    ["Time-to-First-Audio (TTFA)", snapshot.ttfa],
    ["End-to-End Turn Latency", snapshot.turnLatency],
    ["`set_emotion` Tool Latency", snapshot.emotionToolLatency],
    ["Barge-In Interruption Response", snapshot.bargeInLatency],
    ["WebSocket Reconnect Recovery", snapshot.reconnectRecovery],
  ] as const;

  const lines: string[] = [
    `# Voice Pipeline Telemetry Report`,
    "",
    `- **Session ID:** \`${snapshot.sessionId}\``,
    `- **Provider:** \`${snapshot.provider ?? "unknown"}\``,
    `- **Started:** ${snapshot.startedAt ? new Date(snapshot.startedAt).toISOString() : "—"}`,
    `- **Updated:** ${new Date(snapshot.updatedAt).toISOString()}`,
    `- **Total Events:** ${snapshot.totalEvents}`,
    "",
    `## Latency Summary`,
    "",
    `| Metric | Count | Min | p50 | p95 | Max | Avg |`,
    `| --- | ---: | ---: | ---: | ---: | ---: | ---: |`,
    ...rows.map(
      ([label, stats]) =>
        `| ${label} | ${stats.count} | ${fmtMs(stats.min)} | ${fmtMs(stats.p50)} | ${fmtMs(stats.p95)} | ${fmtMs(stats.max)} | ${fmtMs(stats.avg)} |`
    ),
    "",
    `## Reliability Counters`,
    "",
    `| Counter | Value |`,
    `| --- | ---: |`,
    `| VAD False Triggers | ${snapshot.vadFalseTriggerCount} |`,
    `| Reconnect Attempts | ${snapshot.reconnectCount} |`,
    `| Reconnect Failures | ${snapshot.reconnectFailureCount} |`,
    `| Silence Nudges | ${snapshot.silenceNudgeCount} |`,
    `| Session Errors | ${snapshot.errorCount} |`,
  ];

  if (snapshot.events.length > 0) {
    lines.push(
      "",
      `## Recent Events (last ${Math.min(25, snapshot.events.length)})`,
      "",
      `| Time | Type | Duration | Message |`,
      `| --- | --- | ---: | --- |`
    );
    const recent = snapshot.events.slice(-25).reverse();
    for (const evt of recent) {
      const time = new Date(evt.timestamp).toISOString().split("T")[1]?.replace("Z", "") ?? "";
      const dur = evt.durationMs !== undefined ? `${evt.durationMs} ms` : "—";
      const msg = (evt.message ?? "").replace(/\|/g, "\\|");
      lines.push(`| ${time} | \`${evt.type}\` | ${dur} | ${msg} |`);
    }
  }

  return lines.join("\n");
}
