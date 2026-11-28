# Voice, avatar and emotion mapping (B4.1)

Written for: the patient-engine and voice/avatar/session teammates.

`toSessionPayload()` now resolves how the **actual speaker** is presented. That is the patient in a self-interview, and the caregiver otherwise. Code: `src/modules/patient-agent/presentation.ts`. It is deterministic and offline, makes no LLM call, and contains no patient-specific code.

## What the voice, avatar and session modules provide (merged from `feat/voice-avatar-v2`, B4.2)

| Item | Source | Value |
| --- | --- | --- |
| Gemini Live voices | `src/modules/voice/types.ts` (`GEMINI_VOICE_NAMES`, exported) | Kore, Fenrir, Orus, Zephyr, Charon, Leda, Aoede, Puck |
| OpenAI Realtime voices | same (`OPENAI_VOICE_NAMES`) | alloy, ash, ballad, coral, echo, sage, shimmer, verse |
| Cross-provider pairs | same (`GEMINI_TO_OPENAI_VOICE`, lowercase keys; use `resolveOpenAIVoiceName`) | Kore↔alloy, Fenrir↔ash, Orus↔ballad, Zephyr↔coral, Charon↔echo, Leda↔sage, Aoede↔shimmer, Puck↔verse |
| How a voice reaches a provider | `geminiAdapter` / `openaiAdapter` | one `voiceName`; each adapter resolves it (`resolveGeminiVoiceName`, `resolveOpenAIVoiceName`), translating through the pair table |
| Avatar assets | `public/avatars/` | **only `brunette.glb`** (Ready Player Me), always loaded with body `"F"` |
| Avatar fallback | `session/adapters.ts` `resolveSpeakerPresentation` | with `speakerMeta`: no URL → **audio-only**; without `speakerMeta` (legacy payloads): `brunette.glb` |
| Voice emotions | `VOICE_EMOTIONS` | calm, anxious, defensive, in_pain, relieved |
| Avatar moods | `mapVoiceEmotionToAvatar` | calm→neutral, anxious→anxious, defensive→angry, in_pain→pain, relieved→happy |
| Emotion tool | `enrichSystemPromptWithEmotionTool` | appends the `set_emotion` instruction **only if the prompt does not already contain `set_emotion`** |
| Speaking rate, accent | adapters | no native setting in either adapter |

They are imported in `session-contract.ts`; the mood table is derived from `mapVoiceEmotionToAvatar`.

## Voice selection

We pass one `voiceName`, a Gemini name. Gemini Live uses it directly. The OpenAI Realtime fallback receives its pair through the teammate's own table, so **both providers always present the same perceived sex**.

| Speaker | female | male |
| --- | --- | --- |
| under 18, or a child/adolescent voice impression | Leda / sage (youthful) | Puck / verse (upbeat, youthful) |
| adult, low timbre | Kore / alloy (firm) | Charon / echo (deeper) |
| adult, medium timbre | Aoede / shimmer (breezy) | Orus / ballad (firm) |
| adult, high timbre | Zephyr / coral (bright) | Fenrir / ash (excitable) |
| intersex / unspecified | Kore / alloy, marked approximate: alloy is OpenAI's neutral voice, Kore is perceived female | |

Perceived sex and character come from the providers' descriptions and previews. They are not provider metadata, so verify them by ear in `/dev/voice`.

**Prompt instead of settings.** Speaking rate, accent (from `locale`), emotional intensity, audible cues and apparent age go into the prompt's `Your voice:` line. For speakers under 18 in a voice session, an extra line asks them to convey their age through words, because the voice itself may sound older.

**Personalities.** Each personality has its own voice profile, so two personalities of one patient can get different voices of the same sex (Frank: Charon when downplaying, Orus when anxious). The avatar does not change.

## Avatar selection

| Speaker | Avatar |
| --- | --- |
| female, 18–64 | `/avatars/brunette.glb`, body `F` |
| male (any age) | **unsupported**: no male asset |
| child or adolescent | **unsupported** |
| 65+ | **unsupported** |
| intersex / unspecified | **unsupported** |

