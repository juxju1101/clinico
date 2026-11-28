import type { LiveServerMessage } from "@google/genai";
import { performance } from "node:perf_hooks";
import {
  AudioBandSmoother,
  TARGET_OUTPUT_SAMPLE_RATE,
  base64ToInt16,
  float32ToInt16Pcm,
  int16ToBase64,
  resampleFloat32,
} from "../src/modules/voice/audioIO";
import { GeminiLiveAdapter } from "../src/modules/voice/geminiAdapter";
import {
  VoiceTelemetryCollector,
  exportTelemetryMarkdown,
  type VoiceTelemetrySnapshot,
} from "../src/modules/voice/telemetry";

interface CliOptions {
  baseUrl: string;
  turns: number;
  bargeIns: number;
  jsonOut: boolean;
}

interface EndpointCheckResult {
  name: string;
  status: number;
  ok: boolean;
  latencyMs: number;
  detail: string;
}

interface StressScenarioResult {
  name: string;
  passed: boolean;
  durationMs: number;
  details: string;
}

function parseArgs(argv: string[]): CliOptions {
  let baseUrl = "http://127.0.0.1:3000";
  let turns = 8;
  let bargeIns = 12;
  let jsonOut = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--base-url" && argv[i + 1]) {
      baseUrl = argv[++i].replace(/\/+$/, "");
    } else if (arg === "--turns" && argv[i + 1]) {
      turns = Math.max(1, Number.parseInt(argv[++i], 10) || 8);
    } else if (arg === "--barge-ins" && argv[i + 1]) {
      bargeIns = Math.max(1, Number.parseInt(argv[++i], 10) || 12);
    } else if (arg === "--json") {
      jsonOut = true;
    }
  }

  return { baseUrl, turns, bargeIns, jsonOut };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createSilentPcm16Base64(samples = 480): string {
  const pcm = new Int16Array(samples);
  for (let i = 0; i < samples; i++) {
    pcm[i] = Math.round(Math.sin(i * 0.08) * 1800);
  }
  return int16ToBase64(pcm);
}

/**
 * Lightweight Web Audio + MediaDevices polyfill for exercising PcmAudioPlayer
 * and GeminiLiveAdapter in Node.js without touching browser-only globals.
 */
function installNodeAudioPolyfills() {
  let createdSources = 0;
  let activeSources = 0;
  let closedContexts = 0;

  class MockAudioBufferSourceNode {
    buffer: { duration: number } | null = null;
    onended: (() => void) | null = null;
    private timer: ReturnType<typeof setTimeout> | null = null;

    constructor() {
      createdSources++;
      activeSources++;
    }

    connect() {}
    disconnect() {
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = null;
      }
      if (activeSources > 0) activeSources--;
    }
    start() {
      this.timer = setTimeout(() => {
        this.onended?.();
      }, 20);
    }
    stop() {
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = null;
      }
    }
  }

  class MockGainNode {
    gain = { value: 1 };
    connect() {}
    disconnect() {}
  }

  class MockAnalyserNode {
    fftSize = 1024;
    frequencyBinCount = 512;
    smoothingTimeConstant = 0.35;
    connect() {}
    disconnect() {}
    getFloatTimeDomainData(arr: Float32Array) {
      arr.fill(0.05);
    }
    getByteFrequencyData(arr: Uint8Array) {
      arr.fill(32);
    }
  }

  class MockAudioContext {
    state: "running" | "suspended" | "closed" = "running";
    currentTime = 0;
    sampleRate = TARGET_OUTPUT_SAMPLE_RATE;
    destination = {};

    async resume() {
      this.state = "running";
    }
    async close() {
      this.state = "closed";
      closedContexts++;
    }
    createGain() {
      return new MockGainNode();
    }
    createAnalyser() {
      return new MockAnalyserNode();
    }
    createBuffer(_channels: number, length: number, sampleRate: number) {
      return {
        duration: length / sampleRate,
        getChannelData: () => new Float32Array(length),
      };
    }
    createBufferSource() {
      return new MockAudioBufferSourceNode();
    }
  }

  const g = globalThis as Record<string, unknown>;
  const origAudioContext = g.AudioContext;
  const origRaf = g.requestAnimationFrame;
  const origCaf = g.cancelAnimationFrame;

  g.AudioContext = MockAudioContext;
  g.requestAnimationFrame = (cb: () => void) =>
    setTimeout(cb, 16) as unknown as number;
  g.cancelAnimationFrame = (id: number) =>
    clearTimeout(id as unknown as ReturnType<typeof setTimeout>);

  return {
    getStats: () => ({ createdSources, activeSources, closedContexts }),
    restore: () => {
      g.AudioContext = origAudioContext;
      g.requestAnimationFrame = origRaf;
      g.cancelAnimationFrame = origCaf;
    },
  };
}

