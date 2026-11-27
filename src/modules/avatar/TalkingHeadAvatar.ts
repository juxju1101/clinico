import { TalkingHead } from '@met4citizen/talkinghead';
import type {
  AvatarConfig,
  AvatarController,
  AvatarGesture,
  AvatarMood,
  EmotionEvent,
} from './types';

/**
 * AvatarController implemented with TalkingHead (three.js).
 *
 * Lip-sync: the OpenAI Realtime API gives us audio but no word timings or visemes,
 * so we analyse the audio ourselves (loudness + rough spectrum) every frame and
 * drive the mouth blendshapes directly. Looks convincing at demo distance and
 * adds zero latency.
 */
export class TalkingHeadAvatar implements AvatarController {
  private head: TalkingHead | null = null;
  private readonly container: HTMLElement;

  // audio analysis
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private source: AudioNode | null = null;
  private readonly elementSources = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();
  private timeBuf: Float32Array<ArrayBuffer> | null = null;
  private freqBuf: Uint8Array<ArrayBuffer> | null = null;
  private raf = 0;
  private smoothed = 0;
  private silentFrames = 0;
  private mouthActive = false;

  private readonly registeredMoods = new Set<string>();

  constructor(container: HTMLElement) {
    this.container = container;
  }

  get level(): number {
    return this.smoothed;
  }

  async load(config: AvatarConfig, onProgress?: (pct: number) => void): Promise<void> {
    if (!this.head) {
      this.head = new TalkingHead(this.container, {
        ttsEndpoint: null, // we never use TalkingHead's own TTS
        lipsyncModules: [], // lip-sync is driven from audio, see tick()
        cameraView: config.cameraView ?? 'full',
        cameraRotateEnable: false,
        avatarIdleEyeContact: 0.5,
        avatarSpeakingEyeContact: 0.7,
        modelFPS: 30,
        // TalkingHead multiplies this by devicePixelRatio. Supersample lower-density displays.
        modelPixelRatio: Math.max(1, Math.min(1.5, 2 / window.devicePixelRatio)),
        lightAmbientIntensity: 2,
        lightDirectColor: 0x8899cc,
      });
      registerCustomExpressions(this.head);
    } else if (config.cameraView) {
      this.head.setView(config.cameraView);
    }

    this.registeredMoods.clear();
    await this.head.showAvatar(
      {
        url: config.url,
        body: config.body,
        avatarMood: 'neutral',
        lipsyncLang: 'en',
      },
      (ev: ProgressEvent) => {
        if (ev.lengthComputable && onProgress) onProgress(Math.round((ev.loaded / ev.total) * 100));
      },
    );
    this.setMood(config.mood ?? 'neutral');
  }

  setMood(mood: AvatarMood, intensity = 1): void {
    const head = this.head;
    if (!head) return;
    const bucket = Math.max(1, Math.min(4, Math.round(intensity * 4))); // 1..4
    if (bucket === 4) {
      head.setMood(mood);
      return;
    }
    // Weaker versions of a mood: same animations, facial baseline scaled down.
    const name = `${mood}__${bucket}`;
    if (!this.registeredMoods.has(name)) {
      const base = head.animMoods[mood];
      if (!base) return;
      const clone = deepClone(base);
      const f = bucket / 4;
      if (clone.baseline) {
        for (const k of Object.keys(clone.baseline)) clone.baseline[k] *= f;
      }
      head.animMoods[name] = clone;
      this.registeredMoods.add(name);
    }
    head.setMood(name);
  }

  playGesture(gesture: AvatarGesture, durationS?: number): void {
    if (!this.head) return;
    const name = GESTURE_TO_ANIM[gesture];
    // null = use the animation's natural length
    this.head.playGesture(name, durationS ?? null);
  }

  setView(view: NonNullable<AvatarConfig['cameraView']>): void {
    this.head?.setView(view);
  }

