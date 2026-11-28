# Merge Audit & Integration Plan (`feat/voice-avatar` + 6 `night/*` + Teammate Branches)

> **Audit Baseline:** `origin/feat/voice-avatar` (`4413c41`) & `origin/main` (`d51fad1`)  
> **Scope:** Read-only architectural audit prior to creating integration branch `feat/voice-avatar-v2`. No existing remote/local feature branches (`main`, `voice`, `feat/voice-avatar`, `night/*`) were modified.

---

## 1. Executive Verdicts: All 6 `origin/night/*` Branches

All 6 `night/*` branches fork cleanly from `origin/feat/voice-avatar` (`4413c41`) and pass strict TypeScript standards (**zero `any`, `@ts-ignore`, `@ts-expect-error`, or `eslint-disable`** across all 6 branches).

| # | Branch | Tip | Diff vs `4413c41` | Verdict | Conflict Risk | Key Notes |
|---|---|---|---|---|---|---|
| 1 | `origin/night/pitch-architecture-pack` | `4c3eec0` | 5 files (+842) | **MERGE (Plug-and-Play)** | None (0 files) | Validated dark/light `1600×900` SVGs + accurate `PITCH_TECH_BRIEF.md`. Zero runtime impact. |
| 2 | `origin/night/avatar-expression-engine` | `d5bc7e7` | 7 files (+1761 / -79) | **MERGE (Plug-and-Play + 2 small fixes)** | Path-disjoint; **semantic collision** on `AvatarStage` name | Major upgrade to `TalkingHeadAvatar.ts` (30fps idle blink/breath/sway/saccades, morph clamping, disposal guards). Follow up with `audioBandsRef` `rAF` pump + `ssr: false`. |
| 3 | `origin/night/clinical-session-adapter` | `c5f3049` | 10 files (+2127) | **MERGE (Plug-and-Play + targeted cleanup)** | Path-disjoint; **semantic collision** on `AvatarStage` name | Matches `origin/patient-engine` contract verbatim. Follow up: rename `session/AvatarStage.tsx` → `ClinicalAvatarStage.tsx`, add `speakerMeta` fallback, add Zod `.max()` bounds on `/api/voice/coach-hint`, fix `difficultyIntensity` round-trip. |
| 4 | `origin/night/realtime-failover-parity` | `12e303f` | 7 files (+1244 / -96) | **MERGE (Merge 1st among voice branches)** | **High** (`useVoiceSession.ts`, `geminiAdapter.ts`, `types.ts`, `index.ts`) | Structural rewrite of `useVoiceSession.ts` (`adapterRef` → `FailoverVoiceController`) + OpenAI adapter parity + self-contained failover test suite. |
| 5 | `origin/night/voice-telemetry-eval` | `c88d414` | 9 files (+2295 / -100) | **MERGE (Merge 2nd among voice branches)** | **High** (`useVoiceSession.ts`, `geminiAdapter.ts`, `types.ts`, `index.ts`); Clean in `audioIO.ts` | Crucial barge-in (`4449144`) & stale `connectSeq` (`ee85371`) bug fixes + telemetry collector + `/dev/voice/telemetry` + stress script. Must wire `onTelemetryEvent` through `FailoverVoiceController`. |
| 6 | `origin/night/hall-noise-echo-guard` | `e072a9d` | 6 files (+2193 / -7) | **MERGE (Merge 3rd among voice branches)** | **Medium-High** (`useVoiceSession.ts`, `index.ts`); Clean in `audioIO.ts` | 3s room calibration, `AcousticEchoGuard`, `AmbientNoiseMonitor`, `/dev/voice/audio-calibrator`. Must target `controllerRef.current` instead of `adapterRef.current`; follow up by threading `echoGuard` into live `MicrophoneCapture`. |

---

## 2. Exact File-Level Overlap & Conflict Matrix

### 2.1 Overlaps Among the 6 `night/*` Branches

All git-level file collisions are strictly confined to **5 files in `src/modules/voice/`** across the 3 voice branches:

