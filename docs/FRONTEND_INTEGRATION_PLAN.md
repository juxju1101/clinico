# Frontend Integration Plan (`origin/frontend` → `feat/full-integration`)

**Current Baseline:** `integration/patient-voice-session` (merges `origin/feat/voice-avatar-v2` + `origin/patient-engine` at `9a63d16`, which is already up to date with `origin/patient-engine`).  
**Target:** Merge `origin/frontend` (`eac3da5`) onto a new `feat/full-integration` branch with minimal, decoupled adapters so the frontend UI shell consumes our canonical `session`, `avatar`, `voice`, and `patient-agent` modules cleanly.

---

## 1. Boundary & Adapter Architecture

`origin/frontend` is a pure Next.js App Router UI shell (`/`, `/patient`, `/profile`, `/results`) backed by `localStorage` (`src/lib/chat-sessions.ts`), static role presets (`src/lib/clinical-presets.ts`), a placeholder `AvatarViewport` (`src/modules/avatar/AvatarViewport.tsx`), and a mock/stateless `usePatientConsultation` hook (`src/hooks/usePatientConsultation.ts`) calling `/api/patient/chat` + browser `SpeechRecognition`/`speechSynthesis`.

We will **not** rewrite `origin/frontend`'s visual components (`MobileFrame`, `DesktopFrame`, `InteractionDock`, `ChatTranscript`, `PatientChartModal`, `DashboardWindow`, `DesktopDashboard`, `MobileResultsView`, `DesktopResultsView`, `MobileProfileView`, `DesktopProfileView`). Instead, we connect them through three narrow adapter boundaries:

### A. Session & Voice Boundary (`usePatientConsultation` → `useClinicalSession` + `useCoachHint`)
- `useClinicalSession` (`src/modules/session/useClinicalSession.ts`) remains the **single owner** of WebRTC/WebSocket voice (`useVoiceSession`), emotion state (`VoiceEmotion`), audio amplitude/bands (`audioBandsRef`), transcript normalization, patient swapping, and session lifecycle (`startSession`, `endSession`, `resetSession`, `swapPatient`, `sendMessage`, `toggleMuted`, `setCameraView`).
- `useCoachHint` (`src/modules/session/useCoachHint.ts`) remains the **single owner** of on-demand clinical hints (`/api/voice/coach-hint`).
- `usePatientConsultation` (`src/hooks/usePatientConsultation.ts`) becomes a **thin UI adapter** that:
  1. Resolves the active `ClinicalPatientPayload` (from `sessionId` / `role` / `difficulty` / `caseKey` query params via the Patient Engine API, falling back to `ROLE_PATIENTS` if offline).
  2. Instantiates `useClinicalSession({ enableSpacebarPtt: true, initialCameraView: "upper" })` and `useCoachHint(...)`.
  3. Maps `session.transcript` → `ChatBubbleItem[]`, `session.emotion` → `EmotionState`, `session.isSpeaking` / `session.isConnecting` / `session.isMuted` → `InteractionDock` & `AvatarViewport` props, and persists completed/in-progress snapshots to `src/lib/chat-sessions.ts` for `/profile` and `/results`.
  4. Bridges `InteractionDock`:
     - **Talk mode:** `session.startSession(payload)` / `session.toggleMuted()` / PTT.
     - **Write mode:** `session.sendMessage(text)` when connected (or `/api/patient/chat` fallback when disconnected/text-only).

### B. 3D Avatar Boundary (`AvatarViewport` → `ClinicalAvatarStage`)
- `src/modules/avatar/` keeps our canonical `TalkingHeadAvatar`, `useAvatarController`, `AvatarStage`, and `types.ts`.
- `AvatarViewport` (`src/modules/avatar/AvatarViewport.tsx`) is updated to wrap `ClinicalAvatarStage` (`src/modules/session/ClinicalAvatarStage.tsx`) inside `origin/frontend`'s rounded stage container and HUD overlays (patient name/meta badge, speaking/listening pill, audio toggle button, optional camera preset switcher).
- When `avatarMode === "audio_only"` (e.g., infant/caregiver or unmapped speaker), `ClinicalAvatarStage` automatically renders the audio-only indicator without breaking the layout.

