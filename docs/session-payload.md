# Patient case → session payload (B3.3)

Written for: the patient-engine and voice/avatar/session teammates.

`toSessionPayload(case, { personalityId? })` in `src/modules/patient-agent/session-payload.ts` turns a validated `PatientCaseV1` into the session module's `ClinicalPatientPayload`, including `speakerMeta`. It is deterministic and offline.

**Contract source (B4.2):** merged from `origin/feat/voice-avatar-v2`. The types are imported from `src/modules/session/types.ts` and `src/modules/voice/types.ts`; nothing is mirrored any more. `session-contract.ts` only adds `PatientSpeakerMeta`, which extends the session's `ClinicalSpeakerMeta` with the fields a generated case always provides. How the payload reaches the live session is in `docs/session-integration.md`.

## Patient vs. speaker

| | `patientMeta` | `speakerMeta` |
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
| `voiceName`, `avatarUrl` | resolved from the **speaker** (B4.1), same values in `patientMeta` and `speakerMeta` | see `docs/voice-avatar.md`; `avatarUrl` is left out when no asset fits, and the session then runs audio-only |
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

The mapping is total: no emotion is dropped. Every lossy mapping produces a `mapped` note, the original is kept in `speakerMeta.emotionalBaseline`, and the conversation prompt still plays the original emotion. The `set_emotion` tool instruction is appended once by the voice adapters (see `docs/voice-avatar.md`).

## Sex mapping

`female` and `male` pass through. `intersex` and `unspecified` are left out with a note. Mapping intersex to the contract's `non-binary` would be incorrect, because one is a sex and the other a gender identity. Such speakers have no avatar, so the session runs audio-only. Generated cases never use `unspecified`.

## Contract extension (now in the session module)

`speakerMeta?: ClinicalSpeakerMeta` is part of the session contract since `feat/voice-avatar-v2`. Its fields are all optional there; ours (`PatientSpeakerMeta`) always sets `relationship`, `age`, `baselineEmotion`, `emotionalBaseline`, `voiceProfile` and `voiceName`, and `sex`/`avatarUrl` when they exist. The payload still assigns to `ClinicalPatientPayload`.

`useClinicalSession` reads voice, starting emotion, avatar body, age and URL from `speakerMeta` (`resolveSpeakerPresentation` in `session/adapters.ts`). With `speakerMeta`, nothing is filled in from `patientMeta`; payloads without it keep the old behaviour. The header and sidebar keep reading `patientMeta`.

## Remaining incompatibilities

- **Missing sex → `"F"`** in `resolveAvatarBody`. Only reached by intersex/unspecified speakers, who have no avatar and therefore run audio-only.
- **`caseId` / `patientMeta.id`** is `metadata.id`, which can describe the case (e.g. a fixture's `gp-infant-ear-caregiver`). Generated IDs should stay opaque.

## Offline check

```bash
npm run payload:case -- tests/fixtures/patient-case/valid
npm run payload:case -- tests/fixtures/patient-case/valid/chest-tightness-acs.json --personality frank-anxious-talkative
npm run payload:case -- tests/fixtures/patient-case/valid/infant-caregiver-interview.json --full
```