| File | `realtime-failover-parity` (F) | `voice-telemetry-eval` (T) | `hall-noise-echo-guard` (N) | Conflict Severity |
|---|---|---|---|---|
| `src/modules/voice/useVoiceSession.ts` | Replaces `adapterRef` with `FailoverVoiceController` (+589/-?) | Adds telemetry state, `onTelemetryEvent` in old `connect()` (+62) | Adds `micMode`, `calibrationProfile`, `AmbientNoiseMonitor`, `adapterRef` calls (+231) | **HIGH (Structural)** |
| `src/modules/voice/geminiAdapter.ts` | `VoiceHistoryTurn`, `lastTurnLatencyMs`, `enrichSystemPromptWithHistory` (+33) | `GeminiLiveAdapterDeps`, telemetry events, stale `connectSeq` guards (+386) | — | **MEDIUM (Hunk overlap in `connect()` / `establishSession()`)** |
| `src/modules/voice/types.ts` | `VoiceProviderPreference`, `VoiceHistoryTurn`, `lastTurnLatencyMs`, `enrichSystemPromptWithHistory` (+36) | `VoiceTelemetryEvent` import, `onTelemetryEvent?` (+8) | — | **LOW (Adjacent lines)** |
| `src/modules/voice/audioIO.ts` | — | `PcmAudioPlayer` (`interruptEpoch`, buffer release, L591–707) (+8) | `MicrophoneCapture` options + `AmbientNoiseMonitor` at EOF (+231) | **NONE (Disjoint hunks)** |
| `src/modules/voice/index.ts` | Exports from `./types` (+3) | Exports from `./telemetry` (+13) | Exports from `./audioIO` & `./noiseCalibration` (+27) | **LOW (Trivial union)** |

### 2.2 Semantic Collision: Duplicate `AvatarStage.tsx`

Git reports **0 file conflicts** between `night/avatar-expression-engine` and `night/clinical-session-adapter`, but both barrel-export identically named `AvatarStage` & `AvatarStageProps`:

| Dimension | `src/modules/avatar/AvatarStage.tsx` (`avatar-expression-engine`) | `src/modules/session/AvatarStage.tsx` (`clinical-session-adapter`) |
|---|---|---|
| Engine & SSR | Direct `useAvatarController` → `TalkingHeadAvatar` (**no `ssr: false`**) | `next/dynamic(() => import("../avatar/AvatarView"), { ssr: false })` |
| Lip-Sync Path | React prop `audioBands` (triggers re-renders; hits 55ms decay if static) | `audioBandsRef` pumped via 60fps `rAF` (**zero React re-renders**) |
| Emotion / Idle | Domain-agnostic `AvatarMood`; calls `setIdleProfile(difficulty, age)` | Domain `VoiceEmotion` → `mapVoiceEmotionToAvatar` + micro-gestures; no `setIdleProfile` |

**Resolution:** Keep `src/modules/avatar/AvatarStage.tsx` as the low-level 3D stage (adding optional `audioBandsRef` `rAF` support + `ssr: false`), and rename `src/modules/session/AvatarStage.tsx` → `ClinicalAvatarStage.tsx` wrapping `@/modules/avatar`'s `AvatarStage` so clinical sessions inherit the new idle engine without symbol collision.

### 2.3 Overnight Teammate Branches Snapshot