The 18–64 range is our reading of the model; the GLB has no age metadata. When unsupported, `avatarUrl` is **left out** and an `unsupported` compatibility note is added. `useClinicalSession` then reports `avatarMode: "audio_only"` and `ClinicalAvatarStage` shows a placeholder ("Audio-only session") instead of loading any avatar. Nobody is shown as someone else.

## Emotion

- **Mapping:** reuses `EMOTION_TO_VOICE` from B3.3 (8 case emotions → 5 voice emotions, with lossy ones reported). The avatar mood follows the teammate's table. `presentation.emotion` shows the whole chain, e.g. `defensive → defensive → angry`.
- **Prompt:** in voice sessions (`buildConversationPrompt(doc, { voiceSession: true })`, which the payload uses), the prompt gets an `EMOTIONAL EXPRESSION (voice and face)` section. It covers:
  - the starting state;
  - how the speaker's own baseline and reactions map to the five shown states;
  - when to change: a typical reaction is triggered, symptoms or worries come up, or the student's manner (empathy, bluntness) changes how they feel;
  - returning towards baseline when the reason passes;
  - caregivers show their own feelings, not the patient's pain;
  - emotions never change facts, unlock a fact early or replace a "When" rule.

  It never names the tool, so the voice layer still appends its `set_emotion` mechanics exactly once. Text interviews (`interview:case`) don't get the section.
- Facts and disclosure rules are byte-identical with and without the section, and against the previous version, for every fixture and personality.

## Payload

- `speakerMeta.voiceName` and `.avatarUrl` (when supported) come from the speaker.
- `patientMeta.voiceName` and `.avatarUrl` carry the **same** values, for consumers that only read `patientMeta`.
- `patientMeta.name`, `.age` and `.sex` stay the patient's.
- `SessionPayloadResult.presentation` holds `{ voice, avatar, emotion }` for tooling; it is not part of the payload.

## Unsupported configurations

- **No avatar** for men, children, adolescents, adults 65+ and intersex/unspecified speakers.
- **No child, teenage or older-adult voices** in either provider: the nearest voice is used, marked `approximate`, and age is conveyed through the prompt.
- **No sex-neutral voice pair:** Kore/alloy is used, marked `approximate`.
- **Speaking rate and accent** are prompt-only.

## Status of the teammate changes requested in B4.1

| # | Change | Status (B4.2) |
| --- | --- | --- |
| 1 | `useClinicalSession` reads `speakerMeta` | done in `feat/voice-avatar-v2`; B4.2 additionally stops filling in the patient's sex/age when `speakerMeta` omits them |
| 2 | no `brunette.glb` fallback for unsupported speakers | done in B4.2: explicit audio-only mode (`AvatarMode`, `resolveSpeakerPresentation`, placeholder in `ClinicalAvatarStage`) |
| 3 | more avatar assets (adult man, older adults, children) | **open**: still only `brunette.glb`. Note `.gitignore` ignores `public/avatars/*.glb`, so new assets need `git add -f`. Adding one is a row in `AVATAR_ASSETS` |
| 4 | export the voice tables | done in `feat/voice-avatar-v2`; imported since B4.2 |
| 5 | native speaking rate | open (optional); prompt-only |
| 6 | `resolveAvatarBody` defaults to `"F"` | open, harmless now: a speaker without sex has no avatar |

## Commands

```bash
npm run payload:case -- tests/fixtures/patient-case/valid                                   # pick a fixture
npm run payload:case -- tests/fixtures/patient-case/valid/infant-caregiver-interview.json   # caregiver: mother's voice + avatar
npm run payload:case -- tests/fixtures/patient-case/valid/gp-childhood-asthma-teacher.json  # child: approximate voice, no avatar
npm run payload:case -- tests/fixtures/patient-case/valid/chest-tightness-acs.json --personality frank-anxious-talkative
npm run payload:case                                                                        # pick a saved generated case
```
