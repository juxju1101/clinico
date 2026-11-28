# Voice Pipeline Benchmark & Telemetry Report

**Branch:** `night/voice-telemetry-eval`  
**Modules:** `src/modules/voice/telemetry.ts`, `src/modules/voice/geminiAdapter.ts`, `src/modules/voice/useVoiceSession.ts`, `src/modules/voice/audioIO.ts`  
**Diagnostics UI:** `/dev/voice/telemetry` (`src/app/dev/voice/telemetry/page.tsx`)  
**Stress Runner:** `scripts/voice-pipeline-stress.ts`

---

## 1. Architecture Overview

The voice telemetry layer is decoupled from Patient Engine domain logic and UI views:

1. **`VoiceTelemetryCollector` (`src/modules/voice/telemetry.ts`)**
   - Headless, bounded ring-buffer collector (`maxEvents = 500`, `maxSamples = 500`) preventing unbounded memory growth during long clinical consultations.
   - Computes exact `min`, `p50`, `p95`, `max`, `avg`, `last`, and histogram buckets (`buildHistogramBuckets`) across all pipeline stages.
   - Exports 1-click JSON (`exportTelemetryJson`) and Markdown (`exportTelemetryMarkdown`) reports.

2. **Non-Intrusive Adapter Instrumentation (`geminiAdapter.ts` & `useVoiceSession.ts`)**
   - Emits structured `VoiceTelemetryEvent` records via optional `onTelemetryEvent` callback on `VoiceAdapterCallbacks`.
   - Tracks:
     - **Time-to-First-Audio (TTFA):** User turn end (`sendText`, `audioStreamEnd`, or `inputTranscription`) to first `audio/*` PCM16 chunk.
     - **End-to-End Turn Latency:** User turn end to `serverContent.turnComplete`.
     - **`set_emotion` Tool Latency:** `toolCall` receipt through `onEmotion` emission and `sendToolResponse`.
     - **Barge-In Interruption Response:** `serverContent.interrupted` (or client `sendText` interrupt) to `PcmAudioPlayer.interrupt()` completion.
     - **VAD False-Trigger Count:** Finished `inputTranscription` bursts containing no alphanumeric characters (noise blips / punctuation-only triggers).
     - **WebSocket Reconnect Recovery Time:** `goAway` or unexpected `onclose` (`reconnect_start`) to `establishSession` reaching `connected` (`reconnect_recovered`).

---

## 2. Measured Pipeline Benchmark (Post-Fix Stress Run)

Command:
```bash
npx tsx scripts/voice-pipeline-stress.ts --base-url http://127.0.0.1:3492 --barge-ins 20
```

### 2.1 HTTP Endpoint & Token Minting Checks

| Endpoint | HTTP Status | Latency | Notes |
| --- | :---: | ---: | --- |
| `GET /api/voice/config` | 200 | 52.2 ms | Provider discovery & availability flags |
| `GET /api/voice/health` | 503 | 109.7 ms | Clean unconfigured guard (`GEMINI_API_KEY` unset in sandbox) |
| `POST /api/voice/gemini-token` | 500 | 97.2 ms | Clean JSON error response when key unset |
| `POST /api/voice/gemini-token` (5x concurrent burst) | 500 | 55.6 ms | All 5 concurrent requests handled cleanly |
| `GET /dev/voice/telemetry` | 200 | 669.7 ms | SSR render verified |

> **Note:** In environments where `GEMINI_API_KEY` is configured, `/api/voice/gemini-token` mints single-use `v1alpha` ephemeral tokens (`uses: 1`, `newSessionExpireTime: +2m`) and `scripts/voice-pipeline-stress.ts` exercises the live endpoint contract.

### 2.2 Pipeline Latency Summary (8-Turn Session, 20 Barge-Ins, 2 Reconnects)

| Metric | Count | Min | p50 | p95 | Max | Avg |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Time-to-First-Audio (TTFA) | 8 | 17.34 ms | 29.3 ms | 42.54 ms | 42.54 ms | 28.7 ms |
| End-to-End Turn Latency | 8 | 32.69 ms | 44.68 ms | 58.09 ms | 58.09 ms | 44.1 ms |
| `set_emotion` Tool Latency | 4 | 0.02 ms | 0.02 ms | 0.06 ms | 0.06 ms | 0 ms |
| Barge-In Interruption Response | 20 | 0 ms | 0.01 ms | 0.13 ms | 0.14 ms | 0 ms |
| WebSocket Reconnect Recovery | 2 | 521.47 ms | 521.47 ms | 2041.45 ms | 2041.45 ms | 1281.5 ms |

*(Local adapter/DSP overhead measured with deterministic simulated server transport; add network RTT + Gemini Live inference time in production.)*

### 2.3 Reliability & Stress Scenario Results

| Scenario | Result | Details |
| --- | :---: | --- |
| Multi-turn live session | PASS | 8 turns, 4 `set_emotion` tool calls, 0 dropped turns |
| Rapid barge-in interruptions | PASS | 20 interrupts, max halt 0.14 ms, `activeSources=0` |
| VAD false-triggers & silent-nudge | PASS | 5 noise blips counted, 1 silence nudge emitted without student transcript |
| Disconnect & reconnect recovery | PASS | `goAway` + `onclose(1006)` + expired resumption handle fallback |
| Rapid connect/disconnect race guard | PASS | Overlapping `connect()` survived (`overlapSurvived=true`), final `disconnected` |
| Audio DSP & ring-buffer memory bound | PASS | 600 resample/PCM/b64 cycles; ring buffers capped at `500/500` |

---

## 3. Reliability Findings & Fixes Applied

1. **Stale `connect()` Sequence Teardown Race (`geminiAdapter.ts` — commit `ee85371`)**
   - **Finding:** In `establishSession()`, if a newer `connect()` incremented `this.connectSeq` while an older `connect()` was awaiting `audioPlayer.ensureReady()`, token fetch, or `ai.live.connect()`, the stale sequence called `this.cleanupResources()` and tore down the newer session's `AudioContext` and WebSocket.
   - **Fix:** Guarded `cleanupResources()` in `establishSession()` so only the active `seq === this.connectSeq` can clean up shared adapter resources; stale sequences only close their own local `session` handle.

2. **Barge-In AudioBuffer GC & Async Enqueue Race (`audioIO.ts` — commit `4449144`)**
   - **Finding:** (a) Calling `enqueuePcm16()` before `AudioContext` initialization completed could schedule stale audio *after* `interrupt()` was called; (b) `AudioBufferSourceNode.buffer` references remained attached until GC; (c) `enqueueBase64Pcm16()` decoded base64 into `ArrayBuffer` even when `disposed` was true.
   - **Fix:** Added `interruptEpoch` guard across async `ensureReady().then(...)` scheduling, cleared `source.buffer = null` on `onended` and `interrupt()`, and added an early `if (this.disposed || !base64) return;` guard in `enqueueBase64Pcm16()`.
