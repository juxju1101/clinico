# Clinical Session Adapter — Integration Contract

This document defines the decoupled TypeScript contract between the **Patient Engine**, the **Voice + Avatar Pipeline**, and the **Frontend UI**.

All session orchestration lives in [`src/modules/session/`](../src/modules/session/index.ts). The adapter never imports Patient Engine case schemas, medical fact definitions, or prompt-builder internals.

---

## 1. For the Patient Engine Teammate

Pass a `ClinicalPatientPayload` into `session.startSession(payload)` or `session.swapPatient(payload, { autoStart })`:

```ts
export interface ClinicalPatientMeta {
  id?: string;
  name: string;
  age?: number;
  sex?: "M" | "F" | "non-binary" | "male" | "female";
  department?: string;
  setting?: string;
  chiefComplaint?: string;
  voiceName?: string;
  avatarUrl?: string;
  baselineEmotion?: "calm" | "anxious" | "defensive" | "in_pain" | "relieved";
}

export interface ClinicalPatientPayload {
  /** Compiled system prompt driving the simulated patient persona. */
  systemPrompt: string;
  /** Optional 1-10 difficulty level (1 = cooperative, 10 = guarded/evasive). */
  difficultyLevel?: number;
  /** Display & presentation metadata for header, sidebar, and avatar rig. */
  patientMeta?: ClinicalPatientMeta;
  /** Optional speaker override for caregiver interviews (voice/avatar falls back to patientMeta). */
  speakerMeta?: ClinicalSpeakerMeta;
  /** Optional list of uncovered clinical history topics for coaching hints. */
  openTopics?: string[];
  /** Optional opaque case identifier for voice session correlation. */
  caseId?: string;
}
```

### Key Guarantees
- **Zero Domain Coupling:** `difficultyLevel` is only normalized (`1..10`) to scale facial expression intensity (`0.35..1.0`) and forwarded as optional context to `/api/voice/coach-hint`.
- **Zero-Bleed Teardown:** Calling `swapPatient(nextPayload)` or `resetSession()` immediately increments `sessionGeneration`, disconnects the active voice adapter, clears `transcript` and `emotionHistory`, resets avatar mouth level to `0`, and drops any late async callbacks from the previous generation.

---

## 2. For the Frontend UI Teammate

### Option A: Headless Hook (`useClinicalSession` + `ClinicalAvatarStage`)

```tsx
import {
  ClinicalAvatarStage,
  useClinicalSession,
  useCoachHint,
} from "@/modules/session";

export function ConsultationView({ payload }: { payload: ClinicalPatientPayload }) {
  const session = useClinicalSession({ enableSpacebarPtt: true });
  const coach = useCoachHint({
    transcript: session.transcript.map(({ speaker, text }) => ({ speaker, text })),
    openTopics: session.activePayload?.openTopics,
    difficultyLevel: session.difficultyLevel,
  });

  return (
    <div className="grid h-screen grid-cols-[1fr_380px]">
      <ClinicalAvatarStage {...session.avatarStageProps} />
      <aside>
        <button onClick={() => void session.startSession(payload)}>Start</button>
        <button onClick={() => void coach.requestHint()}>Coach Hint</button>
        {coach.hint && <p>{coach.hint}</p>}
      </aside>
    </div>
  );
}
```

### Option B: Slot-Based Shell (`ClinicalSessionShell`)

`ClinicalSessionShell` accepts `session` plus any subset of replaceable UI slots:

```ts
export interface ClinicalSessionSlots {
  renderHeader?: (session: UseClinicalSessionReturn) => React.ReactNode;
  renderSidebar?: (session: UseClinicalSessionReturn) => React.ReactNode;
  renderStage?: (session: UseClinicalSessionReturn) => React.ReactNode;
  renderTranscript?: (session: UseClinicalSessionReturn) => React.ReactNode;
  renderFooter?: (session: UseClinicalSessionReturn) => React.ReactNode;
}
```

Reference implementation: [`src/app/dev/session-harness/page.tsx`](../src/app/dev/session-harness/page.tsx).

---

## 3. Agnostic Socratic Coach Hint API (`POST /api/voice/coach-hint`)

Powered by `gemini-3.8-flash`. Requires **only** the live transcript and optional `openTopics` (falling back to generic clinical history categories if omitted). Never receives or reveals any diagnosis.

### Request
```ts
export interface CoachHintRequest {
  transcript: Array<{ speaker: "student" | "patient"; text: string }>;
  openTopics?: string[];
  difficultyLevel?: number; // 1..10
}
```

### Response (`200 OK`)
```ts
export interface CoachHintResponse {
  hint: string;        // Single 1-sentence Socratic coaching nudge
  targetTopic: string; // Category from openTopics or generic fallback
  latencyMs: number;
  model: "gemini-3.8-flash";
}
```

### Error Codes
- `400`: Invalid JSON or schema validation failure
- `503`: `GEMINI_API_KEY` not configured on the server
- `502`: Upstream Gemini generation failure
