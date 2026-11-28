# VIP-Sim · Pitch Technical Brief (Voice & 3D Avatar Runtime)

> **Scope:** Person A — Real-Time Voice Pipeline, 3D Avatar Runtime, and System Architecture  
> **Visual Assets:**
> - Dark Navy (`#03152E`) slides: [architecture-overview.svg](./assets/architecture-overview.svg) · [realtime-audio-pipeline.svg](./assets/realtime-audio-pipeline.svg)
> - Light (`#F8FAFC`) slides: [architecture-overview-light.svg](./assets/architecture-overview-light.svg) · [realtime-audio-pipeline-light.svg](./assets/realtime-audio-pipeline-light.svg)

---

## 1. Slide-Ready Bullet Points

### Slide A · System Architecture ("How It Works")
- **Dual-Provider Live Voice Core (`VoiceAdapter`):** Hot-swappable factory (`createVoiceAdapter`) supporting **Gemini 3.8 Live** (`@google/genai` WebSocket) as primary and **OpenAI Realtime** (`gpt-realtime-2.1` WebRTC P2P) as fallback—with zero API keys exposed to the browser (ephemeral single-use tokens via `/api/voice/gemini-token` and `/api/voice/openai-token`).
- **Zero-TTS-Overhead 3D Avatar (`TalkingHeadAvatar`):** Uses Three.js (`@met4citizen/talkinghead`) with `ttsEndpoint: null`, driving **9 ARKit/Oculus viseme blendshapes** directly from local Web Audio FFT analysis at **60fps** (`< 16.7 ms` frame budget).
- **Non-Blocking Clinical Emotion Engine (`set_emotion`):** Patient mood shifts (`calm`, `anxious`, `defensive`, `in_pain`, `relieved`) execute via `Behavior.NON_BLOCKING` + `FunctionResponseScheduling.SILENT` so facial expressions and gestures update in parallel without pausing speech.
- **Event-Driven Pluggability (`VipEventBus`):** Decoupled typed bus (`TRANSCRIPT_UPDATE`, `EMOTION_CHANGE`, `FACT_REVEALED`, `HINT_TRIGGERED`, `SESSION_END`) lets the Patient Engine and UI swap cases or difficulty prompts without touching voice or avatar code.

### Slide B · Latency & Real-Time Signal Pipeline ("Why It Feels Instant")
- **Direct Speech-to-Speech:** Eliminates the classic STT → LLM → TTS cascade; audio enters at `16 kHz` Int16 PCM and streams out at `24 kHz` PCM (or WebRTC `MediaStream`).
- **Sub-20 ms Barge-In Halt:** On `serverContent.interrupted` (Gemini) or `server_vad` `interruptResponse` (OpenAI), `PcmAudioPlayer.interrupt()` immediately stops all active `AudioBufferSourceNode`s, flushes the schedule queue, and zeroes the viseme smoother.
- **3-Band Spectral Co-Articulation:** `AnalyserNode` (`fftSize = 1024`) splits speech into Low (`100–600 Hz` vowels), Mid (`600–2500 Hz` formants), and High (`3000–8000 Hz` sibilants) with a `0.04` noise-gate deadzone and asymmetric smoothing (`0.52` attack / `0.36–0.38` release).
- **Zero React Re-Render Bottleneck:** `useVoiceSession` streams `audioBandsRef` and `audioAmplitudeRef` at **60fps** straight to the 3D avatar while throttling React UI state updates to **~30fps** (`33 ms` interval, `0.015` delta threshold).

### Slide C · Clinical-Hall Resilience & Verification ("Built for Demo Day")
- **Noisy-Hall Adaptive VAD:** Tuned for live demo rooms—Gemini uses `START_SENSITIVITY_LOW`, `END_SENSITIVITY_LOW`, and a `950 ms` silence window (`NOISY_HALL_SILENCE_MS`); OpenAI uses `server_vad` (`threshold: 0.75`, `silenceDurationMs: 1000`), plus **Spacebar Push-to-Talk** gating.
- **Bluetooth A2DP Audio Guard:** `selectPreferredMicDeviceId()` deprioritizes Bluetooth HFP/HSP headset microphones so wireless headphones stay in high-fidelity A2DP stereo output without echo-profile degradation.
- **Automatic Session Resumption:** `GeminiLiveAdapter` tracks `sessionResumption` handles, handles `goAway` signals, and retries with `[500, 1500, 3000] ms` backoff—falling back to a `20`-turn conversation recap (`MAX_HISTORY_TURNS`) if a handle expires.
- **Speech-Safe Gesture Arbitration:** Mouth-blocking gestures (`grimace`, `wince`, `cough`, `sigh`) queue during active speech (up to `3000 ms`) and smoothly fade out (`100 ms`) if the patient resumes speaking mid-gesture.

---

## 2. End-to-End Latency Budget (Grounded in Code)

Turn-to-first-output latency is measured client-side in both adapters (`recordFirstOutputLatency()`) from `speech_stopped` / `audioStreamEnd` / `sendText()` to the first received audio chunk or transcript delta, and surfaced in the UI via `useVoiceSession.latencyMs`.