### C. Patient Engine & Evaluation Boundary (`case-library` + `fact-tracker` + `feedback/grader`)
- Promote non-dev API routes (or thin wrappers around `src/modules/patient-agent/case-library.ts`, which currently gates `/api/dev/patient-session/*` behind `devRoutesEnabled()`):
  - `GET /api/cases` (already exists on `origin/frontend`—update to serve `listSessionCases()` from `case-library.ts` alongside presets).
  - `POST /api/patient/generate` (calls `generateSessionCase()` without `devRoutesEnabled()` gate, returning `SessionCase` with `ClinicalPatientPayload` + `chart` metadata).
  - `POST /api/patient/load` (calls `loadSessionCase(key)`).
- Wire `PatientChartModal` to display the loaded `PatientCaseV1` demographics, vitals, chief complaint, and triage note when a real engine case is active.
- Wire `/results` (`useResultSession` + `MobileResultsView` / `DesktopResultsView`) to evaluate real `session.transcript` via `/api/sessions/evaluate` (`src/modules/feedback/grader.ts`) + `fact-tracker.ts`, persisting `SessionPerformanceMetrics` into `StoredChatSession`.

---

## 2. Exact Conflict-Resolution Map

When merging `origin/frontend` (`eac3da5`) into `feat/full-integration` (branched from `integration/patient-voice-session`):

| Path / Pattern | Resolution | Rationale |
| :--- | :--- | :--- |
| `.idea/*` (`.gitignore`, `*.iml`, `modules.xml`, `vcs.xml`) | **Delete (`git rm -rf .idea`)** & add `.idea/` to `.gitignore` | IDE metadata accidentally committed on `origin/frontend`. |
| `package.json`, `package-lock.json` | **Keep HEAD** | HEAD already includes every `origin/frontend` dependency (`lucide-react`, `clsx`, `tailwind-merge`, `zod`, `next` 16.4.6, `react` 19.3.0) plus `@met4citizen/talkinghead`, `three`, `@google/genai`, `vitest`. |
| `.gitignore` | **Keep HEAD** + append `.idea/` | Preserves `/.vip-debug/` and `/public/avatars/*.glb` ignores. |
| `src/app/globals.css` | **Merge both** | Import `../styles/theme.css` (for `origin/frontend`) **and** retain `.avelios-theme[data-theme="dark"\|"light"]` + `@theme` tokens so `/dev/session-harness` stays styled. |
| `src/app/layout.tsx` | **Merge both** | Keep `origin/frontend`'s `avelios-theme` dark-mode inline script + `bg-background text-foreground`, and include `Inter`, `Plus_Jakarta_Sans`, `Geist`, `Geist_Mono` font variables. |
| `src/app/page.tsx` | **Take `origin/frontend`** | Replaces placeholder landing page with `DashboardWindow` / `DesktopDashboard`. (`/dev/*` routes remain accessible directly.) |
| `src/app/patient/page.tsx`, `profile/page.tsx`, `results/page.tsx` | **Take `origin/frontend`** | New production App Router pages. |
| `src/styles/theme.css`, `src/components/dashboard/*`, `desktop/*`, `layout/*`, `patient/*`, `profile/*`, `results/*`, `theme/*`, `src/hooks/*`, `src/lib/*` | **Take `origin/frontend`** | New UI shell, responsive frames, and client session/profile stores. |
| `src/components/ui/*` (`DepartmentCard.tsx`, `DifficultySlider.tsx`, `FactSheetPanel.tsx`, `StatCard.tsx`, `TimerBadge.tsx`, `index.ts`, plus new UI primitives) | **Take `origin/frontend`** | Verify `/dev/*` routes do not break (note: `/dev/session-harness` imports `@/components/avelios/*`, not `@/components/ui/*`). |
| `src/modules/avatar/index.ts`, `types.ts`, `TalkingHeadAvatar.ts`, `useAvatarController.ts`, `AvatarStage*.tsx`, `AvatarView.tsx`, `SessionAvatar.tsx` | **Keep HEAD** | Canonical 3D `TalkingHead` engine and controller. |
| `src/modules/avatar/AvatarViewport.tsx` | **Merge (Adapter)** | Keep `origin/frontend`'s `AvatarViewportProps` contract (or re-export from `viewport-types.ts`) and render `ClinicalAvatarStage` inside the styled viewport frame. |
| `src/modules/voice/*`, `src/modules/session/*`, `src/modules/patient-*/*`, `src/modules/llm/*` | **Keep HEAD** | Canonical realtime voice, clinical session orchestrator, and Patient Engine. |
| `src/app/api/patient/chat/route.ts` | **Take `origin/frontend`** | Useful as disconnected text-mode fallback. |
| `src/app/api/dev/*`, `src/app/dev/*`, `src/app/avatar-lab/*` | **Keep HEAD** | Preserve all dev harnesses and QA sandboxes untouched. |