  applyEmotion(e: EmotionEvent): void {
    this.setMood(e.mood, e.intensity ?? 1);
    if (e.gesture) this.playGesture(e.gesture);
  }

  attachAudioStream(stream: MediaStream): void {
    const ctx = this.ensureAudio();
    this.detachSource();
    // Analyse only. Playback of the Realtime stream stays with the voice module's
    // <audio autoplay> element (Chrome needs that element for WebRTC audio to flow).
    this.source = ctx.createMediaStreamSource(stream);
    this.source.connect(this.analyser!);
    this.startLoop();
  }

  attachAudioElement(el: HTMLMediaElement): void {
    const ctx = this.ensureAudio();
    this.detachSource();
    // createMediaElementSource may only be called once per element.
    let src = this.elementSources.get(el);
    if (!src) {
      src = ctx.createMediaElementSource(el);
      this.elementSources.set(el, src);
    }
    src.connect(this.analyser!);
    src.connect(ctx.destination); // keep it audible
    this.source = src;
    this.startLoop();
  }

  detachAudio(): void {
    this.detachSource();
    this.releaseMouth();
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.smoothed = 0;
  }

  setMouthLevel(level: number): void {
    if (!this.head) return;
    const target = clamp(level, 0, 1);
    const k = target > this.smoothed ? 0.55 : 0.25;
    this.smoothed += (target - this.smoothed) * k;
    const open = this.smoothed;

    if (open < 0.04) {
      if (++this.silentFrames > 12) this.releaseMouth();
      return;
    }
    this.silentFrames = 0;

    const t = performance.now();
    const wobble = 0.88 + 0.12 * Math.sin(t / 70);
    const round = 0.25 + 0.2 * Math.sin(t / 190);
    const spread = 0.2 + 0.15 * Math.cos(t / 150);

    this.setMouth({
      jawOpen: open * 0.35,
      viseme_aa: open * (1 - round * 0.5) * 0.85 * wobble,
      viseme_O: open * round * 0.65,
      viseme_U: open * round * 0.25,
      viseme_E: open * spread * 0.45,
      viseme_I: open * spread * 0.25,
      viseme_SS: 0,
      viseme_FF: 0,
    });
  }

  dispose(): void {
    this.detachAudio();
    this.head?.dispose();
    this.head = null;
    void this.ctx?.close();
    this.ctx = null;
  }

  // ---------------------------------------------------------------- internals