| Branch | Author / Tip | Base | Status & Integration Impact |
|---|---|---|---|
| `origin/patient-engine` | randakamal237 (`9a63d16`, 04:43) | `main` | **Exceptionally well-aligned.** `src/modules/patient-agent/session-contract.ts` is an intentional verbatim mirror of `night/clinical-session-adapter`'s `ClinicalPatientPayload`, `VOICE_EMOTIONS`, voice pairs (`Kore↔alloy`, etc.), and `/avatars/brunette.glb`. **Action items:** (1) Add `speakerMeta?.X ?? patientMeta?.X` fallback in `useClinicalSession.ts` for caregiver interviews; (2) Export `GEMINI_VOICE_NAMES`, `OPENAI_VOICE_NAMES`, `GEMINI_TO_OPENAI_VOICE` from `src/modules/voice/types.ts`; (3) Manual union on `.env.example`, `package.json`, `.gitignore`. |
| `origin/frontend` | Jue (`eac3da5`, 01:09) | `main` | Full mobile+desktop Dashboard, `/patient`, `/profile`, `/results`, `theme.css`, `localStorage` session store, and text-based `/api/patient/chat` (`gpt-4o-mini` + Web Speech). **Conflicts:** (1) **Breaking collision** on `src/modules/avatar/types.ts` (frontend extended old `AvatarViewportProps` which moved to `viewport-types.ts` on `feat/voice-avatar`); (2) Overlaps on `AvatarViewport.tsx`, `globals.css`, `layout.tsx`, `page.tsx`; (3) **Strip 4 committed `.idea/*` files** before merging. |
| `origin/feat/avatar` | star7-web (`e6d9251`, 01:10) | `main` | Commit `e6d9251` is 1 commit ahead of our merge-base (`9cc91fc`), modifying `TalkingHeadAvatar.ts` (`AnalyserNode` path) and `avatar-lab/page.tsx` (speed controls). **Do NOT merge `e6d9251`'s `TalkingHeadAvatar.ts`** — `feat/voice-avatar` + `avatar-expression-engine` already superseded it. Cherry-pick only `avatar-lab` playback speed controls if needed. |
| `origin/feat/patient-interview` | star7-web (`02993a9`, 02:33) | `feat/avatar` (`e6d9251`) | Standalone mobile `/session` prototype (`InterviewScreen.tsx` + `SessionAvatar` + Web Speech + hardcoded cough regex). Competes with `origin/frontend`'s `/patient` UI and conflicts on `src/app/page.tsx`. **Defer / align with team** on whether `/patient` (`origin/frontend`) or `/session` (`feat/patient-interview`) is the canonical demo route. |

---

## 3. Code Quality, Subtle Bugs & Doc-to-Code Fidelity Audit

### 3.1 Real Issues Found in `night/*` Branches (Fix Right After Merge)
1. **Unwired Echo Guard in Live Adapters (`hall-noise-echo-guard`, High):** `MicrophoneCapture` supports `noiseProfile`/`echoGuard`/`gateBleedDuringPlayback`, but neither `GeminiLiveAdapter` nor `OpenAIRealtimeAdapter` passes them in. Currently `AcousticEchoGuard` only drives the passive `noiseMeter` UI.
2. **OpenAI Adapter Parity Gaps (`realtime-failover-parity` × `voice-telemetry-eval`, Medium):** `OpenAIRealtimeAdapter` emits **zero** `onTelemetryEvent` metrics and lacks the stale `connectSeq` cleanup guard (`openaiAdapter.ts:360–384` calls `cleanupResources()` unconditionally when `seq !== this.connectSeq`).
3. **`useVoiceSession` `ownedTelemetry!` Hazard (`voice-telemetry-eval`, Medium):** `useVoiceSession.ts:98–101` uses `externalTelemetry ?? ownedTelemetry!`; if a caller ever switches `telemetry` from defined → `undefined`, it throws at runtime. Always instantiate or lazily ref-initialize `ownedTelemetry`.
4. **55ms External-Band Decay vs Static React Prop (`avatar-expression-engine`, Medium):** `TalkingHeadAvatar.ts:337` decays mouth to `ZERO_BANDS` after 55ms without a new `setAudioBands()` call, while `useAvatarController` only accepts `audioBands` as a React prop (causing `avatar-qa/page.tsx` phoneme presets to close early). Adding `audioBandsRef` `rAF` pumping fixes both this and 60fps React re-renders.
5. **Security / Validation Gaps in `/api/voice/coach-hint` (`clinical-session-adapter`, Medium):** `CoachHintRequestSchema` lacks `.max()` bounds on `transcript` array, turn `text`, and `openTopics`; `502` returns raw `err.message` from `@google/genai`.
6. **Difficulty Round-Trip Distortion & Callback Thrashing (`clinical-session-adapter`, Low-Medium):** `session/AvatarStage.tsx:41–44` converts `difficultyIntensity` (`0.35..1.0`) back via `Math.round(1 + intensity * 9)` (turning difficulty `1` into `4`). `useClinicalSession.ts` puts `[voice]` in 5 `useCallback` deps, churning callbacks at ~30fps.
7. **Minor UI/Script Nits (Low):** `audio-calibrator/page.tsx` `micMode` toggle is display-only; `MicrophoneCapture.onMeter` (`audioIO.ts:513`) emits static `profile.spectralFloor` instead of live bands; `scripts/voice-pipeline-stress.ts` exits `1` if no Next.js server is running at `--base-url` (no `--skip-http` flag).

