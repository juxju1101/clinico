# Voice, avatar and emotion mapping (B4.1)

Written for: the patient-engine and voice/avatar/session teammates.

`toSessionPayload()` now resolves how the **actual speaker** is presented. That is the patient in a self-interview, and the caregiver otherwise. Code: `src/modules/patient-agent/presentation.ts`. It is deterministic and offline, makes no LLM call, and contains no patient-specific code.

## What exists on the teammate branches (inspected read-only, 2026-11-28)

| Item | Source | Value |
| --- | --- | --- |
| Gemini Live voices | `src/modules/voice/types.ts` (`GEMINI_VOICE_NAMES`, module-private) | Kore, Fenrir, Orus, Zephyr, Charon, Leda, Aoede, Puck |
| OpenAI Realtime voices | same (`OPENAI_VOICE_NAMES`) | alloy, ash, ballad, coral, echo, sage, shimmer, verse |
| Cross-provider pairs | same (`GEMINI_TO_OPENAI_VOICE`) | Kore↔alloy, Fenrir↔ash, Orus↔ballad, Zephyr↔coral, Charon↔echo, Leda↔sage, Aoede↔shimmer, Puck↔verse |
| How a voice reaches a provider | `geminiAdapter` / `openaiAdapter` | one `voiceName`; each adapter resolves it (`resolveGeminiVoiceName`, `resolveOpenAIVoiceName`), translating through the pair table |
| Avatar assets | `public/avatars/` | **only `brunette.glb`** (Ready Player Me), always loaded with body `"F"` |
| Avatar fallback | `session/adapters.ts` `DEFAULT_AVATAR_URL`, `resolveAvatarBody` | missing URL → `brunette.glb`; missing or non-male sex → `"F"` |
| Voice emotions | `VOICE_EMOTIONS` | calm, anxious, defensive, in_pain, relieved |
| Avatar moods | `mapVoiceEmotionToAvatar` | calm→neutral, anxious→anxious, defensive→angry, in_pain→pain, relieved→happy |
| Emotion tool | `enrichSystemPromptWithEmotionTool` | appends the `set_emotion` instruction **only if the prompt does not already contain `set_emotion`** |
| Speaking rate, accent | adapters | no native setting in either adapter |

The voice names, pairs, default avatar and mood table are mirrored in `session-contract.ts` until the B4.2 merge.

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

The 18–64 range is our reading of the model; the GLB has no age metadata. When unsupported, `avatarUrl` is **left out** and an `unsupported` compatibility note is added. We never set `brunette.glb` for someone it doesn't represent. The teammate's hook, however, falls back to `brunette.glb` on its own (see blockers).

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
- `patientMeta.voiceName` and `.avatarUrl` carry the **same** values, so today's hook, which reads `patientMeta`, already uses the speaker's voice.
- `patientMeta.name`, `.age` and `.sex` stay the patient's.
- `SessionPayloadResult.presentation` holds `{ voice, avatar, emotion }` for tooling; it is not part of the payload.

## Unsupported configurations

- **No avatar** for men, children, adolescents, adults 65+ and intersex/unspecified speakers.
- **No child, teenage or older-adult voices** in either provider: the nearest voice is used, marked `approximate`, and age is conveyed through the prompt.
- **No sex-neutral voice pair:** Kore/alloy is used, marked `approximate`.
- **Speaking rate and accent** are prompt-only.

## Required teammate changes (their code was not modified)

1. **Read `speakerMeta`** in `useClinicalSession.ts` for `personaPresentation.sex`/`age`, `voiceName` and `avatarUrl`, falling back to `patientMeta`. These are the 4 lines in `docs/session-payload.md`. Without them, a caregiver interview's avatar body and age come from the patient.
2. **Don't fall back to `brunette.glb`** when `avatarUrl` is absent, or offer a neutral placeholder or audio-only mode. Today a male patient is shown as the brunette woman.
3. **Avatar assets:** at least an adult man, plus older adults and children if possible (Ready Player Me-compatible GLBs with ARKit and Oculus visemes). Adding an asset here is one row in `AVATAR_ASSETS`.
4. **Export** `GEMINI_VOICE_NAMES`, `OPENAI_VOICE_NAMES` and `GEMINI_TO_OPENAI_VOICE` from `@/modules/voice`, so our mirror can be replaced with imports after B4.2.
5. **Optional:** pass a native speaking rate where a provider supports it. Today it is prompt-only.
6. **`resolveAvatarBody`** returns `"F"` for a missing sex. With change 2 this matters less, but a neutral default would be safer.

## Commands

```bash
npm run payload:case -- tests/fixtures/patient-case/valid                                   # pick a fixture
npm run payload:case -- tests/fixtures/patient-case/valid/infant-caregiver-interview.json   # caregiver: mother's voice + avatar
npm run payload:case -- tests/fixtures/patient-case/valid/gp-childhood-asthma-teacher.json  # child: approximate voice, no avatar
npm run payload:case -- tests/fixtures/patient-case/valid/chest-tightness-acs.json --personality frank-anxious-talkative
npm run payload:case                                                                        # pick a saved generated case
```
