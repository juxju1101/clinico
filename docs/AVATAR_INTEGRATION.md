# Avatar Expression Engine — Integration Guide

The `src/modules/avatar/` module provides a **domain-agnostic, headless-friendly** 3D patient avatar engine backed by `@met4citizen/talkinghead` (Three.js + WebGL). It has zero dependencies on the Patient Engine domain schema, difficulty scoring, or voice provider internals.

## Quick Drop-In (`<AvatarStage />` in <10 lines)

Any layout or session screen can embed the 3D patient avatar using `AvatarStage`:

```tsx
import { AvatarStage } from '@/modules/avatar';

export function PatientPanel({ audioBandsRef, isSpeaking, emotion }: Props) {
  return (
    <AvatarStage
      emotion={emotion}
      isSpeaking={isSpeaking}
      audioBandsRef={audioBandsRef}
      difficultyIntensity={0.4}
      personaPresentation={{ sex: 'F', age: 42 }}
      cameraView="upper"
    />
  );
}
```

## Headless Hook (`useAvatarController`)

For custom viewports, telemetry HUDs, or imperative gesture triggers, use `useAvatarController` directly:

```tsx
const {
  containerRef,
  loadState,       // 'idle' | 'loading' | 'ready' | 'error'
  progress,        // 0..100
  error,
  resolvedMood,    // normalized AvatarMood
  triggerGesture,  // (gesture, durationS?) => void
  setMood,
  setView,
  applyEmotion,
  attachAudioStream,
  attachAudioElement,
  detachAudio,
  setAudioBands,
  setMouthLevel,
  getTelemetry,    // lightweight snapshot for QA/meters
} = useAvatarController({
  emotion,
  emotionIntensity,
  difficultyIntensity,
  personaPresentation: { sex: 'F', age: 42 },
  isSpeaking,
  audioBands,
  cueText,
  remoteStream,
  onReady,
  onError,
});
```

## Props & Input Contract

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `audioBandsRef` | `React.RefObject<LipSyncBands>` | `undefined` | **Preferred for live voice:** 60fps ref-driven speech spectrum pumped via `requestAnimationFrame` with zero React re-renders. |
| `audioBands` | `LipSyncBands \| null` | `undefined` | Declarative 3-band speech spectrum (`{ rms, low, mid, high }` in `0..1`) for QA/tests. Pass `null` or `isSpeaking={false}` to smoothly close the mouth. |
| `isSpeaking` | `boolean` | `false` | Indicates active speech; gates lip-sync and arbitrates mouth-blocking gestures. |
| `emotion` | `AvatarMood \| string` | `'neutral'` | Supports `neutral`, `happy`, `sad`, `angry`, `fear`, `disgust`, `pain`, `anxious`, `tired`, plus common aliases (`calm`, `in_pain`, `defensive`, `distressed`, `relieved`, `cooperative`, `confused`). |
| `emotionIntensity` | `number` | `1` | `0..1` facial baseline scaling (quantized into 4 levels). |
| `difficultyIntensity` | `number` | `0` | `0..1` (or `1..10`, normalized internally) tension scalar modulating blink rate, breathing depth/rate, head micro-sway, and gaze aversion. |
| `personaPresentation` | `{ sex?: 'M' \| 'F'; age?: number }` | `{ sex: 'F' }` | Agnostic demographic hints for rig body selection and idle cadence. |
| `cueText` | `string` | `undefined` | Optional streaming transcript tail for phoneme co-articulation bias (`o/u/w`, `e/i/y`, `s/z/f/v`, `m/b/p`). |
| `cameraView` | `'head' \| 'upper' \| 'mid' \| 'full'` | `'upper'` | Camera framing preset; updates live without reloading the GLB. |
| `avatarUrl` | `string` | `'/avatars/brunette.glb'` | URL to an ARKit + Oculus-viseme-compatible Ready Player Me GLB. |
| `remoteStream` | `MediaStream \| null` | `undefined` | Optional WebRTC remote audio track for direct WebAudio analyser lip-sync. |
| `showStatusOverlay` | `boolean` | `true` | Renders minimal loading progress bar and error state inside `AvatarStage`. |

## Events & Imperative Gestures

- **Supported gestures (`AvatarGesture`)**:
  - **Mouth-blocking** (queued if speaking, crossfaded cleanly if interrupted by speech): `'grimace'`, `'wince'`, `'cough'`, `'sigh'`
  - **Head / body / gaze** (safe during speech; automatically yields conflicting idle/speech head targets): `'nod'`, `'shake_head'`, `'look_away'`, `'shrug'`, `'wave'`
- **`EmotionEvent`**: `{ type: 'emotion', mood: AvatarMood, intensity?: number, gesture?: AvatarGesture }` can be dispatched via `applyEmotion(event)`.

## Rig & Blendshape Mapping

`TalkingHeadAvatar` expects a GLB rig with **ARKit** facial blendshapes and **Oculus Viseme** targets:

- **Mouth & Visemes**: `jawOpen`, `viseme_aa`, `viseme_O`, `viseme_U`, `viseme_E`, `viseme_I`, `viseme_SS`, `viseme_FF`, `viseme_PP`, `mouthFunnel`, `mouthSmileLeft/Right`, `mouthFrownLeft/Right`, `mouthStretchLeft/Right`, `mouthUpperUpLeft/Right`, `mouthLowerDownLeft/Right`, `mouthPressLeft/Right`
- **Eyes & Brows**: `eyeBlinkLeft/Right`, `eyeSquintLeft/Right`, `eyeWideLeft/Right`, `eyesRotateX/Y`, `browInnerUp`, `browOuterUpLeft/Right`, `browDownLeft/Right`
- **Posture & Breathing**: `chestInhale`, `headRotateX/Y/Z`, `bodyRotateX`

All morph targets are clamped to safe anatomical bounds (`[0, 1]` for facial/mouth morphs, `[-0.5, 0.5]` for rotations) and released (`realtime = null`) when idle/silent so TalkingHead's underlying state never locks.

## QA & Calibration Bench

Open `/dev/avatar-qa` in development (`src/app/dev/avatar-qa/page.tsx`) to run:
- **Phoneme Sweep**: `aa → O → U → E → I → SS → FF → PP` + zero-jitter mouth closure check
- **Interrupt Stress**: rapid `grimace`/`wince`/`nod`/`shake_head` vs. speech crossfade tests
- **Emotion Stress**: rapid mood & intensity transitions with live viseme telemetry