async function runHttpEndpointChecks(
  baseUrl: string
): Promise<EndpointCheckResult[]> {
  const results: EndpointCheckResult[] = [];

  const endpoints: Array<{
    name: string;
    path: string;
    method?: string;
    body?: string;
    acceptStatuses: number[];
  }> = [
    {
      name: "GET /api/voice/config",
      path: "/api/voice/config",
      acceptStatuses: [200],
    },
    {
      name: "GET /api/voice/health",
      path: "/api/voice/health",
      acceptStatuses: [200, 502, 503],
    },
    {
      name: "POST /api/voice/gemini-token",
      path: "/api/voice/gemini-token",
      method: "POST",
      body: "{}",
      acceptStatuses: [200, 500, 502],
    },
    {
      name: "GET /dev/voice/telemetry",
      path: "/dev/voice/telemetry",
      acceptStatuses: [200],
    },
  ];

  for (const ep of endpoints) {
    const start = performance.now();
    try {
      const res = await fetch(`${baseUrl}${ep.path}`, {
        method: ep.method ?? "GET",
        headers: ep.body ? { "Content-Type": "application/json" } : undefined,
        body: ep.body,
      });
      const latencyMs = Math.round((performance.now() - start) * 10) / 10;
      const text = await res.text();
      results.push({
        name: ep.name,
        status: res.status,
        ok: ep.acceptStatuses.includes(res.status),
        latencyMs,
        detail: text.slice(0, 140).replace(/\s+/g, " "),
      });
    } catch (err) {
      results.push({
        name: ep.name,
        status: 0,
        ok: false,
        latencyMs: Math.round((performance.now() - start) * 10) / 10,
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Concurrent burst of 5 token mint requests
  const burstStart = performance.now();
  const burstResponses = await Promise.allSettled(
    Array.from({ length: 5 }, () =>
      fetch(`${baseUrl}/api/voice/gemini-token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      })
    )
  );
  const burstLatency = Math.round((performance.now() - burstStart) * 10) / 10;
  const burstStatuses = burstResponses.map((r) =>
    r.status === "fulfilled" ? r.value.status : 0
  );
  const burstOk = burstStatuses.every((s) => s === 200 || s === 500 || s === 502);
  results.push({
    name: "POST /api/voice/gemini-token (5x burst)",
    status: burstStatuses[0] ?? 0,
    ok: burstOk,
    latencyMs: burstLatency,
    detail: `statuses=[${burstStatuses.join(",")}]`,
  });

  return results;
}

async function runAdapterPipelineStress(
  options: CliOptions
): Promise<{
  scenarios: StressScenarioResult[];
  snapshot: VoiceTelemetrySnapshot;
}> {
  const polyfill = installNodeAudioPolyfills();
  const collector = new VoiceTelemetryCollector({
    sessionId: "stress-pipeline-eval",
    maxEvents: 500,
    maxSamples: 500,
  });

  const scenarios: StressScenarioResult[] = [];
  const audioChunkB64 = createSilentPcm16Base64(480);

  // Mock global fetch for /api/voice/gemini-token inside GeminiLiveAdapter
  const g = globalThis as Record<string, unknown>;
  const origFetch = g.fetch;
  let tokenMintCount = 0;

  // Track active mock session callbacks so the stress harness can drive server events
  interface MockCallbacks {
    onmessage?: (msg: LiveServerMessage) => void;
    onerror?: (err: { message?: string }) => void;
    onclose?: (evt: { code?: number; reason?: string }) => void;
  }

  let latestCallbacks = null as MockCallbacks | null;
  const emitServer = (msg: Partial<LiveServerMessage>) => {
    latestCallbacks?.onmessage?.(msg as LiveServerMessage);
  };
  let mockConnectAttempts = 0;
  let failNextConnect = false;
  let sentClientContents = 0;
  let sentToolResponses = 0;

  g.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url.endsWith("/api/voice/gemini-token")) {
      tokenMintCount++;
      await sleep(8);
      return new Response(
        JSON.stringify({
          token: `ephemeral-stress-token-${tokenMintCount}`,
          model: "gemini-3.8-live",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return (origFetch as typeof fetch)(input, init);
  };

  try {
    const adapter = new GeminiLiveAdapter(
      {
        onTelemetryEvent: (evt) => {
          collector.record(evt);
        },
      },
      {
        connectLive: async ({ callbacks }) => {
          mockConnectAttempts++;
          await sleep(12);
          if (failNextConnect) {
            failNextConnect = false;
            throw new Error("Simulated transient handshake failure");
          }
          latestCallbacks = callbacks;
          return {
            close: () => {},
            sendClientContent: () => {
              sentClientContents++;
            },
            sendRealtimeInput: () => {},
            sendToolResponse: () => {
              sentToolResponses++;
            },
          } as never;
        },
      }
    );

    // Scenario 1: Initial Connect + Multi-Turn Session (TTFA, Turn Latency, set_emotion)
    const s1Start = performance.now();
    await adapter.connect({
      systemPrompt: "You are a simulated patient.",
      initialMuted: true,
    });

    for (let t = 0; t < options.turns; t++) {
      await adapter.sendText(`Clinical question turn ${t + 1}`);
      await sleep(18 + (t % 3) * 12);

      emitServer({
        serverContent: {
          outputTranscription: { text: "Ich habe ", finished: false },
          modelTurn: {
            parts: [
              {
                inlineData: {
                  mimeType: "audio/pcm;rate=24000",
                  data: audioChunkB64,
                },
              },
            ],
          },
        },
      });

      if (t % 2 === 0) {
        emitServer({
          toolCall: {
            functionCalls: [
              {
                id: `call-${t}`,
                name: "set_emotion",
                args: {
                  emotion: t % 4 === 0 ? "anxious" : "in_pain",
                  reason: "Discussing chest pain",
                },
              },
            ],
          },
        });
      }

      await sleep(15);
      emitServer({
        serverContent: {
          outputTranscription: { text: "Schmerzen in der Brust.", finished: true },
          turnComplete: true,
        },
      });
    }

    const snap1 = collector.getSnapshot();
    scenarios.push({
      name: "Multi-turn live session",
      passed:
        snap1.ttfa.count === options.turns &&
        snap1.turnLatency.count === options.turns &&
        snap1.emotionToolLatency.count >= Math.floor(options.turns / 2) &&
        sentToolResponses >= Math.floor(options.turns / 2),
      durationMs: Math.round((performance.now() - s1Start) * 10) / 10,
      details: `turns=${snap1.turnLatency.count}, ttfa_p50=${snap1.ttfa.p50}ms, turn_p50=${snap1.turnLatency.p50}ms, emotion_calls=${snap1.emotionToolLatency.count}`,
    });

    // Scenario 2: Rapid Barge-In Interruptions
    const s2Start = performance.now();
    for (let i = 0; i < options.bargeIns; i++) {
      emitServer({
        serverContent: {
          modelTurn: {
            parts: [
              {
                inlineData: {
                  mimeType: "audio/pcm;rate=24000",
                  data: audioChunkB64,
                },
              },
            ],
          },
        },
      });
      emitServer({
        serverContent: { interrupted: true },
      });
    }
    await sleep(5);
    const polyStatsAfterBargeIn = polyfill.getStats();
    const snap2 = collector.getSnapshot();
    scenarios.push({
      name: "Rapid barge-in interruptions",
      passed:
        snap2.bargeInLatency.count >= options.bargeIns &&
        polyStatsAfterBargeIn.activeSources === 0,
      durationMs: Math.round((performance.now() - s2Start) * 10) / 10,
      details: `interrupts=${snap2.bargeInLatency.count}, max=${snap2.bargeInLatency.max}ms, activeSources=${polyStatsAfterBargeIn.activeSources}`,
    });

    // Scenario 3: VAD False-Trigger & Silent-Nudge Triggers
    const s3Start = performance.now();
    const falseInputs = ["", "   ", "...", "?", "!"];
    for (const noise of falseInputs) {
      emitServer({
        serverContent: {
          inputTranscription: { text: noise, finished: true },
        },
      });
    }
    const beforeNudgeCount = sentClientContents;
    await adapter.sendSystemNudge(
      "[System note: Clinician quiet. Prompt briefly.]"
    );
    const snap3 = collector.getSnapshot();
    scenarios.push({
      name: "VAD false-triggers & silent-nudge",
      passed:
        snap3.vadFalseTriggerCount === falseInputs.length &&
        snap3.silenceNudgeCount === 1 &&
        sentClientContents === beforeNudgeCount + 1,
      durationMs: Math.round((performance.now() - s3Start) * 10) / 10,
      details: `vadFalseTriggers=${snap3.vadFalseTriggerCount}, silenceNudges=${snap3.silenceNudgeCount}`,
    });

    // Scenario 4: Simulated Disconnect & Reconnect Recovery (GoAway + Close 1006)
    const s4Start = performance.now();
    emitServer({
      sessionResumptionUpdate: {
        resumable: true,
        newHandle: "resume-handle-abc123",
      },
    });
    emitServer({ goAway: { timeLeft: "1s" } });
    // Wait for RECONNECT_DELAYS_MS[0] (500ms) + connect
    await sleep(650);
    const recoveredFirst = adapter.status === "connected";

    // Now simulate unexpected close 1006 where first reconnect fails (expired handle)
    failNextConnect = true;
    latestCallbacks?.onclose?.({ code: 1006, reason: "Simulated network drop" });
    await sleep(2200);
    const recoveredSecond = adapter.status === "connected";

    const snap4 = collector.getSnapshot();
    scenarios.push({
      name: "Disconnect & reconnect recovery",
      passed:
        recoveredFirst &&
        recoveredSecond &&
        snap4.reconnectRecovery.count >= 2,
      durationMs: Math.round((performance.now() - s4Start) * 10) / 10,
      details: `recoveries=${snap4.reconnectRecovery.count}, p50=${snap4.reconnectRecovery.p50}ms, attempts=${mockConnectAttempts}`,
    });

    // Scenario 5: Rapid Connect / Disconnect & Overlapping Connect Race Condition
    const s5Start = performance.now();
    const overlap1 = adapter.connect({
      systemPrompt: "Overlap 1",
      initialMuted: true,
    });
    const overlap2 = adapter.connect({
      systemPrompt: "Overlap 2",
      initialMuted: true,
    });
    await Promise.allSettled([overlap1, overlap2]);
    const overlapSurvived = adapter.status === "connected";

    const raceConnectPromise = adapter.connect({
      systemPrompt: "Race test",
      initialMuted: true,
    });
    await adapter.disconnect();
    await raceConnectPromise.catch(() => {});
    const raceClean =
      overlapSurvived && (adapter.status as string) === "disconnected";
    scenarios.push({
      name: "Rapid connect/disconnect race guard",
      passed: raceClean,
      durationMs: Math.round((performance.now() - s5Start) * 10) / 10,
      details: `overlapSurvived=${overlapSurvived}, finalStatus=${adapter.status}, closedContexts=${polyfill.getStats().closedContexts}`,
    });

    // Scenario 6: Audio DSP & Ring-Buffer Memory Bound Check
    const s6Start = performance.now();
    const smoother = new AudioBandSmoother();
    const inputAudio = new Float32Array(1600);
    for (let i = 0; i < inputAudio.length; i++) {
      inputAudio[i] = Math.sin(i * 0.1) * 0.4;
    }
    for (let i = 0; i < 600; i++) {
      const resampled = resampleFloat32(inputAudio, 48000, 16000);
      const pcm = float32ToInt16Pcm(resampled);
      const b64 = int16ToBase64(pcm);
      const decoded = base64ToInt16(b64);
      smoother.update({ rms: 0.3, low: 0.4, mid: 0.2, high: 0.1 });
      if (decoded.length === 0) throw new Error("Empty decoded PCM");
    }
    // Pump 600 events into collector and verify cap at 500
    for (let i = 0; i < 600; i++) {
      collector.record({ type: "ttfa", durationMs: 100 + (i % 50) });
    }
    const finalSnap = collector.getSnapshot();
    const bounded =
      finalSnap.events.length <= 500 && finalSnap.ttfa.samples.length <= 500;
    scenarios.push({
      name: "Audio DSP & ring-buffer memory bound",
      passed: bounded,
      durationMs: Math.round((performance.now() - s6Start) * 10) / 10,
      details: `events=${finalSnap.events.length}/500, ttfaSamples=${finalSnap.ttfa.samples.length}/500`,
    });

    // Reset synthetic 600 TTFA events? No, keep a clean snapshot without the 600 synthetic ones
    // by returning snap4 (realistic session snapshot) or keeping finalSnap.
    // Let's return snap4 so the telemetry report reflects the actual pipeline scenarios!
    return { scenarios, snapshot: snap4 };
  } finally {
    g.fetch = origFetch;
    polyfill.restore();
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const httpChecks = await runHttpEndpointChecks(options.baseUrl);
  const { scenarios, snapshot } = await runAdapterPipelineStress(options);

  const allHttpPassed = httpChecks.every((c) => c.ok);
  const allScenariosPassed = scenarios.every((s) => s.passed);
  const passed = allHttpPassed && allScenariosPassed;

  if (options.jsonOut) {
    console.log(
      JSON.stringify(
        {
          passed,
          baseUrl: options.baseUrl,
          httpChecks,
          scenarios,
          snapshot,
        },
        null,
        2
      )
    );
  } else {
    console.log("=== Voice Pipeline Stress Test ===");
    console.log(`Target: ${options.baseUrl}`);
    console.log("\n-- HTTP Endpoints --");
    for (const c of httpChecks) {
      console.log(
        `[${c.ok ? "PASS" : "FAIL"}] ${c.name} -> HTTP ${c.status} (${c.latencyMs}ms) ${c.detail}`
      );
    }
    console.log("\n-- Pipeline Scenarios --");
    for (const s of scenarios) {
      console.log(
        `[${s.passed ? "PASS" : "FAIL"}] ${s.name} (${s.durationMs}ms) -> ${s.details}`
      );
    }
    console.log("\n-- Telemetry Summary --");
    console.log(exportTelemetryMarkdown(snapshot));
  }

  if (!passed) {
    process.exitCode = 1;
  }
}

void main();
