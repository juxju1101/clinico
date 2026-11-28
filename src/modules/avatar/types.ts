// Public contract of the avatar module.
// The rest of the app (session screen, voice module, dev QA) only talks to this interface,
// so the TalkingHead implementation can be swapped without touching anything else.

export type AvatarMood =
  | 'neutral'
  | 'happy'
  | 'sad'
  | 'angry'
  | 'fear'
  | 'disgust'
  // custom moods for patients
  | 'pain'
  | 'anxious'
  | 'tired';

export type AvatarGesture =
  | 'nod'
  | 'shake_head'
  | 'shrug'
  | 'grimace' // short pain flash
  | 'wince' // stronger pain, body flinches
  | 'cough'
  | 'sigh'
  | 'look_away' // avoids eye contact (embarrassed / downplaying)
  | 'wave';

export type AvatarCameraView = 'full' | 'mid' | 'upper' | 'head';

export interface PersonaPresentation {
  sex?: 'M' | 'F';
  age?: number;
}

export interface AvatarIdleProfile {
  /** 0..1 tension/difficulty scalar (values > 1 up to 10 are normalized to 0..1). */
  difficultyIntensity?: number;
  /** Optional patient age in years, subtly modulating idle breathing/sway cadence. */
  age?: number;
}

export interface AvatarConfig {
  /** URL of a GLB with ARKit + Oculus viseme blendshapes (Ready Player Me style). */
  url: string;
  body: 'M' | 'F';
  /** Starting mood for this patient. */
  mood?: AvatarMood;
  cameraView?: AvatarCameraView;
}

/** Event shape emitted when emotion state changes. */
export interface EmotionEvent {
  type: 'emotion';
  mood: AvatarMood;
  /** 0..1, how strongly the mood shows on the face. */
  intensity?: number;
  gesture?: AvatarGesture;
}

export interface LipSyncBands {
  /** Overall RMS amplitude (0..1) */
  rms: number;
  /** Low-frequency vowel energy, 100–600 Hz (0..1) */
  low: number;
  /** Mid-frequency formant energy, 600–2500 Hz (0..1) */
  mid: number;
  /** High-frequency sibilant/fricative energy, 3000–8000 Hz (0..1) */
  high: number;
}

/**
 * Generic, domain-agnostic reactive inputs for driving the avatar headlessly
 * via `useAvatarController` or `<AvatarStage />`.
 */
export interface AvatarInputState {
  audioBands?: LipSyncBands | null;
  isSpeaking?: boolean;
  emotion?: AvatarMood | (string & {});
  emotionIntensity?: number;
  difficultyIntensity?: number;
  personaPresentation?: PersonaPresentation;
  cueText?: string;
}

export type AvatarLoadState = 'idle' | 'loading' | 'ready' | 'error';

export interface AvatarTelemetrySnapshot {
  loadState: AvatarLoadState;
  progress: number;
  error: string | null;
  mood: AvatarMood;
  moodIntensity: number;
  isSpeaking: boolean;
  mouthLevel: number;
  activeGesture: string | null;
  visemes: Record<string, number>;
}

export interface AvatarController {
  load(config: AvatarConfig, onProgress?: (pct: number) => void): Promise<void>;
  setMood(mood: AvatarMood, intensity?: number): void;
  playGesture(gesture: AvatarGesture, durationS?: number): void;
  setView(view: AvatarCameraView): void;
  /** Lip-sync to a live stream, e.g. the remote audio track of the WebRTC connection. */
  attachAudioStream(stream: MediaStream): void;
  /** Lip-sync to an <audio>/<video> element (used by the lab for test files). Plays the sound too. */
  attachAudioElement(el: HTMLMediaElement): void;
  /** Drive mouth openness directly from an external 0..1 RMS amplitude. */
  setMouthLevel(level: number): void;
  /** Drive smooth multi-viseme co-articulation from 3-band speech spectrum + optional transcript cue. */
  setAudioBands(bands: LipSyncBands, cueText?: string): void;
  detachAudio(): void;
  /** Convenience: apply an EmotionEvent coming from an event bus. */
  applyEmotion(e: EmotionEvent): void;
  /** Optional idle modulation hook for tension/difficulty and age presentation. */
  setIdleProfile?(profile: AvatarIdleProfile): void;
  /** Optional live snapshot of visemes and gesture state for QA/telemetry. */
  getTelemetrySnapshot?(): Pick<AvatarTelemetrySnapshot, 'isSpeaking' | 'activeGesture' | 'visemes'>;
  /** Current mouth-open level 0..1 (for debugging / UI meters). */
  readonly level: number;
  dispose(): void;
}

export const ZERO_LIP_SYNC_BANDS: LipSyncBands = {
  rms: 0,
  low: 0,
  mid: 0,
  high: 0,
};

const AVATAR_MOOD_SET = new Set<string>([
  'neutral',
  'happy',
  'sad',
  'angry',
  'fear',
  'disgust',
  'pain',
  'anxious',
  'tired',
]);

const EMOTION_ALIAS_MAP: Record<string, AvatarMood> = {
  calm: 'neutral',
  cooperative: 'neutral',
  confused: 'neutral',
  in_pain: 'pain',
  defensive: 'angry',
  distressed: 'anxious',
  relieved: 'happy',
  worried: 'anxious',
  fearful: 'fear',
  exhausted: 'tired',
};

/**
 * Normalizes any generic emotion string into a supported `AvatarMood`
 * without coupling to external domain enums.
 */
export function normalizeAvatarMood(emotion?: string | null): AvatarMood {
  if (!emotion) return 'neutral';
  const key = emotion.trim().toLowerCase();
  if (AVATAR_MOOD_SET.has(key)) return key as AvatarMood;
  return EMOTION_ALIAS_MAP[key] ?? 'neutral';
}

/**
 * Normalizes a difficulty/tension scalar into 0..1.
 * Accepts either 0..1 normalized values or 1..10 scales.
 */
export function normalizeDifficultyIntensity(value?: number): number {
  if (value === undefined || !Number.isFinite(value)) return 0;
  if (value > 1) return Math.min(1, Math.max(0, (value - 1) / 9));
  return Math.min(1, Math.max(0, value));
}