| Pipeline Stage | Implementation & Key Parameters | Typical Latency / Budget |
| :--- | :--- | :--- |
| **1. Mic Capture & Resampling** | `MicrophoneCapture` (`audioIO.ts`): `AudioWorkletNode` (`1024` samples) → linear resample to `16,000 Hz` Int16 PCM (`ScriptProcessorNode` `2048` fallback) | **~15–25 ms** (local frame + resample) |
| **2. Adaptive VAD Endpointing** | Gemini: `NOISY_HALL_SILENCE_MS = 950 ms` (`LOW` sensitivity)<br>OpenAI: `server_vad` (`threshold: 0.75`, `prefixPaddingMs: 300`, `silenceDurationMs: 1000`) | **950–1000 ms** silence window (or **0 ms** on Spacebar PTT release via `audioStreamEnd`) |
| **3. Network + Live Model TTFB** | `gemini-3.8-live` WebSocket (`v1alpha`) or `gpt-realtime-2.1` WebRTC P2P | **~300–600 ms** (network + model first-audio byte) |
| **4. Gapless Audio Queue Lead** | `PcmAudioPlayer.schedulePcm16()`: `24,000 Hz` PCM16, `0.02 s` initial lead, `0.005 s` gapless lookahead | **20 ms** initial buffer lead |
| **5. Spectral FFT & 60fps Visemes** | `AnalyserNode` (`fftSize: 1024`, `smoothingTimeConstant: 0.35`) → `AudioBandSmoother` → `TalkingHeadAvatar.applyVisemeBands()` (`9` blendshapes + `320 ms` cue bias) | **< 16.7 ms** (single `requestAnimationFrame` tick, `0 ms` TTS overhead) |
| **6. Barge-In Audio Halt** | `PcmAudioPlayer.interrupt()` stops all `AudioBufferSourceNode`s & resets `AudioBandSmoother` | **< 20 ms** local audio stop |

---

## 3. Barge-In & Emotion Architecture Highlights

### Instant Barge-In & Echo Isolation
1. **Hardware + OS Guard:** `acquirePreferredMicrophoneStream()` enforces `channelCount: 1`, `echoCancellation: true`, `noiseSuppression: true`, and `autoGainControl: true`, while avoiding Bluetooth HFP/HSP mic profiles.
2. **Server-Side Interruption Detection:** When the clinician speaks over the patient, Gemini emits `serverContent.interrupted` (and OpenAI's `server_vad` triggers `interruptResponse: true`).
3. **Client-Side Instant Cut:** `GeminiLiveAdapter` immediately calls `audioPlayer.interrupt()`, flushes pending assistant transcripts, and resets per-turn emotion deduplication—preventing stale audio from bleeding over the clinician's question.

### Non-Blocking Emotion & Gesture Synchronization
1. **Prompt Enrichment:** `enrichSystemPromptWithEmotionTool()` appends the `set_emotion` contract to any case `systemPrompt`.
2. **Zero-Stall Execution:** Gemini declares `set_emotion` with `Behavior.NON_BLOCKING` and responds with `FunctionResponseScheduling.SILENT` (deduplicated per turn via `emotionEmittedThisTurn`).
3. **Avatar Mapping (`SessionAvatar.tsx`):** `useVoiceSession` emits `EMOTION_CHANGE` on `VipEventBus`. `SessionAvatar` maps `EmotionState` to `AvatarMood` and triggers contextual gestures (`in_pain → wince`, `anxious → look_away`, `relieved → sigh`, `defensive → shake_head`).
4. **Gesture <-> Speech Arbitrator (`TalkingHeadAvatar.ts`):**
   - **Body/head gestures** (`nod`, `shake_head`, `shrug`, `look_away`, `wave`) play concurrently with speech.
   - **Mouth-blocking gestures** (`grimace`, `wince`, `cough`, `sigh`) are deferred into `pendingFacialGesture` if `isSpeaking` is true and triggered after `SILENT_RELEASE_FRAMES = 6` silent frames (within `3000 ms` max age).
   - If speech starts while a facial gesture is active, `cancelActiveFacialGesture()` fades non-mouth blendshapes over `100 ms` and hands mouth targets immediately to lip-sync.

---

## 4. Integration Readiness Checklist (Person B & Person D)

### For Person B (Patient Engine & Case Schemas)
- [x] **Single Integration Hook:** Pass compiled `systemPrompt` and `voiceName` into `useVoiceSession.connect({ systemPrompt, voiceName, caseId })`.
- [x] **Automatic Emotion Tool Injection:** `enrichSystemPromptWithEmotionTool()` automatically appends `set_emotion` instructions if not already present—no manual tool boilerplate needed in case prompts.
- [x] **Typed Event Bus Ready:** Subscribe to `TRANSCRIPT_UPDATE` (`isFinal: true`) on `VipEventBus` (`src/types/events.ts`) to drive real-time medical fact extraction (`FACT_REVEALED`) and hints (`HINT_TRIGGERED`).
- [x] **Voice Mapping:** `resolveGeminiVoiceName()` and `resolveOpenAIVoiceName()` automatically map between Gemini (`Kore`, `Fenrir`, `Orus`, `Zephyr`, `Charon`, `Leda`, `Aoede`, `Puck`) and OpenAI (`alloy`, `ash`, `ballad`, `coral`, `echo`, `sage`, `shimmer`, `verse`) voices.

### For Person D (Pitch Deck & Clinical UI)
- [x] **Dark & Light Slide SVGs:** Drop `docs/assets/architecture-overview*.svg` and `docs/assets/realtime-audio-pipeline*.svg` (`1600×900` `viewBox`) directly into Figma, Keynote, or Google Slides.
- [x] **Live Telemetry Props:** `useVoiceSession()` exposes `status`, `provider`, `isSpeaking`, `isMuted`, `isPttActive`, `emotion`, `avatarEmotion`, `latencyMs`, and `audioAmplitude` for UI badges and meters.
- [x] **60fps Avatar Refs:** Pass `audioBandsRef` / `audioAmplitudeRef` directly to `TalkingHeadAvatar.setAudioBands()` or `remoteStream` to `SessionAvatar` without triggering React re-renders.
- [x] **Demo Sandbox Available:** `/dev/voice` (`src/app/dev/voice/VoiceSandboxClient.tsx`) provides a working live testbench with provider switching, Push-to-Talk, latency readout, and manual emotion/gesture triggers.
