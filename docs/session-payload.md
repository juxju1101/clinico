# Patient case → session payload (B3.3)

Written for: the patient-engine and voice/avatar/session teammates.

`toSessionPayload(case, { personalityId? })` in `src/modules/patient-agent/session-payload.ts` turns a validated `PatientCaseV1` into the teammate's `ClinicalPatientPayload`, plus one proposed optional field, `speakerMeta`. It is deterministic and offline.

**Contract source:** `origin/night/clinical-session-adapter`, `src/modules/session/types.ts` and `src/modules/voice/types.ts`. Re-checked at `c5f3049`: the types are unchanged since `bb6c271`; only `docs/INTEGRATION_CONTRACT.md` was added. They are mirrored verbatim in `src/modules/patient-agent/session-contract.ts` until the session module is merged (B4.2). After the merge, the mirrored part re-exports from `@/modules/session` and `@/modules/voice`.

## Patient vs. speaker

| | `patientMeta` (existing) | `speakerMeta` (proposed) |
| --- | --- | --- |
| Describes | who the case is about | who is heard and seen |
| Used for | UI header, sidebar | voice, avatar |
| Self-interview | the patient | the patient |
| Caregiver interview | the patient (name, age, sex) | the caregiver (relationship, name, age, sex, emotion, voice) |

## Mapping

| Payload field | Source | Notes |
| --- | --- | --- |
| `systemPrompt` | `buildConversationPrompt(case, personality)` | B3.1 prompt |
| `caseId`, `patientMeta.id` | `metadata.id` | |
| `difficultyLevel` | `difficulty` | 1–10 |
| `patientMeta.name`, `.age`, `.sex` | `profile` | **always the patient**, also in caregiver interviews |
| `patientMeta.department` | `metadata.department` (+ `specialty`) | e.g. `specialist: psychiatry` |
| `patientMeta.setting` | `studentBrief.setting` | student-facing |
| `patientMeta.chiefComplaint` | `studentBrief.referralReason` | already student-facing |
| `patientMeta.baselineEmotion` | the **speaker's** baseline, mapped | the session uses it as the initial voice/avatar emotion |
| `speakerMeta.relationship` | `"self"` or `interviewee.relationship` | |
| `speakerMeta.name`, `.age`, `.sex` | `profile` (self) or `interviewee` | sex has the same type as `patientMeta.sex` |
| `speakerMeta.baselineEmotion` | speaker's baseline, mapped to `VoiceEmotion` | |
| `speakerMeta.emotionalBaseline` | speaker's baseline, **original** | one of the 8 `EmotionState` values |
| `speakerMeta.voiceProfile` | active personality's `voice` (self) or `interviewee.voice` | provider-neutral; same structure as the case schema |
| `voiceName`, `avatarUrl` | resolved from the **speaker** (B4.1), same values in `patientMeta` and `speakerMeta` | see `docs/voice-avatar.md`; `avatarUrl` is left out when no asset fits |
| `openTopics` | fixed generic list (8 history areas) | identical for every case, so it reveals nothing |

`compatibility` lists every value that was mapped, left out, or depends on a teammate change.

## Emotion mapping (`EMOTION_TO_VOICE`)

| Case emotion | VoiceEmotion | Exact | Why |
| --- | --- | --- | --- |
| `anxious`, `defensive`, `in_pain`, `relieved` | same | yes | |
| `neutral` | `calm` | no | `calm` is the voice contract's resting state |
| `cooperative` | `calm` | no | willingness is not an expression |
| `confused` | `calm` | no | no confusion value; `calm` avoids implying fear or pain |
| `distressed` | `anxious` | no | closest negative state |

The mapping is total: no emotion is dropped. Every lossy mapping produces a `mapped` note, the original is kept in `speakerMeta.emotionalBaseline`, and the conversation prompt still plays the original emotion. `set_emotion` instructions are left for B4.1.

## Sex mapping

`female` and `male` pass through. `intersex` and `unspecified` are left out with a note. Mapping intersex to the contract's `non-binary` would be incorrect, because one is a sex and the other a gender identity. Note that `resolveAvatarBody(undefined)` returns `"F"`. Generated cases never use `unspecified`.

## Proposed contract extension (the teammate's code is not modified)

```ts
// src/modules/session/types.ts
export interface ClinicalSpeakerMeta {
  relationship: "self" | "parent" | "caregiver" | "guardian" | "spouse_partner" | "sibling" | "other";
  name?: string;
  age: number;
  sex?: ClinicalPatientMeta["sex"];
  baselineEmotion: VoiceEmotion;
  emotionalBaseline: EmotionState;   // original, unmapped
  voiceProfile: {
    profile: { timbre: "low" | "medium" | "high"; speakingRate: number; locale: string;
               ageImpression: "child" | "adolescent" | "young_adult" | "adult" | "middle_aged" | "older_adult" };
    emotionalExpression: { intensity: number; audibleCues?: string[] };
  };
  voiceName?: string;
  avatarUrl?: string;
}

export interface ClinicalPatientPayload {
  // ...existing fields unchanged
  speakerMeta?: ClinicalSpeakerMeta;
}
```

It is additive and optional: today's hook ignores the field, and our payload type still assigns to `ClinicalPatientPayload`.

**Required teammate changes in `useClinicalSession.ts` (4 lines):**

1. `personaPresentation.sex`: `resolveAvatarBody(activePayload?.speakerMeta?.sex ?? activePayload?.patientMeta?.sex)`
2. `personaPresentation.age`: `activePayload?.speakerMeta?.age ?? activePayload?.patientMeta?.age`
3. `voiceName` in `connect(...)`: `payload.speakerMeta?.voiceName ?? payload.patientMeta?.voiceName`
4. `avatarUrl`: `speakerMeta?.avatarUrl ?? patientMeta?.avatarUrl ?? DEFAULT_AVATAR_URL`

The initial emotion can stay on `patientMeta.baselineEmotion`, which we already set to the speaker's. Optionally, they can use `speakerMeta.baselineEmotion` for clarity. The header and sidebar keep reading `patientMeta`.

## Remaining incompatibilities and blockers

- **Caregiver avatar (blocker until the 4 lines above land):** `patientMeta` now carries the patient's real age and sex in caregiver interviews, as the UI needs. The current hook also feeds `patientMeta` to the avatar. Until it reads `speakerMeta`, an infant case shows an infant-aged, male-bodied avatar speaking with the mother's prompt. This is reported as a `needs_integration` note.
- **Voice, avatar and emotion** are resolved in B4.1. Their remaining blockers (avatar assets, the `brunette.glb` fallback, exporting the voice tables) are listed in `docs/voice-avatar.md`.
- **Missing sex → `"F"`** in `resolveAvatarBody`. This now only affects intersex and hand-written `unspecified` cases.
- **Temporary types:** `session-contract.ts` mirrors the contract. Replace it with imports after the B4.2 merge.

## Offline check

```bash
npm run payload:case -- tests/fixtures/patient-case/valid
npm run payload:case -- tests/fixtures/patient-case/valid/chest-tightness-acs.json --personality frank-anxious-talkative
npm run payload:case -- tests/fixtures/patient-case/valid/infant-caregiver-interview.json --full
```
