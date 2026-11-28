# Voice Provider Parity & Automatic Failover

## Overview

The voice pipeline supports two real-time speech-to-speech providers behind the unified `VoiceAdapter` interface (`src/modules/voice/types.ts`):

- **`GeminiLiveAdapter`** (`src/modules/voice/geminiAdapter.ts`) — Google Gemini Live API over WebSocket (`@google/genai`).
- **`OpenAIRealtimeAdapter`** (`src/modules/voice/openaiAdapter.ts`) — OpenAI Realtime API over WebRTC (`@openai/agents/realtime`).

Both adapters implement **100% feature parity** and are orchestrated by `FailoverVoiceController` inside `useVoiceSession` (`src/modules/voice/useVoiceSession.ts`), enabling seamless automatic failover from Gemini Live to OpenAI Realtime during network hiccups or quota spikes without losing avatar lip-sync, facial expressions, or conversation context.

---

## Feature Parity Matrix

| Capability | `GeminiLiveAdapter` | `OpenAIRealtimeAdapter` |
| --- | --- | --- |
| `set_emotion` tool declaration | `SET_EMOTION_TOOL_NAME`, `VOICE_EMOTIONS` | `SET_EMOTION_TOOL_NAME`, `VOICE_EMOTIONS` |
| `set_emotion` per-turn deduplication | Yes (`emotionEmittedThisTurn`) | Yes (`emotionEmittedThisTurn`) |
| 3-band avatar lip-sync (`onAudioBands`) | `PcmAudioPlayer` -> `AudioVisemeBands` | `MediaStreamAmplitudeMonitor` -> `AudioVisemeBands` |
| RMS amplitude (`onAudioAmplitude`) | Yes (reset to `0` on cleanup) | Yes (reset to `0` on cleanup) |
| Latency telemetry (`onLatency` & `lastTurnLatencyMs`) | User turn end -> first audio/text output | `speech_stopped` / `sendText` / PTT -> first output |
| Silence nudge (`sendSystemNudge`) | Silent `sendClientContent` (no student transcript) | `sendMessage` with `pendingSystemNudges` suppression |
| Voice name mapping | `resolveGeminiVoiceName` | `resolveOpenAIVoiceName` |
| Context-preserving reconnect | `RECONNECT_DELAYS_MS = [500, 1500, 3000]` + `enrichSystemPromptWithHistory` | `RECONNECT_DELAYS_MS = [500, 1500, 3000]` + `enrichSystemPromptWithHistory` |

---

## Automatic Failover (`provider: "auto"`)

`useVoiceSession` defaults to `preference = "auto"` when no explicit `provider` or `providerOverride` (`"gemini"` | `"openai"`) is pinned.

### Failover Triggers

1. **Initial Connection Failure**: If `primary.connect()` rejects (e.g., HTTP 429 quota spike, token error, or WebSocket handshake failure), `FailoverVoiceController` immediately falls back to the secondary provider (`openai` when primary is `gemini`).
2. **Repeated Mid-Session Drops**: If the primary adapter enters `"reconnecting"` `>= 2` times in the same session, or transitions to `"error"` / unexpected `"disconnected"`, `FailoverVoiceController` tears down the primary adapter and connects the fallback provider.
3. **Single-Transient Guard**: A single `"reconnecting"` event that recovers to `"connected"` stays on the primary provider without switching.
4. **Loop Prevention & Manual Disconnect**: Failover executes at most once per `connect()` call (`hasFailedOver`), and manual `disconnect()` cancels any pending or active failover.
5. **Availability Guard**: When `/api/voice/config` has been loaded and reports the fallback provider as unconfigured (`availableProviders[fallback] === false`), failover is skipped.

### Context & State Preservation Across Failover

When failing over, `FailoverVoiceController` snapshots:
- **Prior transcript turns** (up to the last 20 turns, deduplicated by transcript `id`), passed via `VoiceConnectConfig.historyTurns` and formatted into the system prompt by `enrichSystemPromptWithHistory()`.
- **Mute / PTT state** (`initialMuted`).
- **Voice persona** (automatically mapped between Gemini and OpenAI voice names via `resolveGeminiVoiceName` / `resolveOpenAIVoiceName`).
- **All UI/avatar callbacks** (`onEmotion`, `onAudioBands`, `onAudioAmplitude`, `onLatency`, `onTranscript`).

`useVoiceSession` exposes `failoverCount` and `lastFailoverReason` for UI indicators and telemetry.

---

## Verification

Run typecheck, lint, and the automated parity & failover test suite:

```bash
npx tsc --noEmit && npm run lint
npx tsx scripts/test-provider-failover.ts
```