### 3.2 Doc-to-Code Fidelity Check
- **`docs/PITCH_TECH_BRIEF.md` & 4 SVGs:** Verified accurate against `4413c41` (all model IDs, VAD constants, DSP thresholds, arbitration timings, and `VipEventBus` events match). Minor nit: `architecture-overview.svg` cites `SessionView` (actual component is `VoiceSandboxClient`), and predates the 5 new `night/*` modules.
- **`docs/VOICE_BENCHMARK.md`:** Accurate on symbols, ring-buffer caps (`500`), and commit SHAs (`ee85371`, `4449144`). Minor drift: table uses 20 barge-ins, while script defaults to `--barge-ins 12` (run with `--barge-ins 20` to match).
- **`docs/PROVIDER_FAILOVER.md`:** 100% accurate to `realtime-failover-parity`; note that "100% parity" requires wiring `onTelemetryEvent` into `OpenAIRealtimeAdapter` after merging telemetry.
- **`docs/NOISE_TUNING.md`:** Math, storage key (`avelios.voice.noiseCalibration.v1`), and constants match `noiseCalibration.ts`. Drift: overstates live-consultation echo gating (not yet wired into adapters) and Step 6 references `micMode` on `/dev/voice/audio-calibrator` (currently display-only).
- **`docs/AVATAR_INTEGRATION.md`:** Accurate on API/routes; minor nit: L88 lists `mouthSmile` (ARKit uses `mouthSmileLeft`/`mouthSmileRight`) and L14–21 recommends React prop `audioBands` instead of `audioBandsRef`.
- **`docs/INTEGRATION_CONTRACT.md`:** Accurate on payloads, slots, and status codes (`400`/`503`/`502`), modulo the `difficultyIntensity` round-trip bug above.

---

## 4. Exact Safest Merge Order on `feat/voice-avatar-v2`

Start from a clean integration branch:
```bash
git checkout -b feat/voice-avatar-v2 origin/feat/voice-avatar
```

### Phase A — Zero-Conflict Foundation (Plug-and-Play)
1. **Merge `origin/night/pitch-architecture-pack`** (`git merge --no-ff origin/night/pitch-architecture-pack`)
   - 0 conflicts. Adds `docs/PITCH_TECH_BRIEF.md` and 4 SVGs.
2. **Merge `origin/night/avatar-expression-engine`** (`git merge --no-ff origin/night/avatar-expression-engine`)
   - 0 conflicts. Upgrades `TalkingHeadAvatar.ts`, adds `useAvatarController.ts`, `src/modules/avatar/AvatarStage.tsx`, `/dev/avatar-qa`, `docs/AVATAR_INTEGRATION.md`.
3. **Merge `origin/night/clinical-session-adapter`** (`git merge --no-ff origin/night/clinical-session-adapter`)
   - 0 git conflicts. Adds `src/modules/session/*`, `/api/voice/coach-hint`, `/dev/session-harness`, `docs/INTEGRATION_CONTRACT.md`.

