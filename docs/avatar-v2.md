# Avatar v2: realistic virtual patient (experiment)

Written for: the patient-engine and voice/avatar/session teammates.

Branch `avatar-v2`. Sandbox: `/dev/avatar-v2`. The stylized avatar stays the default everywhere else; the realistic models are opt-in (`avatarStyle: "realistic"`).

## Chosen: realistic 3D models in the existing TalkingHead engine

Two photo-based models from the TalkingHead repository, rendered by our existing TalkingHead pipeline:

| File | Speaker | Source | Licence |
| --- | --- | --- | --- |
| `public/avatars/realistic-female.glb` (13.8 MB) | female, 18-64 | Avaturn (`avaturn.glb`) | non-commercial use |
| `public/avatars/realistic-male.glb` (12.3 MB) | male, 18-64 | Avatar SDK / MetaPerson (`avatarsdk.glb`) | non-commercial use |

- Same lip-sync (from the live Gemini/OpenAI audio), five emotions, gestures, blinking, breathing and idle head motion as today; no extra speech, LLM or network service; 0 ms added latency; $0.
- Selected from `speakerMeta` like the stylized avatar (`selectAvatar(speaker, "realistic")`), so caregiver interviews show the caregiver, and men now get an avatar. Children and adults over 64 remain audio-only.
- Per-model TalkingHead settings (skeleton retarget, resting pose; from TalkingHead's MIT example config) are in `src/modules/avatar/modelProfiles.ts`. The male model's shirt carried the vendor logo; it is replaced by a plain colour.
- Verified headlessly in Chrome: both models load and render at 60 fps (page with two avatars, ~70-90 MB JS heap), no page errors.
- `.gitignore` ignores `public/avatars/*.glb`; add the two files with `git add -f` when committing.

Limitations: realistic 3D, not video; both models look about 25-35, so a 58-year-old patient appears younger; non-commercial licences; one model per sex.

## Rejected: LiveTalking + MuseTalk (and Wav2Lip)

NVIDIA/CUDA only in practice: MuseTalk 42-72 fps needs an RTX 3080 Ti or better; it does not install on Apple Silicon (TensorFlow pin) and macOS forks are "super slow". Wav2Lip on a Mac has one unconfirmed report of ~8 fps (25 needed). External audio is file-based (`/humanaudio`), not a live stream. No facial emotion control.

## Optional: Simli cloud face

Kept below the comparison (collapsed). Real-person video but metered (50 free minutes/month) and no emotion control; details follow.

## Options compared (researched 2026-11-28)

| Option | Photorealism | Lip-sync from **our** audio | Emotion control | Added latency | Cost | Hardware | Hackathon fit |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Simli** (Trinity-2, WebRTC) | real-person video | yes: PCM16 16 kHz or a MediaStream track | none documented (expression follows the audio) | vendor claims <300 ms; measure in sandbox | free 50 min/month; then $0.009-0.01/min | none (cloud) | **chosen**: browser SDK, MIT, token endpoint |
| HeyGen LiveAvatar (Avatar Only mode) | real-person video | yes (own-audio mode) | limited | similar | paid tiers, session caps | none | heavier SDK (LiveKit), trial limits |
| Synthesia Interactive (BYO stack) | high | yes (BYO TTS) | limited | n/a | $0.10/min API | none | paid |
| Tavus CVI / Anam | high | mostly their own pipeline (BYO LLM) | some | n/a | paid | none | would add a second conversational pipeline |
| D-ID | high | file/stream based, not realtime | limited | high | paid | none | not realtime |
| MuseTalk / LiveTalking (open source) | good (256x256 face region) | yes | none | low on a GPU | free | NVIDIA GPU server (V100-class for 30 fps) | no GPU on a Mac; too heavy |
| Realistic 3D in TalkingHead (e.g. Avaturn GLB) | semi-realistic 3D | yes (existing visemes) | yes (existing moods) | none | free | browser | asset must be made and hosted by hand; still 3D |

Sources: Simli docs (docs.simli.com, simli-client README, pricing page), vendor comparisons (Synthesia, LemonSlice, VEED), the MuseTalk paper and repositories, TalkingHead issues on Avaturn.

## How it works

```
Gemini Live PCM player ──┐                         ┌─> TalkingHead (unchanged, analyser bands)
OpenAI Realtime stream ──┴─> voiceOutputTap ──────┤
                             (MediaStream)         └─> Simli: listenToMediastreamTrack -> WebRTC video + synced audio
```

- `src/modules/voice/outputTap.ts`: the voice adapters publish their output stream; a renderer can mute local playback (speakers only; analysers, transcripts and emotions keep working). Nothing changes unless something subscribes or mutes.
- `useSimliAvatar` mints a token through `/api/avatar/simli-token` (key stays server-side), starts the Simli session, feeds it the tapped track, and mutes local playback while live so the voice is heard once, in sync with the face. On error or disconnect, local playback is restored.
- No second speech generation and no LLM call: the patient engine, prompt, facts and disclosure rules are untouched.
- **Interruptions:** when the student barges in, the voice pipeline stops playback; the tapped stream goes silent and the face stops within Simli's input buffer (~190 ms).
- **Speaker:** `selectRealisticFace` uses `resolveSpeakerPresentation` (speakerMeta), so a caregiver interview shows the caregiver. Female adult → Anna, male adult → Lukas. Children, adults over 64 and unknown sex get no face (TalkingHead/audio-only fallback). A face change (patient swap) disconnects the stream so a previous face never speaks for a new speaker.
- Blinking, breathing and head motion come from Simli's model.

## Limitations

- **Emotions:** Simli has no runtime expression control. The five states are carried by the voice (prompt) and shown as a badge; the face does not change expression on `set_emotion`. TalkingHead still shows them.
- **Demographics:** only Simli's template faces on the free plan; sex is inferred from preset names except Anna (documented as a woman). No child or older-adult presets. Custom faces need a paid plan (~4 h processing).
- **Licensing:** Simli's terms for template faces are not stated on the pages read; check before any public use.
- **Network:** cloud service; requires internet and a Simli account. Free plan: 50 min/month, 1 concurrent session.
- Not verified live here (no `SIMLI_API_KEY` in this environment): lip-sync quality, realism and the latency numbers must be measured in the sandbox.

## Measurements (sandbox panel)

| Metric | How |
| --- | --- |
| Lip-sync quality, realism, emotion | side-by-side, judged by eye |
| Connect time | token request → first frame |
| Added latency | local speech onset (voice analyser) → Simli `speaking` event, per turn and mean |
| Video | resolution from `video_info`, measured fps via `requestVideoFrameCallback` |
| Resources | page frame rate and JS heap (Chrome) |
| Cost | live minutes × price: free up to 50 min/month; a 10-minute interview is $0.09-0.10 on paid plans |

## Manual test

```bash
# 1. Free account at https://app.simli.com -> API key, then add to .env:
#    SIMLI_API_KEY=...
npm install
VIP_CASE_DIRS=tests/fixtures/patient-case/valid npm run dev
```

Open http://localhost:3000/dev/avatar-v2 (Chrome recommended). Steps 1-4 need no Simli key; the Simli steps use the collapsed section.

1. Load "Lena Hoffmann, 27 female", Start voice session, speak: stylized (left) and realistic (right) lip-sync and emotions side by side. Optional: Connect face (Simli, Anna).
2. Load "Frank Miller, 58 male": the stream disconnects (new speaker); Connect face (Lukas).
3. Load "Oskar Lind, 1 male, via parent": the face is the mother.
4. Load "Tomas Berg, 9 male": no photoreal face; the fallback applies.
5. Interrupt the patient mid-sentence: the face should stop talking.
6. Disconnect face: local audio returns.
7. Read the metrics table (connect time, added lag, fps, minutes, cost).
