# Patient case → session payload (B3.3)

Written for: the patient-engine and voice/avatar/session teammates.

`toSessionPayload(case, { personalityId? })` in `src/modules/patient-agent/session-payload.ts` turns a validated `PatientCaseV1` into the teammate's existing `ClinicalPatientPayload`. It is deterministic and offline. The payload conforms exactly to the contract.

**Contract source:** `origin/night/clinical-session-adapter`, `src/modules/session/types.ts` (commit `bb6c271`) and `docs/INTEGRATION_CONTRACT.md` (commit `c5f3049`). This was checked again before implementing: there is one copy, and it is unchanged. The types are mirrored in `src/modules/patient-agent/session-contract.ts` until the session module is merged. After the merge, that file should re-export from `@/modules/session` and `@/modules/voice`.

## Mapping

| Payload field | Source | Notes |
| --- | --- | --- |
| `systemPrompt` | `buildConversationPrompt(case, personality)` | B3.1 prompt |
| `caseId`, `patientMeta.id` | `metadata.id` | |
| `difficultyLevel` | `difficulty` | requested difficulty, 1–10 |
| `patientMeta.name` | `profile.name` | always the patient |
| `patientMeta.age`, `.sex` | `profile.age`, `profile.sex` | left out in caregiver interviews (see below) |
| `patientMeta.department` | `metadata.department` (+ `specialty`) | e.g. `specialist: psychiatry` |
| `patientMeta.setting` | `studentBrief.setting` | student-facing |
| `patientMeta.chiefComplaint` | `studentBrief.referralReason` | already student-facing. A chief-complaint fact may be guarded or worded in the patient's voice, so it is not used. |
| `patientMeta.baselineEmotion` | the speaker's emotional baseline | see emotion mapping |
| `patientMeta.voiceName`, `.avatarUrl` | not set | B4.1 |
| `openTopics` | fixed generic list (8 history areas) | identical for every case, so it reveals nothing |

The converter also returns, outside the payload:

- `speaker`: who is heard and seen. This is the patient, or the caregiver with relationship, name and age. For a patient it includes the case's voice description, for B4.1.
- `compatibility`: one note per value that was mapped or left out, with the reason.

## Incompatibilities (handled explicitly, never silently)

| Our value | Contract | Handling |
| --- | --- | --- |
| emotion `anxious`, `defensive`, `in_pain`, `relieved` | same names | passed through |
| emotion `neutral` | `calm` | mapped to `calm` (the contract's resting state), with a note |
| emotion `cooperative`, `confused`, `distressed` | no equivalent | left out, with a note |
| sex `female`, `male` | same | passed through |
| sex `intersex`, `unspecified` | no equivalent | left out, with a note. **The avatar's `resolveAvatarBody` turns a missing sex into `"F"`.** |
| caregiver interview: patient and speaker differ | one `patientMeta` for header, voice and avatar | name = patient; age and sex left out (they would present the infant while the mother speaks); `baselineEmotion` = the caregiver's |

## Smallest contract extensions needed (proposals for the teammate; their code is not modified)

1. **Separate speaker.** Add `speaker?: { relationship: string; name?: string; age?: number; sex?: "M" | "F" }` to `ClinicalPatientPayload`. When present, voice and avatar use it, and the header still shows `patientMeta`. Without it, caregiver interviews cannot present the right person.
2. **Missing sex.** `resolveAvatarBody(undefined)` returns `"F"`. A neutral or explicit fallback would avoid silently presenting a woman when sex is unknown.
3. **Emotions.** Either add `neutral`, `cooperative`, `confused` and `distressed` to `VOICE_EMOTIONS` (the avatar guide already lists aliases for them), or confirm that `calm` is the intended stand-in for `neutral`.

## Blockers before B4.1 (voice and avatar selection)

- **Caregiver sex and voice are not in `PatientCaseV1`.** The interviewee has relationship, name, age and behaviour, but no sex or voice. A caregiver's voice and avatar cannot be chosen without guessing. Adding optional `interviewee.sex` and `interviewee.voice` fields is a B1 schema change and needs a decision.
- **The voice-description-to-voice-name mapping** (timbre, rate, accent, apparent age → provider voice) belongs to B4.1.
- **Emotion tool.** The teammate's legacy prompt told the model to call a `set_emotion` tool. The B3.1 prompt does not. Agree who adds that instruction.

## Offline check

```bash
npm run payload:case -- tests/fixtures/patient-case/valid
npm run payload:case -- tests/fixtures/patient-case/valid/chest-tightness-acs.json --personality frank-anxious-talkative
npm run payload:case -- tests/fixtures/patient-case/valid/infant-caregiver-interview.json --full
```