### Phase B — Voice Pipeline Integration (Strict Order Required)
4. **Merge `origin/night/realtime-failover-parity` FIRST** (`git merge --no-ff origin/night/realtime-failover-parity`)
   - 0 conflicts (first voice branch onto `feat/voice-avatar`). Lands the structural `FailoverVoiceController` rewrite in `useVoiceSession.ts`, `VoiceHistoryTurn`, `enrichSystemPromptWithHistory`, and `OpenAIRealtimeAdapter` parity.
5. **Merge `origin/night/voice-telemetry-eval` SECOND** (`git merge --no-ff origin/night/voice-telemetry-eval`)
   - **`audioIO.ts`:** Auto-merges cleanly.
   - **`types.ts`:** Keep `VoiceProviderPreference`, `VoiceHistoryTurn`, `lastTurnLatencyMs`, `enrichSystemPromptWithHistory` (from F) + `VoiceTelemetryEvent` import & `onTelemetryEvent?` on `VoiceAdapterCallbacks` (from T).
   - **`index.ts`:** Union `./types` (F) and `./telemetry` (T) exports.
   - **`geminiAdapter.ts`:**
     - Imports: Keep `VoiceHistoryTurn` & `enrichSystemPromptWithHistory` (F); remove local `HistoryTurn`; keep `GeminiLiveAdapterDeps` (T).
     - `connect()`: Keep F's `this.historyTurns = config.historyTurns ? config.historyTurns.slice(-MAX_HISTORY_TURNS) : []` and `this._lastTurnLatencyMs = null` alongside T's telemetry timer resets and `session_connect_start` (do **not** clobber `historyTurns` with `[]`).
     - `establishSession()`: Keep F's `enrichSystemPromptWithHistory` + T's `this.deps.connectLive`, telemetry emissions, and `if (seq === this.connectSeq)` cleanup guards.
   - **`useVoiceSession.ts`:**
     - Union imports, `UseVoiceSessionOptions`, `UseVoiceSessionReturn`, and `callbacksRef`.
     - **Do NOT re-introduce `adapterRef` or direct `createVoiceAdapter()` in `connect()`.** Instead, forward `onTelemetryEvent` inside `FailoverVoiceController.connectWithProvider()` (guarded by `seq === this.connectSeq && adapterToken === this.adapterSeq`) and bind it in `getOrCreateController()` to `telemetryCollector.record(evt)` + `callbacksRef.current.onTelemetryEvent?.(recorded)`.