  private ensureAudio(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.analyser.smoothingTimeConstant = 0.3;
      this.timeBuf = new Float32Array(this.analyser.fftSize);
      this.freqBuf = new Uint8Array(this.analyser.frequencyBinCount);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  private detachSource(): void {
    try {
      this.source?.disconnect();
    } catch {
      /* already disconnected */
    }
    this.source = null;
  }

  private startLoop(): void {
    if (this.raf) return;
    const loop = () => {
      this.tick();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private tick(): void {
    const head = this.head;
    const an = this.analyser;
    if (!head || !an || !this.timeBuf || !this.freqBuf || !this.ctx) return;

    // 1) loudness -> how far the mouth opens
    an.getFloatTimeDomainData(this.timeBuf);
    let sum = 0;
    for (let i = 0; i < this.timeBuf.length; i++) sum += this.timeBuf[i] * this.timeBuf[i];
    const rms = Math.sqrt(sum / this.timeBuf.length);
    const db = 20 * Math.log10(rms + 1e-8);
    const target = clamp((db + 52) / 30, 0, 1); // ~-52 dB = closed, ~-22 dB = fully open
    const k = target > this.smoothed ? 0.55 : 0.25; // fast attack, slower release
    this.smoothed += (target - this.smoothed) * k;
    const open = this.smoothed;

    if (open < 0.04) {
      if (++this.silentFrames > 12) this.releaseMouth(); // hand the face back to idle anims
      return;
    }
    this.silentFrames = 0;

    // 2) rough spectrum -> mouth shape
    an.getByteFrequencyData(this.freqBuf);
    const hz = this.ctx.sampleRate / an.fftSize;
    const low = band(this.freqBuf, hz, 100, 600);
    const mid = band(this.freqBuf, hz, 600, 2500);
    const high = band(this.freqBuf, hz, 3500, 8000);
    const total = low + mid + high + 1e-6;
    const round = clamp(((low / total) - 0.45) * 3, 0, 1); // dark vowels: o, u
    const spread = clamp(((mid / total) - 0.35) * 3, 0, 1); // bright vowels: e, i
    const hiss = clamp(((high / total) - 0.15) * 4, 0, 1); // s, f, sh

    const wobble = 0.9 + 0.1 * Math.sin(performance.now() / 70);
    this.setMouth({
      jawOpen: open * 0.3,
      viseme_aa: open * (1 - round) * (1 - hiss) * 0.85 * wobble,
      viseme_O: open * round * 0.8,
      viseme_U: open * round * 0.3,
      viseme_E: open * spread * 0.5,
      viseme_I: open * spread * 0.3,
      viseme_SS: open * hiss * 0.7,
      viseme_FF: open * hiss * 0.25,
    });
  }

  private setMouth(values: Record<string, number>): void {
    const mt = this.head!.mtAvatar;
    for (const [name, v] of Object.entries(values)) {
      const t = mt[name];
      if (!t) continue;
      t.realtime = v;
      t.needsUpdate = true;
    }
    this.mouthActive = true;
  }

  private releaseMouth(): void {
    if (!this.mouthActive || !this.head) return;
    for (const name of MOUTH_TARGETS) {
      const t = this.head.mtAvatar[name];
      if (!t) continue;
      t.realtime = null;
      t.needsUpdate = true;
    }
    this.mouthActive = false;
  }
}

// ---------------------------------------------------------------- helpers

const MOUTH_TARGETS = [
  'jawOpen',
  'viseme_aa',
  'viseme_O',
  'viseme_U',
  'viseme_E',
  'viseme_I',
  'viseme_SS',
  'viseme_FF',
];

const GESTURE_TO_ANIM: Record<AvatarGesture, string> = {
  nod: 'yes',
  shake_head: 'no',
  shrug: '🤷',
  grimace: '😬',
  wince: 'vip_wince',
  cough: 'vip_cough',
  sigh: 'vip_sigh',
  look_away: 'vip_look_away',
  wave: '👋',
};

const UNSUITABLE_POSES: Record<string, string> = {
  oneknee: 'side',
  kneel: 'straight',
  bend: 'side',
  back: 'straight',
  turn: 'side',
};

function keepPatientStanding(node: unknown): void {
  if (Array.isArray(node)) {
    node.forEach(keepPatientStanding);
    return;
  }
  if (!node || typeof node !== 'object') return;
  const obj = node as Record<string, unknown>;
  const vs = obj.vs as Record<string, unknown> | undefined;
  if (vs && Array.isArray(vs.pose)) {
    vs.pose = vs.pose.map((p) => (typeof p === 'string' && UNSUITABLE_POSES[p]) || p);
  }
  for (const v of Object.values(obj)) if (typeof v === 'object') keepPatientStanding(v);
}

/** Deep copy that keeps functions (TalkingHead mood templates contain some). */
function deepClone<T>(v: T): T {
  if (Array.isArray(v)) return v.map((x) => deepClone(x)) as T;
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) out[k] = deepClone(x);
    return out as T;
  }
  return v;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function band(buf: Uint8Array, hzPerBin: number, from: number, to: number): number {
  const a = Math.max(0, Math.floor(from / hzPerBin));
  const b = Math.min(buf.length - 1, Math.ceil(to / hzPerBin));
  let s = 0;
  for (let i = a; i <= b; i++) s += buf[i];
  return s / Math.max(1, b - a + 1);
}

/** Patient-specific moods and short facial/body animations on top of TalkingHead's defaults. */
function registerCustomExpressions(head: TalkingHead): void {
  const moods = head.animMoods;

  // A patient in a consultation shouldn't kneel, bend over or turn their back.
  // TalkingHead's idle animations randomly do that in some moods, so swap those poses out.
  for (const mood of Object.values(moods)) keepPatientStanding(mood);

  moods.pain = {
    ...deepClone(moods.sad),
    baseline: {
      browInnerUp: 0.6,
      browDownLeft: 0.35,
      browDownRight: 0.35,
      eyeSquintLeft: 0.5,
      eyeSquintRight: 0.5,
      mouthFrownLeft: 0.35,
      mouthFrownRight: 0.35,
      mouthPressLeft: 0.3,
      mouthPressRight: 0.3,
      noseSneerLeft: 0.15,
      noseSneerRight: 0.15,
    },
  };

  moods.anxious = {
    ...deepClone(moods.fear),
    baseline: {
      browInnerUp: 0.55,
      browOuterUpLeft: 0.2,
      browOuterUpRight: 0.2,
      eyeWideLeft: 0.2,
      eyeWideRight: 0.2,
      mouthStretchLeft: 0.15,
      mouthStretchRight: 0.15,
      mouthPressLeft: 0.2,
      mouthPressRight: 0.2,
    },
  };

  moods.tired = {
    ...deepClone(moods.sad),
    baseline: {
      eyeBlinkLeft: 0.35,
      eyeBlinkRight: 0.35,
      browInnerUp: 0.2,
      mouthFrownLeft: 0.15,
      mouthFrownRight: 0.15,
      eyesLookDown: 0.15,
    },
  };

  const em = head.animEmojis;

  em.vip_wince = {
    dt: [120, 1300],
    rescale: [0, 1],
    vs: {
      browDownLeft: [1],
      browDownRight: [1],
      eyeSquintLeft: [1],
      eyeSquintRight: [1],
      eyeBlinkLeft: [0.6],
      eyeBlinkRight: [0.6],
      noseSneerLeft: [0.6],
      noseSneerRight: [0.6],
      mouthStretchLeft: [0.8],
      mouthStretchRight: [0.8],
      mouthUpperUpLeft: [0.5],
      mouthUpperUpRight: [0.5],
      bodyRotateX: [0.12],
      headRotateX: [0.12],
    },
  };

  em.vip_cough = {
    dt: [120, 160, 120, 160, 120, 500],
    vs: {
      jawOpen: [0.45, 0.05, 0.45, 0.05, 0.35, 0],
      mouthFunnel: [0.3, 0, 0.3, 0, 0.25, 0],
      eyeBlinkLeft: [0.8, 0.6, 0.8, 0.6, 0.8, 0],
      eyeBlinkRight: [0.8, 0.6, 0.8, 0.6, 0.8, 0],
      browDownLeft: [0.6, 0.6, 0.6, 0.6, 0.6, 0],
      browDownRight: [0.6, 0.6, 0.6, 0.6, 0.6, 0],
      headRotateX: [0.18, 0.05, 0.18, 0.05, 0.15, 0],
      bodyRotateX: [0.1, 0.04, 0.1, 0.04, 0.08, 0],
    },
  };

  em.vip_sigh = {
    dt: [700, 900, 700],
    vs: {
      chestInhale: [0.8, 0.2, 0],
      browInnerUp: [0.3, 0.5, 0],
      eyeBlinkLeft: [0, 0.5, 0],
      eyeBlinkRight: [0, 0.5, 0],
      mouthFunnel: [0, 0.25, 0],
      headRotateX: [-0.05, 0.12, 0],
    },
  };

  em.vip_look_away = {
    dt: [300, 1600, 400],
    vs: {
      eyesRotateY: [-0.6, -0.6, 0],
      eyesRotateX: [0.3, 0.3, 0],
      headRotateY: [-0.2, -0.2, 0],
      mouthPressLeft: [0.3, 0.3, 0],
      mouthPressRight: [0.3, 0.3, 0],
    },
  };
}
