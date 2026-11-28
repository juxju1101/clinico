# Patient engine → live clinical session (B4.2)

Written for: the patient-engine and voice/avatar/session teammates.

Branch `integration/patient-voice-session` = `patient-engine` + `origin/feat/voice-avatar-v2` (merge 68959c1). v2 already contains `voice`, `feat/voice-avatar` and all six `night/*` branches. The frontend family (`feat/clinico-integration` and the branches it contains) is not merged; it belongs to the B11 frontend step and carries legacy hardcoded presets.

## Flow

| Step | Code | Where it runs |
| --- | --- | --- |
| 1. Generate a case (the only LLM call) | `generatePatientCase` via `POST /api/dev/patient-session/generate`, or a saved case via `POST /api/dev/patient-session/load` | server |
| 2. Validate `PatientCaseV1` | `loadPatientCase` (also on every load from disk) | server |
| 3. Compile the conversation prompt | `buildConversationPrompt(case, { voiceSession: true })` | server |
| 4. Map speaker presentation | `selectVoice`, `selectAvatar`, `EMOTION_TO_VOICE` in `toSessionPayload` | server |
| 5. Start the session | `useClinicalSession().swapPatient(payload)` / `startSession(payload)` | browser |
| 6. Realtime voice + avatar | `useVoiceSession` (Gemini Live, OpenAI Realtime failover); `ClinicalAvatarStage` from `resolveSpeakerPresentation` | browser |
| 7. Final transcript | `session.transcript` (entries with `isFinal`); "Export final" in the harness downloads them as JSON | browser |

Steps 2–4 make no LLM call. Server code: `src/modules/patient-agent/case-library.ts` (not exported from the module index; it uses `node:fs` and the LLM keys).

## Voice

- `voiceName` comes from `speakerMeta` and is the same for Gemini Live and the OpenAI failover; each adapter resolves its pair (`resolveGeminiVoiceName` / `resolveOpenAIVoiceName`). Failover reconnects with the same config, so the paired voice and the same prompt are kept.
- The engine's prompt never names `set_emotion`; each adapter appends the tool instruction once (`enrichSystemPromptWithEmotionTool`, idempotent), also after a failover resume with history.

## Avatar

- Body, age and asset come from `speakerMeta` (the caregiver in a caregiver interview). With `speakerMeta`, nothing is filled in from `patientMeta`.
- No fitting asset → `avatarMode: "audio_only"` → placeholder, no GLB is loaded. Only an adult woman exists today, so men, children, older adults and intersex speakers run audio-only.
- Payloads without `speakerMeta` (the harness mock presets) keep the previous `brunette.glb` default.

## Reset and patient swapping

`swapPatient` and `resetSession` (unchanged teammate code) bump a session generation, disconnect the voice session, and clear the transcript, emotion history, timer, last patient text and errors; stale connects are ignored by generation. B4.2 adds: switching to audio-only drops the avatar controller, so no mood or mouth call reaches an unmounted rig; the harness panel ignores the result of any load or generate request that a newer one replaced.

## Security and hidden information

- `GEMINI_API_KEY`, `OPENAI_API_KEY`, `DEEPSEEK_API_KEY` stay on the server (token routes and the generate route); no `NEXT_PUBLIC_` key exists.
- The harness routes return the payload, the presentation summary and compatibility notes, never the case file. Case labels show name, age, sex, interviewee, department and difficulty only.
- **Client-side prompt exposure (by design of the realtime voice stack):** the browser opens the Gemini Live / OpenAI Realtime connection, so `payload.systemPrompt`, which contains all medical facts and disclosure rules, is in the browser and visible in dev tools and network traffic. `caseId` (`metadata.id`) can also describe the case. A student-facing build needs a server-side relay or provider-side prompt storage to hide them.
- The dev routes are disabled when `NODE_ENV=production` unless `VIP_ENABLE_DEV_ROUTES=1`.

## Build fix

`/dev/voice` and `/dev/voice/telemetry` (teammate pages) read `Date.now()` while rendering, which Cache Components rejects in a prerendered shell; `npm run build` failed on `feat/voice-avatar-v2` itself. `src/app/dev/layout.tsx` renders all `/dev` pages at request time (`<Suspense>` + `connection()`), as the Next 16 migration guide recommends.

## Manual verification

```bash
npm install
npm test && npx tsc --noEmit -p . && npx eslint && npm run build

# dev server; fixtures are listed next to cases saved by the generator (.vip-debug/cases)
VIP_CASE_DIRS=tests/fixtures/patient-case/valid npm run dev
```

Open http://localhost:3000/dev/session-harness (needs `GEMINI_API_KEY` and/or `OPENAI_API_KEY` for voice, `DEEPSEEK_API_KEY` or `LLM_PROVIDER=gemini` for generation, all in `.env`).

1. **Female adult, avatar:** select "Lena Hoffmann, 27 female", Load case, Start Session. Expect Zephyr/coral, the brunette avatar, emotion badge `calm`.
2. **Male adult, audio-only:** load "Frank Miller, 58 male". Expect Charon/echo, the "Audio-only session" placeholder, never the woman's avatar.
3. **Caregiver:** load "Oskar Lind, 1 male, via parent". Header shows Oskar Lind; the voice is the mother's (Aoede); the avatar is the adult woman; the prompt speaks as the parent.
4. **Child:** load "Tomas Berg, 9 male": Puck/verse (approximate), audio-only.
5. **Swap and reset:** during a session load another case (with "Auto-connect swap" on or off) and press Reset. The transcript, emotion badge and timer start fresh; no old patient turns appear.
6. **Failover:** start with `VOICE_PROVIDER=gemini` and only `OPENAI_API_KEY` valid (or cut the Gemini connection). After failover, the voice is the OpenAI pair of the selected voice.
7. **Transcript:** after a few turns, "Export final" downloads `transcript-<caseId>-<n>.json` with the final turns.
8. **Generate:** choose a department/difficulty and "Generate new case"; the new case is saved to `.vip-debug/cases` and loaded.

Offline payload check: `npm run payload:case -- tests/fixtures/patient-case/valid/infant-caregiver-interview.json`.