6. **Merge `origin/night/hall-noise-echo-guard` THIRD** (`git merge --no-ff origin/night/hall-noise-echo-guard`)
   - **`audioIO.ts`:** Auto-merges cleanly (disjoint hunks from T's `PcmAudioPlayer` edits).
   - **`index.ts`:** Union `./audioIO`, `./noiseCalibration`, `./types`, and `./telemetry` exports.
   - **`useVoiceSession.ts`:**
     - Union imports, options (`initialMicMode`, `enableNoiseMeter`, `noiseProfile`, `onNoiseMeter`), return fields, and `callbacksRef.onNoiseMeter`.
     - **Replace every `adapterRef.current` call from N** (`setMuted`, `setMicMode`, `toggleMuted`, `teardownOnUnmount`) **with `controllerRef.current`**.
     - In `teardownOnUnmount`, keep both `calibrationAbortRef.current?.abort()`, `noiseMonitorRef.current?.stop()`, and `controllerRef.current.disconnect()`.
     - Keep N's Spacebar PTT guard (`enableSpacebarPtt || micMode === "push_to_talk"`).

### Phase C — Post-Merge Hardening Commit (on `feat/voice-avatar-v2`)
Before merging teammates' `patient-engine` / `frontend`:
1. Rename `src/modules/session/AvatarStage.tsx` → `ClinicalAvatarStage.tsx` wrapping `@/modules/avatar/AvatarStage.tsx`; add `audioBandsRef` `rAF` pump + `ssr: false` to `avatar/AvatarStage.tsx`; fix `difficultyIntensity` round-trip.
2. Add `speakerMeta?.X ?? patientMeta?.X` fallback in `useClinicalSession.ts` and export `GEMINI_VOICE_NAMES`, `OPENAI_VOICE_NAMES`, `GEMINI_TO_OPENAI_VOICE` in `src/modules/voice/types.ts` (unblocks `origin/patient-engine` integration).
3. Add `onTelemetryEvent` + stale `connectSeq` cleanup guard to `openaiAdapter.ts`; fix `ownedTelemetry!` in `useVoiceSession.ts`.
4. Thread `noiseProfile`/`echoGuard`/`gateBleedDuringPlayback` through `VoiceConnectConfig` into `GeminiLiveAdapter`'s `MicrophoneCapture`.
5. Add Zod `.max()` bounds and generic `502` error body to `src/app/api/voice/coach-hint/route.ts`.

### Phase D — Verification Gate
```bash
npx tsc --noEmit && npm run lint
npx tsx scripts/test-provider-failover.ts
npx tsx scripts/voice-pipeline-stress.ts --base-url http://127.0.0.1:3000 --barge-ins 20  # with dev server running
```
Smoke-check routes: `/dev/voice`, `/dev/voice/telemetry`, `/dev/voice/audio-calibrator`, `/dev/avatar-qa`, `/dev/session-harness`.

---

## 5. Proposed `docs/README.md` Documentation Index

Once `feat/voice-avatar-v2` (and `patient-engine`) land, create `docs/README.md` with this 10-second lookup structure:

```markdown
# Avelios Virtual Patient — Documentation Index

## Pitch & Architecture (Start Here)
- [PITCH_TECH_BRIEF.md](./PITCH_TECH_BRIEF.md) — 1-page architecture summary, latency budget (<700ms target), & live demo checklist
- [Architecture Overview (Dark)](./assets/architecture-overview.svg) · [(Light)](./assets/architecture-overview-light.svg)
- [Realtime Audio Pipeline (Dark)](./assets/realtime-audio-pipeline.svg) · [(Light)](./assets/realtime-audio-pipeline-light.svg)

## Integration Contracts (For Frontend & Patient Engine Teams)
- [INTEGRATION_CONTRACT.md](./INTEGRATION_CONTRACT.md) — `ClinicalPatientPayload`, `useClinicalSession`, `ClinicalSessionShell`, & `/api/voice/coach-hint`
- [AVATAR_INTEGRATION.md](./AVATAR_INTEGRATION.md) — `AvatarStage`, `useAvatarController`, idle profiles, & `/dev/avatar-qa`

## Voice Pipeline Operations & Reliability
- [PROVIDER_FAILOVER.md](./PROVIDER_FAILOVER.md) — Gemini Live ↔ OpenAI Realtime parity & automatic failover verification
- [NOISE_TUNING.md](./NOISE_TUNING.md) — 3s venue noise calibration, `AcousticEchoGuard`, & `/dev/voice/audio-calibrator`
- [VOICE_BENCHMARK.md](./VOICE_BENCHMARK.md) — Telemetry schema, stress runner (`scripts/voice-pipeline-stress.ts`), & `/dev/voice/telemetry`

## Patient Engine (from `origin/patient-engine`)
- [session-payload.md](./session-payload.md) — `toSessionPayload()`, emotion mapping, & `speakerMeta` caregiver contract
- [voice-avatar.md](./voice-avatar.md) — Voice catalog pairing & avatar asset matrix
- [patient-case-schema.md](./patient-case-schema.md) — `PatientCaseV1` JSON schema & validation rules
- [patient-generation.md](./patient-generation.md) — Dynamic case generation pipeline & CLI
- [llm-architecture.md](./llm-architecture.md) — DeepSeek / Gemini text LLM provider layer

## Audit & Merge History
- [MERGE_AUDIT_AND_PLAN.md](./MERGE_AUDIT_AND_PLAN.md) — Pre-merge branch audit, conflict matrix, and integration plan
```
