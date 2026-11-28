// Public contract of the avatar module.
// The rest of the app (session screen, voice module) only talks to this interface,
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

export interface AvatarConfig {
  /** URL of a GLB with ARKit + Oculus viseme blendshapes (Ready Player Me style). */
  url: string;
  body: 'M' | 'F';
  /** Starting mood for this patient. */
  mood?: AvatarMood;
  cameraView?: 'full' | 'mid' | 'upper' | 'head';
}

/** Event shape the voice module emits (e.g. from a `set_emotion` tool call). */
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

export interface AvatarController {
  load(config: AvatarConfig, onProgress?: (pct: number) => void): Promise<void>;
  setMood(mood: AvatarMood, intensity?: number): void;
  playGesture(gesture: AvatarGesture, durationS?: number): void;
  setView(view: NonNullable<AvatarConfig['cameraView']>): void;
  /** Lip-sync to a live stream, e.g. the remote audio track of the OpenAI Realtime WebRTC connection. */
  attachAudioStream(stream: MediaStream): void;
  /** Lip-sync to an <audio>/<video> element (used by the lab for test files). Plays the sound too. */
  attachAudioElement(el: HTMLMediaElement): void;
  /** Drive mouth openness directly from an external 0..1 RMS amplitude (e.g. from useVoiceSession). */
  setMouthLevel(level: number): void;
  /** Drive smooth multi-viseme co-articulation from 3-band speech spectrum + optional transcript cue. */
  setAudioBands(bands: LipSyncBands, cueText?: string): void;
  detachAudio(): void;
  /** Convenience: apply an EmotionEvent coming from the event bus. */
  applyEmotion(e: EmotionEvent): void;
  /** Current mouth-open level 0..1 (for debugging / UI meters). */
  readonly level: number;
  dispose(): void;
}