---

## 3. Phased Execution Checklist

### Step 2A: Clean Merge & Shell Verification
1. Create branch `feat/full-integration` from `integration/patient-voice-session`.
2. Run `git merge origin/frontend --no-commit --no-ff` and apply the Conflict-Resolution Map above (strip `.idea/*`, keep `HEAD` for `package.json`, `.gitignore`, `src/modules/avatar/*`, `src/modules/voice/*`, `src/modules/session/*`, merge `globals.css` & `layout.tsx`).
3. Adapt `AvatarViewport.tsx` minimally so `PatientSessionView` and `DesktopPatientSessionView` compile cleanly.
4. Verify:
   - `npx tsc --noEmit` passes.
   - `npm run lint` passes.
   - `npx vitest run` passes.
   - `/`, `/patient`, `/profile`, `/results`, and `/dev/session-harness` all render without runtime errors.
5. Commit: `merge(frontend): integrate UI shell with conflict-resolved module boundaries`.

### Step 2B: Wire Patient Engine Case Loader & Chart
1. Add production API routes `/api/patient/cases` (`GET`) and `/api/patient/generate` (`POST`) backed by `listSessionCases()` and `generateSessionCase()` from `@/modules/patient-agent/case-library`.
2. Update `DashboardWindow` and `DesktopDashboard` to support launching either a library case or a freshly generated Patient Engine case for the selected specialty (`role`) and `difficulty` (passing `caseKey` or session payload reference to `/patient`).
3. Map `ClinicalPatientPayload` → `PatientChartModal` fields so the clinical chart displays real generated demographics, chief complaint, and triage context.
4. Commit: `feat(integration): wire patient engine case loader and chart to frontend`.

### Step 2C: Wire Live Voice, 3D Avatar & Evaluation
1. Refactor `usePatientConsultation` to wrap `useClinicalSession` + `useCoachHint`, exposing `avatarStageProps`, live WebRTC/Gemini/OpenAI voice state, PTT/mute, text `sendMessage`, and `localStorage` session persistence.
2. Render `ClinicalAvatarStage` inside `AvatarViewport` in `PatientSessionView` and `DesktopPatientSessionView` with `cameraView="upper"`, emotion telemetry, and `audio_only` fallback.
3. Wire `handleCompleteSession` → `/api/sessions/evaluate` (`grader.ts` + `fact-tracker.ts`) so `/results` displays real anamnesis completeness and coaching feedback.
4. Run full end-to-end verification (`npx tsc --noEmit`, `npm run lint`, `npx vitest run`, `npm run build`, and browser smoke test across `/`, `/patient`, `/results`, `/profile`, `/dev/session-harness`).
5. Commit: `feat(integration): wire live clinical voice, 3D avatar, and evaluation`.
