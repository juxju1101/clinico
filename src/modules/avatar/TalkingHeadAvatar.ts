import { TalkingHead } from '@met4citizen/talkinghead';
import { LUKAS_AVATAR_URL, styleLukas } from './lukas';
import {
  normalizeDifficultyIntensity,
  type AvatarConfig,
  type AvatarController,
  type AvatarGesture,
  type AvatarIdleProfile,
  type AvatarMood,
  type EmotionEvent,
  type LipSyncBands,
} from './types';

/**
 * AvatarController implemented with TalkingHead (three.js).
 *
 * Features:
 * - Zero-latency 3-band spectral + transcript-cue multi-viseme lip-sync
 * - Automatic decay tail & hysteresis for zero-jitter mouth closure
 * - Lifelike idle engine: randomized blink cadence (with double-blinks),
 *   organic breathing, subtle head micro-sway, and smooth gaze micro-saccades
 * - Seamless crossfades between speech visemes and facial/head gestures
 * - Strict morph-target clamping and full WebGL/timer cleanup on dispose()
 */
export class TalkingHeadAvatar implements AvatarController {
  private head: TalkingHead | null = null;
  private readonly container: HTMLElement;
  private disposed = false;

  // audio analysis
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private source: AudioNode | null = null;
  private readonly elementSources = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();
  private timeBuf: Float32Array<ArrayBuffer> | null = null;
  private freqBuf: Uint8Array<ArrayBuffer> | null = null;
  private raf = 0;
  private idleRaf = 0;
  private lastIdleTickMs = 0;
  private lastExternalBandMs = 0;

  private smoothed = 0;
  private smoothLow = 0;
  private smoothMid = 0;
  private smoothHigh = 0;
  private silentFrames = 0;
  private mouthActive = false;
  private speechMotionActive = false;
  private isSpeaking = false;

  // gesture <-> speech arbitration state
  private activeFacialGesture: {
    animName: string;
    targets: readonly string[];
    timerId: ReturnType<typeof setTimeout> | null;
  } | null = null;
  private pendingFacialGesture: {
    gesture: AvatarGesture;
    durationS?: number;
    queuedAt: number;
  } | null = null;
  private gestureFadeOut: {
    startedAt: number;
    durationMs: number;
    from: Record<string, number>;
    targets: readonly string[];
    rafId: number;
  } | null = null;
  private activeHeadGestureUntilMs = 0;
  private activeGazeGestureUntilMs = 0;

  // per-viseme co-articulation state
  private readonly visemeState: Record<MouthTarget, number> = {
    jawOpen: 0,
    viseme_aa: 0,
    viseme_O: 0,
    viseme_U: 0,
    viseme_E: 0,
    viseme_I: 0,
    viseme_SS: 0,
    viseme_FF: 0,
    viseme_PP: 0,
  };

  // subtle micro-head/brow prosody state during speech
  private smoothBrowLift = 0;
  private smoothHeadPitch = 0;
  private smoothHeadYaw = 0;

  // lifelike idle state (blinking, breathing, micro-sway, gaze)
  private difficultyTension = 0;
  private personaAge = 38;
  private nextBlinkAtMs = 0;
  private blinkStartedAtMs = 0;
  private blinkDurationMs = 240;
  private doubleBlinkPending = false;
  private blinkOwned = false;
  private idleHeadOwned = false;
  private breathOwned = false;
  private gazeOwned = false;
  private isLukas = false;
  private gazeTargetX = 0;
  private gazeTargetY = 0;
  private gazeCurrentX = 0;
  private gazeCurrentY = 0;
  private nextGazeShiftAtMs = 0;

  // optional streaming transcript phoneme cue state
  private lastCueText = '';
  private cueTimestampMs = 0;
  private cueBias: PhonemeCueBias = ZERO_CUE_BIAS;

  private readonly registeredMoods = new Set<string>();
  private currentMood: AvatarMood | null = null;
  private activeMoodName = 'neutral';

  constructor(container: HTMLElement) {
    this.container = container;
  }

  get level(): number {
    return this.smoothed;
  }

  async load(config: AvatarConfig, onProgress?: (pct: number) => void): Promise<void> {
    if (this.disposed) return;

    this.clearActiveFacialGestureTimer();
    this.activeFacialGesture = null;
    this.pendingFacialGesture = null;
    this.clearGestureFadeOut(false);
    this.activeHeadGestureUntilMs = 0;
    this.activeGazeGestureUntilMs = 0;
    this.resetLipSyncState();

    if (!this.head) {
      this.head = new TalkingHead(this.container, {
        ttsEndpoint: null, // we never use TalkingHead's own TTS
        lipsyncModules: [], // lip-sync is driven from audio, see tick()
        cameraView: config.cameraView ?? 'full',
        cameraRotateEnable: false,
        avatarIdleEyeContact: 0.55,
        avatarSpeakingEyeContact: 0.78,
        modelFPS: 30,
        // TalkingHead multiplies this by devicePixelRatio. Supersample lower-density displays.
        modelPixelRatio: Math.max(1, Math.min(1.5, 2 / (window.devicePixelRatio || 1))),
        lightAmbientIntensity: 2,
        lightDirectColor: 0x8899cc,
      });
      registerCustomExpressions(this.head);
    }

    const isLukas = config.url === LUKAS_AVATAR_URL;
    this.head.setLighting(isLukas ? {
      lightAmbientColor: 0xe9efff,
      lightAmbientIntensity: 0.85,
      lightDirectColor: 0xffeee2,
      lightDirectIntensity: 7,
      lightDirectPhi: 0.75,
      lightDirectTheta: -0.55,
    } : {
      lightAmbientColor: 0xffffff,
      lightAmbientIntensity: 2,
      lightDirectColor: 0x8899cc,
      lightDirectIntensity: 30,
      lightDirectPhi: 1,
      lightDirectTheta: 2,
    });

    this.registeredMoods.clear();
    await this.head.showAvatar(
      {
        url: config.url,
        body: config.body,
        avatarMood: 'neutral',
        lipsyncLang: 'en',
        ...(isLukas ? { baseline: { headRotateX: -0.15 } } : {}),
      },
      (ev: ProgressEvent) => {
        if (!this.disposed && ev.lengthComputable && onProgress) {
          onProgress(Math.round((ev.loaded / ev.total) * 100));
        }
      },
      isLukas ? ({ scene }) => styleLukas(scene) : undefined,
    );

    if (this.disposed) return;
    this.isLukas = isLukas;
    // Re-apply camera framing after showAvatar() so avatarHeight is computed for the loaded rig.
    if (config.cameraView) {
      this.head.setView(config.cameraView);
    }
    this.currentMood = null;
    this.setMood(config.mood ?? 'neutral');
    this.scheduleNextBlink(performance.now());
    this.scheduleNextGazeShift(performance.now());
    this.startIdleLoop();
  }

  setMood(mood: AvatarMood, intensity = 1): void {
    const head = this.head;
    if (!head || this.disposed || !head.animMoods[mood]) return;
    const safeIntensity = clamp(Number.isFinite(intensity) ? intensity : 1, 0, 1);
    const bucket = Math.max(1, Math.min(4, Math.round(safeIntensity * 4))); // 1..4
    // Weaker versions of a mood: same animations, facial baseline scaled down.
    const name = bucket === 4 ? mood : `${mood}__${bucket}`;
    if (bucket < 4 && !this.registeredMoods.has(name)) {
      const base = head.animMoods[mood];
      if (!base) return;
      const clone = deepClone(base);
      const f = bucket / 4;
      if (clone.baseline) {
        for (const k of Object.keys(clone.baseline)) {
          clone.baseline[k] = clampMorph(k, clone.baseline[k] * f);
        }
      }
      head.animMoods[name] = clone;
      this.registeredMoods.add(name);
    }
    head.setMood(name);
    this.activeMoodName = name;
    if (mood === 'tired' && this.currentMood !== 'tired' && !this.isSpeaking) {
      this.startFacialGesture('vip_yawn');
    }
    this.currentMood = mood;
  }

  setIdleProfile(profile: AvatarIdleProfile): void {
    if (this.disposed) return;
    if (profile.difficultyIntensity !== undefined) {
      this.difficultyTension = normalizeDifficultyIntensity(profile.difficultyIntensity);
    }
    if (profile.age !== undefined && Number.isFinite(profile.age)) {
      this.personaAge = clamp(profile.age, 18, 95);
    }
  }

  playGesture(gesture: AvatarGesture, durationS?: number): void {
    if (!this.head || this.disposed) return;
    const name = GESTURE_TO_ANIM[gesture];
    const now = performance.now();

    if (MOUTH_BLOCKING_GESTURES.has(gesture)) {
      if (this.isSpeaking) {
        // Queue the latest mouth-blocking gesture until speech ends.
        this.pendingFacialGesture = { gesture, durationS, queuedAt: now };
        return;
      }
      this.startFacialGesture(name, durationS);
      return;
    }

    // Head/gaze gestures need realtime head/eye targets yielded so TalkingHead can animate them.
    const animDef = this.head.animEmojis[name];
    const naturalMs = animDef ? animDef.dt.reduce((sum, d) => sum + d, 0) : 1400;
    const gestureMs =
      durationS !== undefined && Number.isFinite(durationS)
        ? Math.max(200, durationS * 1000)
        : naturalMs;

    if (gesture === 'nod' || gesture === 'shake_head' || gesture === 'look_away') {
      this.activeHeadGestureUntilMs = now + gestureMs + 80;
      this.releaseHeadMotion();
    }
    if (gesture === 'look_away') {
      this.activeGazeGestureUntilMs = now + gestureMs + 80;
      this.releaseGaze();
    }

    this.head.playGesture(name, durationS ?? null);
  }

  setView(view: NonNullable<AvatarConfig['cameraView']>): void {
    if (this.disposed) return;
    this.head?.setView(view);
  }

  applyEmotion(e: EmotionEvent): void {
    if (this.disposed) return;
    this.setMood(e.mood, e.intensity ?? 1);
    if (e.gesture) this.playGesture(e.gesture);
  }

  attachAudioStream(stream: MediaStream): void {
    if (this.disposed) return;
    const ctx = this.ensureAudio();
    this.detachSource();
    // Analyse only. Playback of the Realtime stream stays with the voice module's
    // <audio autoplay> element (Chrome needs that element for WebRTC audio to flow).
    this.source = ctx.createMediaStreamSource(stream);
    this.source.connect(this.analyser!);
    this.startLoop();
  }

  attachAudioElement(el: HTMLMediaElement): void {
    if (this.disposed) return;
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
    this.resetLipSyncState();
    this.handleSpeechEnded(performance.now());
  }

  setMouthLevel(level: number): void {
    if (this.disposed) return;
    const clamped = clamp(Number.isFinite(level) ? level : 0, 0, 1);
    const t = performance.now();
    // Synthesize gentle organic spectral balance when only scalar RMS is provided.
    const low = clamped * (0.45 + 0.25 * Math.sin(t / 190));
    const mid = clamped * (0.4 + 0.25 * Math.cos(t / 145));
    const high = clamped * (0.12 + 0.1 * Math.max(0, Math.sin(t / 110)));
    this.setAudioBands({ rms: clamped, low, mid, high });
  }

  setAudioBands(bands: LipSyncBands, cueText?: string): void {
    if (!this.head || this.disposed) return;
    const now = performance.now();
    this.lastExternalBandMs = now;
    this.updateTranscriptCue(cueText, now);
    this.applyVisemeBands(bands, now);
  }

  getTelemetrySnapshot(): {
    isSpeaking: boolean;
    activeGesture: string | null;
    visemes: Record<string, number>;
  } {
    return {
      isSpeaking: this.isSpeaking,
      activeGesture: this.activeFacialGesture?.animName ?? null,
      visemes: { ...this.visemeState },
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    cancelAnimationFrame(this.idleRaf);
    this.idleRaf = 0;

    this.clearActiveFacialGestureTimer();
    this.activeFacialGesture = null;
    this.pendingFacialGesture = null;
    this.clearGestureFadeOut(false);

    this.detachAudio();
    this.releaseBlink();
    this.releaseBreathing();
    this.releaseGaze();
    this.releaseHeadMotion();

    this.head?.dispose();
    this.head = null;

    this.analyser = null;
    this.timeBuf = null;
    this.freqBuf = null;
    this.source = null;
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
    if (this.raf || this.disposed) return;
    const loop = () => {
      if (this.disposed) return;
      this.tick();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private startIdleLoop(): void {
    if (this.idleRaf || this.disposed) return;
    const loop = (now: number) => {
      if (this.disposed || !this.head) return;
      if (now - this.lastIdleTickMs >= 32) {
        this.lastIdleTickMs = now;
        this.tickIdle(now);
      }
      this.idleRaf = requestAnimationFrame(loop);
    };
    this.idleRaf = requestAnimationFrame(loop);
  }

  private tickIdle(now: number): void {
    const head = this.head;
    if (!head || this.disposed) return;

    // 0) External band decay tail: if setAudioBands() stopped arriving, smoothly close mouth.
    if (!this.raf && (this.mouthActive || this.speechMotionActive) && now - this.lastExternalBandMs > 55) {
      this.applyVisemeBands(ZERO_BANDS, now);
    }

    const baseline = head.animMoods[this.activeMoodName]?.baseline ?? {};
    const mt = head.mtAvatar;
    const activeAnim = this.activeFacialGesture?.animName ?? null;
    const ageFactor = clamp(1 - (this.personaAge - 35) / 140, 0.72, 1.15);

    // 1) Natural blinking cadence (suppressed when facial pain/cough/sigh/yawn owns eyelids)
    const blinkBlocked =
      activeAnim !== null && BLINK_BLOCKING_ANIMS.has(activeAnim);
    if (blinkBlocked) {
      if (this.blinkOwned) this.releaseBlink();
    } else {
      this.updateIdleBlink(now, mt, baseline);
    }

    // 2) Organic breathing (suppressed when sigh/yawn/cough owns chestInhale)
    const breathBlocked =
      activeAnim !== null && BREATH_BLOCKING_ANIMS.has(activeAnim);
    if (breathBlocked) {
      if (this.breathOwned) this.releaseBreathing();
    } else {
      const breathHz = (0.21 + this.difficultyTension * 0.1) * ageFactor;
      const breathPhase = (now / 1000) * breathHz * Math.PI * 2;
      const breathDepth = 0.08 + this.difficultyTension * 0.06;
      const breathVal = clamp(
        (baseline.chestInhale ?? 0) + (0.5 + 0.5 * Math.sin(breathPhase)) * breathDepth,
        0,
        1,
      );
      const chest = mt.chestInhale;
      if (chest) {
        chest.realtime = breathVal;
        chest.needsUpdate = true;
        this.breathOwned = true;
      }
    }

    // 3) Subtle head micro-sway when idle (yields to speech micro-motion & head gestures)
    const headBlocked =
      this.speechMotionActive ||
      now < this.activeHeadGestureUntilMs ||
      (activeAnim !== null && HEAD_BLOCKING_ANIMS.has(activeAnim));
    if (headBlocked) {
      if (this.idleHeadOwned) this.releaseHeadMotion();
    } else {
      const swayAmp = 0.016 * ageFactor * (1 + this.difficultyTension * 0.35);
      const pitch = Math.sin(now / 1750) * swayAmp * 0.75 + Math.sin(now / 920) * swayAmp * 0.25;
      const yaw = Math.sin(now / 2450) * swayAmp + Math.cos(now / 1380) * swayAmp * 0.3;
      const roll = Math.sin(now / 3100) * swayAmp * 0.45;

      setRealtimeTarget(mt.headRotateX, clamp((baseline.headRotateX ?? 0) + pitch, -0.45, 0.45));
      setRealtimeTarget(mt.headRotateY, clamp((baseline.headRotateY ?? 0) + yaw, -0.45, 0.45));
      setRealtimeTarget(mt.headRotateZ, clamp((baseline.headRotateZ ?? 0) + roll, -0.35, 0.35));
      this.idleHeadOwned = true;
    }

    // 4) Smooth gaze tracking & micro-saccades (yields to look_away)
    if (now < this.activeGazeGestureUntilMs) {
      if (this.gazeOwned) this.releaseGaze();
    } else {
      this.updateIdleGaze(now, mt, baseline);
    }
  }

  private updateIdleBlink(
    now: number,
    mt: TalkingHead['mtAvatar'],
    baseline: Record<string, number>,
  ): void {
    if (this.blinkStartedAtMs === 0 && now >= this.nextBlinkAtMs) {
      this.blinkStartedAtMs = now;
      this.blinkDurationMs = 210 + Math.random() * 65;
    }

    let blinkAmount = 0;
    if (this.blinkStartedAtMs > 0) {
      const elapsed = now - this.blinkStartedAtMs;
      if (elapsed >= this.blinkDurationMs) {
        this.blinkStartedAtMs = 0;
        if (this.doubleBlinkPending) {
          this.doubleBlinkPending = false;
          this.nextBlinkAtMs = now + 120 + Math.random() * 70;
        } else {
          this.scheduleNextBlink(now);
        }
      } else {
        const p = elapsed / this.blinkDurationMs;
        blinkAmount = Math.sin(Math.PI * clamp(p, 0, 1));
      }
    }

    const baseL = baseline.eyeBlinkLeft ?? 0;
    const baseR = baseline.eyeBlinkRight ?? 0;
    if (blinkAmount > 0.005 || this.blinkOwned) {
      setRealtimeTarget(mt.eyeBlinkLeft, clamp(Math.max(baseL, blinkAmount), 0, 1));
      setRealtimeTarget(mt.eyeBlinkRight, clamp(Math.max(baseR, blinkAmount), 0, 1));
      this.blinkOwned = blinkAmount > 0.005;
      if (!this.blinkOwned) {
        this.releaseBlink();
      }
    }
  }

  private scheduleNextBlink(now: number): void {
    const tensionScale = 1 - this.difficultyTension * 0.32;
    const baseInterval = (2400 + Math.random() * 3200) * tensionScale;
    this.nextBlinkAtMs = now + baseInterval;
    this.doubleBlinkPending = Math.random() < 0.16;
  }

  private updateIdleGaze(
    now: number,
    mt: TalkingHead['mtAvatar'],
    baseline: Record<string, number>,
  ): void {
    if (now >= this.nextGazeShiftAtMs) {
      this.scheduleNextGazeShift(now);
    }

    // Smooth exponential interpolation for zero-snap gaze shifts
    this.gazeCurrentX += (this.gazeTargetX - this.gazeCurrentX) * 0.09;
    this.gazeCurrentY += (this.gazeTargetY - this.gazeCurrentY) * 0.09;

    if (this.isLukas) {
      const pitch = clamp((baseline.eyesLookDown ?? 0) + this.gazeCurrentX - 0.06, -0.4, 0.4);
      const yaw = clamp((baseline.eyesRotateY ?? 0) + this.gazeCurrentY, -0.5, 0.5);
      setRealtimeTarget(mt.eyesLookDown, Math.max(0, pitch));
      setRealtimeTarget(mt.eyesLookUp, Math.max(0, -pitch));
      setRealtimeTarget(mt.eyeLookOutLeft, Math.max(0, yaw));
      setRealtimeTarget(mt.eyeLookInRight, Math.max(0, yaw));
      setRealtimeTarget(mt.eyeLookOutRight, Math.max(0, -yaw));
      setRealtimeTarget(mt.eyeLookInLeft, Math.max(0, -yaw));
      this.gazeOwned = true;
      return;
    }

    setRealtimeTarget(
      mt.eyesRotateX,
      clamp((baseline.eyesRotateX ?? 0) + this.gazeCurrentX, -0.4, 0.4),
    );
    setRealtimeTarget(
      mt.eyesRotateY,
      clamp((baseline.eyesRotateY ?? 0) + this.gazeCurrentY, -0.5, 0.5),
    );
    this.gazeOwned = true;
  }

  private scheduleNextGazeShift(now: number): void {
    const anxiousMood = this.currentMood === 'anxious' || this.currentMood === 'fear' || this.currentMood === 'tired';
    const aversion = clamp(this.difficultyTension * 0.45 + (anxiousMood ? 0.35 : 0), 0, 0.8);

    if (this.isSpeaking && Math.random() > aversion * 0.5) {
      // Focused eye contact with subtle micro-saccade while speaking
      this.gazeTargetX = (Math.random() - 0.5) * 0.05;
      this.gazeTargetY = (Math.random() - 0.5) * 0.06;
      this.nextGazeShiftAtMs = now + 1800 + Math.random() * 2200;
    } else if (Math.random() < 0.35 + aversion * 0.45) {
      // Natural brief glance away / downward thought
      this.gazeTargetX = 0.04 + Math.random() * 0.12;
      this.gazeTargetY = (Math.random() > 0.5 ? 1 : -1) * (0.12 + Math.random() * 0.18);
      this.nextGazeShiftAtMs = now + 1200 + Math.random() * 1800;
    } else {
      // Return to calm eye contact
      this.gazeTargetX = (Math.random() - 0.5) * 0.04;
      this.gazeTargetY = (Math.random() - 0.5) * 0.05;
      this.nextGazeShiftAtMs = now + 2200 + Math.random() * 2600;
    }
  }

  private tick(): void {
    const head = this.head;
    const an = this.analyser;
    if (!head || !an || !this.timeBuf || !this.freqBuf || !this.ctx || this.disposed) return;

    // 1) loudness -> overall speech envelope
    an.getFloatTimeDomainData(this.timeBuf);
    let sum = 0;
    for (let i = 0; i < this.timeBuf.length; i++) sum += this.timeBuf[i] * this.timeBuf[i];
    const rms = Math.sqrt(sum / this.timeBuf.length);
    const db = 20 * Math.log10(rms + 1e-8);
    const env = clamp((db + 52) / 30, 0, 1); // ~-52 dB = closed, ~-22 dB = fully open

    // 2) 3-band speech spectrum -> vowel / formant / sibilant energy
    an.getByteFrequencyData(this.freqBuf);
    const hz = this.ctx.sampleRate / an.fftSize;
    const low = clamp((band(this.freqBuf, hz, 100, 600) / 255 - 0.04) * 1.6, 0, 1);
    const mid = clamp((band(this.freqBuf, hz, 600, 2500) / 255 - 0.03) * 1.9, 0, 1);
    const high = clamp((band(this.freqBuf, hz, 3000, 8000) / 255 - 0.02) * 2.5, 0, 1);

    this.applyVisemeBands({ rms: env, low, mid, high }, performance.now());
  }

  private applyVisemeBands(bands: LipSyncBands, now: number): void {
    const head = this.head;
    if (!head || this.disposed) return;

    const safeRms = Number.isFinite(bands.rms) ? bands.rms : 0;
    const safeLow = Number.isFinite(bands.low) ? bands.low : 0;
    const safeMid = Number.isFinite(bands.mid) ? bands.mid : 0;
    const safeHigh = Number.isFinite(bands.high) ? bands.high : 0;

    // Noise-gate / deadzone on incoming bands so micro-noise never holds the jaw open.
    const gatedRms = gateAndRescale(safeRms, BAND_NOISE_FLOOR);
    const gatedLow = gatedRms === 0 ? 0 : gateAndRescale(safeLow, BAND_NOISE_FLOOR * 0.75);
    const gatedMid = gatedRms === 0 ? 0 : gateAndRescale(safeMid, BAND_NOISE_FLOOR * 0.75);
    const gatedHigh = gatedRms === 0 ? 0 : gateAndRescale(safeHigh, BAND_NOISE_FLOOR * 0.6);

    // Tuned asymmetric smoothing: fast attack (~0.52), snappy release (~0.38) for syllable dips.
    this.smoothed = smoothAsymmetric(this.smoothed, gatedRms, AUDIO_ATTACK, AUDIO_RELEASE);
    this.smoothLow = smoothAsymmetric(this.smoothLow, gatedLow, AUDIO_ATTACK, AUDIO_RELEASE);
    this.smoothMid = smoothAsymmetric(this.smoothMid, gatedMid, AUDIO_ATTACK, AUDIO_RELEASE);
    this.smoothHigh = smoothAsymmetric(this.smoothHigh, gatedHigh, AUDIO_ATTACK, AUDIO_RELEASE);

    if (gatedRms === 0 && this.smoothed < 0.015) this.smoothed = 0;
    if (gatedLow === 0 && this.smoothLow < 0.015) this.smoothLow = 0;
    if (gatedMid === 0 && this.smoothMid < 0.015) this.smoothMid = 0;
    if (gatedHigh === 0 && this.smoothHigh < 0.015) this.smoothHigh = 0;

    const open = this.smoothed;
    // Hysteresis threshold prevents jittery oscillation around the silence boundary.
    const isSilent = this.isSpeaking ? open < 0.022 : open < 0.036;

    let targets: Record<MouthTarget, number>;
    if (isSilent) {
      this.silentFrames++;
      targets = {
        jawOpen: 0,
        viseme_aa: 0,
        viseme_O: 0,
        viseme_U: 0,
        viseme_E: 0,
        viseme_I: 0,
        viseme_SS: 0,
        viseme_FF: 0,
        viseme_PP: 0,
      };
    } else {
      this.silentFrames = 0;
      this.handleSpeechStarted();

      const total = this.smoothLow + this.smoothMid + this.smoothHigh + 1e-5;
      const lowRatio = this.smoothLow / total;
      const midRatio = this.smoothMid / total;
      const highRatio = this.smoothHigh / total;

      // Subtle decaying phoneme bias from live transcript if available
      const cueAgeMs = now - this.cueTimestampMs;
      const cueWeight = cueAgeMs < 320 ? clamp(1 - cueAgeMs / 320, 0, 1) * 0.35 : 0;
      const cue = this.cueBias;

      // Co-articulation shaping from spectral bands + gentle organic modulation
      const organicDrift = 0.92 + 0.08 * Math.sin(now / 95);
      const round = clamp((lowRatio - 0.3) * 2.5 + cue.round * cueWeight, 0, 1);
      const spread = clamp((midRatio - 0.28) * 2.6 + cue.spread * cueWeight, 0, 1);
      const hiss = clamp((highRatio - 0.14) * 3.6 + cue.hiss * cueWeight, 0, 1);
      const bilabialDamp = 1 - cue.closed * cueWeight * 0.65;

      const visemeSS = clamp(open * (hiss * 0.7 + cue.hiss * cueWeight * 0.22), 0, 0.78);
      const visemeFF = clamp(open * (hiss * 0.28 + cue.hiss * cueWeight * 0.14), 0, 0.42);
      const visemePP = clamp(open * cue.closed * cueWeight * 0.85, 0, 0.72);

      // Damp mouth-opening visemes on bilabial/sibilant/labiodental consonants
      const consonantClose = clamp(visemePP * 0.9 + visemeSS * 0.5 + visemeFF * 0.6, 0, 0.9);
      let jawOpen = clamp(open * (0.3 + 0.14 * lowRatio) * (1 - hiss * 0.45) * bilabialDamp, 0, 0.48);
      let visemeAa = clamp(open * (0.78 - round * 0.48 - hiss * 0.55) * organicDrift * bilabialDamp, 0, 0.82);
      let visemeO = clamp(open * (round * 0.68 + cue.round * cueWeight * 0.22) * (1 - hiss * 0.45), 0, 0.76);

      // Normalize combined mouth-opening visemes (jawOpen + viseme_aa + viseme_O) to prevent additive jaw inflation
      const maxOpenSum = clamp(open * 0.95 * (1 - consonantClose * 0.85), 0, 0.95);
      const openSum = jawOpen + visemeAa + visemeO;
      if (openSum > maxOpenSum && openSum > 1e-5) {
        const scale = maxOpenSum / openSum;
        jawOpen *= scale;
        visemeAa *= scale;
        visemeO *= scale;
      }

      targets = {
        jawOpen,
        viseme_aa: visemeAa,
        viseme_O: visemeO,
        viseme_U: clamp(open * round * 0.32 * (1 - hiss * 0.45) * (1 - consonantClose * 0.6), 0, 0.48),
        viseme_E: clamp(open * (spread * 0.56 + cue.spread * cueWeight * 0.2) * (1 - round * 0.35) * (1 - consonantClose * 0.45), 0, 0.72),
        viseme_I: clamp(open * (spread * 0.34 + cue.spread * cueWeight * 0.16) * (1 - round * 0.35) * (1 - consonantClose * 0.45), 0, 0.56),
        viseme_SS: visemeSS,
        viseme_FF: visemeFF,
        viseme_PP: visemePP,
      };
    }

    // Second-stage per-viseme co-articulation smoothing: smooth vowels, fast closure on dips
    let maxActive = 0;
    for (const name of MOUTH_TARGETS) {
      const next = clamp(
        smoothAsymmetric(this.visemeState[name], targets[name], VISEME_ATTACK, VISEME_RELEASE),
        0,
        1,
      );
      this.visemeState[name] = next < 0.008 && targets[name] === 0 ? 0 : next;
      if (this.visemeState[name] > maxActive) maxActive = this.visemeState[name];
    }

    if (isSilent && maxActive < 0.01 && this.silentFrames > SILENT_RELEASE_FRAMES) {
      this.releaseMouth();
      this.handleSpeechEnded(now);
      return;
    }

    this.setMouth(this.visemeState);
    this.updateSpeechMicroMotion(open, this.smoothMid, now, isSilent);
  }

  private updateSpeechMicroMotion(
    open: number,
    midEnergy: number,
    now: number,
    isSilent: boolean,
  ): void {
    const head = this.head;
    if (!head || this.disposed) return;

    const targetBrow = isSilent ? 0 : clamp((open * 0.55 + midEnergy * 0.45) * 0.14, 0, 0.14);
    const targetPitch = isSilent ? 0 : Math.sin(now / 430) * 0.032 * open;
    const targetYaw = isSilent ? 0 : Math.sin(now / 710) * 0.028 * open;

    this.smoothBrowLift += (targetBrow - this.smoothBrowLift) * 0.1;
    this.smoothHeadPitch += (targetPitch - this.smoothHeadPitch) * 0.08;
    this.smoothHeadYaw += (targetYaw - this.smoothHeadYaw) * 0.08;

    const active =
      Math.abs(this.smoothBrowLift) > 0.003 ||
      Math.abs(this.smoothHeadPitch) > 0.002 ||
      Math.abs(this.smoothHeadYaw) > 0.002;

    if (!active) {
      if (this.speechMotionActive) this.releaseSpeechMotion();
      return;
    }

    const baseline = head.animMoods[this.activeMoodName]?.baseline ?? {};
    const mt = head.mtAvatar;
    const yieldHead = now < this.activeHeadGestureUntilMs;

    const motionValues: Partial<Record<SpeechMotionTarget, number>> = {
      browInnerUp: clamp((baseline.browInnerUp ?? 0) + this.smoothBrowLift, 0, 1),
      browOuterUpLeft: clamp((baseline.browOuterUpLeft ?? 0) + this.smoothBrowLift * 0.65, 0, 1),
      browOuterUpRight: clamp((baseline.browOuterUpRight ?? 0) + this.smoothBrowLift * 0.65, 0, 1),
    };

    if (!yieldHead) {
      motionValues.headRotateX = clamp((baseline.headRotateX ?? 0) + this.smoothHeadPitch, -0.45, 0.45);
      motionValues.headRotateY = clamp((baseline.headRotateY ?? 0) + this.smoothHeadYaw, -0.45, 0.45);
    }

    for (const [name, v] of Object.entries(motionValues)) {
      if (v === undefined) continue;
      setRealtimeTarget(mt[name], v);
    }
    this.speechMotionActive = true;
  }

  private updateTranscriptCue(cueText: string | undefined, now: number): void {
    if (!cueText || cueText === this.lastCueText) return;
    const tail = cueText.slice(-10).toLowerCase();
    this.lastCueText = cueText;
    this.cueTimestampMs = now;
    this.cueBias = extractPhonemeCueBias(tail);
  }

  private resetLipSyncState(): void {
    this.smoothed = 0;
    this.smoothLow = 0;
    this.smoothMid = 0;
    this.smoothHigh = 0;
    this.silentFrames = 0;
    this.smoothBrowLift = 0;
    this.smoothHeadPitch = 0;
    this.smoothHeadYaw = 0;
    this.lastCueText = '';
    this.cueTimestampMs = 0;
    this.cueBias = ZERO_CUE_BIAS;
    for (const name of MOUTH_TARGETS) {
      this.visemeState[name] = 0;
    }
  }

  private setMouth(values: Record<string, number>): void {
    const mt = this.head?.mtAvatar;
    if (!mt) return;
    for (const [name, v] of Object.entries(values)) {
      setRealtimeTarget(mt[name], clamp(v, 0, 1));
    }
    this.mouthActive = true;
  }

  private handleSpeechStarted(): void {
    if (this.isSpeaking) return;
    this.isSpeaking = true;
    this.scheduleNextGazeShift(performance.now());
    if (this.activeFacialGesture) {
      this.cancelActiveFacialGesture(GESTURE_INTERRUPT_FADE_MS);
    }
  }

  private handleSpeechEnded(now: number): void {
    if (!this.isSpeaking) return;
    this.isSpeaking = false;
    this.scheduleNextGazeShift(now);
    const pending = this.pendingFacialGesture;
    this.pendingFacialGesture = null;
    if (pending && now - pending.queuedAt < PENDING_GESTURE_MAX_AGE_MS) {
      this.startFacialGesture(GESTURE_TO_ANIM[pending.gesture], pending.durationS);
    }
  }

  private startFacialGesture(animName: string, durationS?: number): void {
    const head = this.head;
    if (!head || this.disposed) return;

    if (this.activeFacialGesture) {
      this.cancelActiveFacialGesture(80);
    }
    this.clearGestureFadeOut(false);

    head.playGesture(animName, durationS ?? null);

    const targets = FACIAL_ANIM_TARGETS[animName] ?? [];
    const animDef = head.animEmojis[animName];
    const naturalMs = animDef ? animDef.dt.reduce((sum, d) => sum + d, 0) : 1200;
    const durationMs =
      durationS !== undefined && Number.isFinite(durationS)
        ? Math.max(100, durationS * 1000)
        : naturalMs;

    const timerId = setTimeout(() => {
      this.finishFacialGesture(animName);
    }, durationMs + 50);

    this.activeFacialGesture = { animName, targets, timerId };
  }

  private finishFacialGesture(animName: string): void {
    if (this.disposed || this.activeFacialGesture?.animName !== animName || !this.head) return;
    const { targets } = this.activeFacialGesture;
    this.clearActiveFacialGestureTimer();
    this.activeFacialGesture = null;

    const mt = this.head.mtAvatar;
    for (const name of targets) {
      if (this.mouthActive && MOUTH_TARGET_SET.has(name)) continue;
      releaseRealtimeTarget(mt[name]);
    }
  }

  private cancelActiveFacialGesture(fadeMs = GESTURE_INTERRUPT_FADE_MS): void {
    if (this.disposed || !this.activeFacialGesture || !this.head) return;
    const { targets } = this.activeFacialGesture;
    this.clearActiveFacialGestureTimer();
    this.activeFacialGesture = null;
    this.head.stopGesture(fadeMs);

    const mt = this.head.mtAvatar;
    const from: Record<string, number> = {};
    const fadeTargets: string[] = [];
    for (const name of targets) {
      // Mouth targets are immediately driven by speech lip-sync.
      if (MOUTH_TARGET_SET.has(name)) continue;
      const t = mt[name];
      if (!t) continue;
      from[name] = clampMorph(name, t.value ?? 0);
      fadeTargets.push(name);
    }

    if (fadeTargets.length === 0) return;

    this.clearGestureFadeOut(false);
    const startedAt = performance.now();
    const step = () => {
      if (this.disposed || !this.head || !this.gestureFadeOut) return;
      const elapsed = performance.now() - this.gestureFadeOut.startedAt;
      const progress = clamp(elapsed / this.gestureFadeOut.durationMs, 0, 1);
      const baseline = this.head.animMoods[this.activeMoodName]?.baseline ?? {};
      const avatarMt = this.head.mtAvatar;

      for (const name of this.gestureFadeOut.targets) {
        const t = avatarMt[name];
        if (!t) continue;
        if (progress >= 1) {
          releaseRealtimeTarget(t);
        } else {
          const startVal = this.gestureFadeOut.from[name] ?? 0;
          const endVal = baseline[name] ?? 0;
          setRealtimeTarget(t, clampMorph(name, startVal + (endVal - startVal) * progress));
        }
      }

      if (progress >= 1) {
        this.gestureFadeOut = null;
      } else {
        this.gestureFadeOut.rafId = requestAnimationFrame(step);
      }
    };

    this.gestureFadeOut = {
      startedAt,
      durationMs: fadeMs,
      from,
      targets: fadeTargets,
      rafId: requestAnimationFrame(step),
    };
  }

  private clearActiveFacialGestureTimer(): void {
    if (this.activeFacialGesture?.timerId !== null && this.activeFacialGesture?.timerId !== undefined) {
      clearTimeout(this.activeFacialGesture.timerId);
      this.activeFacialGesture.timerId = null;
    }
  }

  private clearGestureFadeOut(releaseTargets: boolean): void {
    if (!this.gestureFadeOut) return;
    cancelAnimationFrame(this.gestureFadeOut.rafId);
    if (releaseTargets && this.head) {
      const mt = this.head.mtAvatar;
      for (const name of this.gestureFadeOut.targets) {
        releaseRealtimeTarget(mt[name]);
      }
    }
    this.gestureFadeOut = null;
  }

  private releaseBlink(): void {
    if (!this.head) return;
    releaseRealtimeTarget(this.head.mtAvatar.eyeBlinkLeft);
    releaseRealtimeTarget(this.head.mtAvatar.eyeBlinkRight);
    this.blinkOwned = false;
  }

  private releaseBreathing(): void {
    if (!this.head) return;
    releaseRealtimeTarget(this.head.mtAvatar.chestInhale);
    this.breathOwned = false;
  }

  private releaseHeadMotion(): void {
    if (!this.head) return;
    releaseRealtimeTarget(this.head.mtAvatar.headRotateX);
    releaseRealtimeTarget(this.head.mtAvatar.headRotateY);
    releaseRealtimeTarget(this.head.mtAvatar.headRotateZ);
    this.idleHeadOwned = false;
  }

  private releaseGaze(): void {
    if (!this.head) return;
    if (this.isLukas) {
      const mt = this.head.mtAvatar;
      for (const name of ['eyesLookDown', 'eyesLookUp', 'eyeLookOutLeft', 'eyeLookInRight', 'eyeLookOutRight', 'eyeLookInLeft']) {
        releaseRealtimeTarget(mt[name]);
      }
    }
    releaseRealtimeTarget(this.head.mtAvatar.eyesRotateX);
    releaseRealtimeTarget(this.head.mtAvatar.eyesRotateY);
    this.gazeOwned = false;
  }

  private releaseSpeechMotion(): void {
    this.smoothBrowLift = 0;
    this.smoothHeadPitch = 0;
    this.smoothHeadYaw = 0;
    if (!this.speechMotionActive || !this.head) return;
    for (const name of SPEECH_MOTION_TARGETS) {
      releaseRealtimeTarget(this.head.mtAvatar[name]);
    }
    this.speechMotionActive = false;
  }

  private releaseMouth(): void {
    this.releaseSpeechMotion();
    if (!this.mouthActive || !this.head) return;
    for (const name of MOUTH_TARGETS) {
      releaseRealtimeTarget(this.head.mtAvatar[name]);
      this.visemeState[name] = 0;
    }
    this.mouthActive = false;
  }
}

// ---------------------------------------------------------------- helpers

const ZERO_BANDS: LipSyncBands = { rms: 0, low: 0, mid: 0, high: 0 };
const BAND_NOISE_FLOOR = 0.04;
const AUDIO_ATTACK = 0.52;
const AUDIO_RELEASE = 0.38;
const VISEME_ATTACK = 0.48;
const VISEME_RELEASE = 0.36;
const SILENT_RELEASE_FRAMES = 6;
const GESTURE_INTERRUPT_FADE_MS = 100;
const PENDING_GESTURE_MAX_AGE_MS = 3000;

const MOUTH_TARGETS = [
  'jawOpen',
  'viseme_aa',
  'viseme_O',
  'viseme_U',
  'viseme_E',
  'viseme_I',
  'viseme_SS',
  'viseme_FF',
  'viseme_PP',
] as const;

type MouthTarget = (typeof MOUTH_TARGETS)[number];
const MOUTH_TARGET_SET = new Set<string>(MOUTH_TARGETS);

const MOUTH_BLOCKING_GESTURES = new Set<AvatarGesture>(['grimace', 'wince', 'cough', 'sigh']);
const BLINK_BLOCKING_ANIMS = new Set<string>(['vip_grimace', 'vip_wince', 'vip_cough', 'vip_sigh', 'vip_yawn']);
const BREATH_BLOCKING_ANIMS = new Set<string>(['vip_cough', 'vip_sigh', 'vip_yawn']);
const HEAD_BLOCKING_ANIMS = new Set<string>(['vip_wince', 'vip_cough', 'vip_sigh', 'vip_yawn']);

const FACIAL_ANIM_TARGETS: Record<string, readonly string[]> = {
  vip_grimace: [
    'eyeBlinkLeft',
    'eyeBlinkRight',
    'eyeSquintLeft',
    'eyeSquintRight',
    'jawOpen',
    'mouthUpperUpLeft',
    'mouthUpperUpRight',
    'mouthLowerDownLeft',
    'mouthLowerDownRight',
    'mouthStretchLeft',
    'mouthStretchRight',
  ],
  vip_wince: [
    'browDownLeft',
    'browDownRight',
    'eyeSquintLeft',
    'eyeSquintRight',
    'eyeBlinkLeft',
    'eyeBlinkRight',
    'jawOpen',
    'mouthStretchLeft',
    'mouthStretchRight',
    'headRotateX',
  ],
  vip_cough: [
    'jawOpen',
    'mouthFunnel',
    'eyeBlinkLeft',
    'eyeBlinkRight',
    'browDownLeft',
    'browDownRight',
    'headRotateX',
    'bodyRotateX',
  ],
  vip_sigh: [
    'chestInhale',
    'browInnerUp',
    'eyeBlinkLeft',
    'eyeBlinkRight',
    'mouthFunnel',
    'headRotateX',
  ],
  vip_yawn: [
    'headRotateX',
    'jawOpen',
    'mouthFunnel',
    'eyeBlinkLeft',
    'eyeBlinkRight',
    'chestInhale',
  ],
};

const SPEECH_MOTION_TARGETS = [
  'browInnerUp',
  'browOuterUpLeft',
  'browOuterUpRight',
  'headRotateX',
  'headRotateY',
] as const;

type SpeechMotionTarget = (typeof SPEECH_MOTION_TARGETS)[number];

interface PhonemeCueBias {
  round: number;
  spread: number;
  hiss: number;
  closed: number;
}

const ZERO_CUE_BIAS: PhonemeCueBias = { round: 0, spread: 0, hiss: 0, closed: 0 };

function setRealtimeTarget(target: { realtime: number | null; needsUpdate: boolean } | undefined, value: number): void {
  if (!target || !Number.isFinite(value)) return;
  target.realtime = value;
  target.needsUpdate = true;
}

function releaseRealtimeTarget(target: { realtime: number | null; needsUpdate: boolean } | undefined): void {
  if (!target) return;
  target.realtime = null;
  target.needsUpdate = true;
}

function clampMorph(name: string, value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (name.startsWith('headRotate') || name.startsWith('bodyRotate') || name.startsWith('eyesRotate')) {
    return clamp(value, -0.5, 0.5);
  }
  return clamp(value, 0, 1);
}

function smoothAsymmetric(prev: number, target: number, attack: number, release: number): number {
  const alpha = target > prev ? attack : release;
  return prev + (target - prev) * alpha;
}

function extractPhonemeCueBias(tail: string): PhonemeCueBias {
  const letters = tail.replace(/[^a-z]/g, '');
  if (!letters) return ZERO_CUE_BIAS;
  const recent = letters.slice(-4);
  let round = 0;
  let spread = 0;
  let hiss = 0;
  let closed = 0;
  for (const ch of recent) {
    if (ch === 'o' || ch === 'u' || ch === 'w') round += 0.35;
    else if (ch === 'e' || ch === 'i' || ch === 'y') spread += 0.35;
    else if (ch === 's' || ch === 'z' || ch === 'f' || ch === 'v' || ch === 'c') hiss += 0.4;
    else if (ch === 'm' || ch === 'b' || ch === 'p') closed += 0.4;
  }
  return {
    round: clamp(round, 0, 1),
    spread: clamp(spread, 0, 1),
    hiss: clamp(hiss, 0, 1),
    closed: clamp(closed, 0, 1),
  };
}

const GESTURE_TO_ANIM: Record<AvatarGesture, string> = {
  nod: 'vip_nod',
  shake_head: 'vip_shake_head',
  shrug: '🤷',
  grimace: 'vip_grimace',
  wince: 'vip_wince',
  cough: 'vip_cough',
  sigh: 'vip_sigh',
  look_away: 'vip_look_away',
  wave: 'vip_wave',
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

function gateAndRescale(value: number, floor: number): number {
  const clamped = clamp(value, 0, 1);
  if (clamped <= floor) return 0;
  return clamp((clamped - floor) / (1 - floor), 0, 1);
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

  moods.happy.baseline = { ...moods.happy.baseline, mouthSmile: 0.34, cheekSquintLeft: 0.16, cheekSquintRight: 0.16 };
  moods.fear.baseline = {
    browInnerUp: 0.85,
    browOuterUpLeft: 0.75,
    browOuterUpRight: 0.75,
    eyeWideLeft: 0.95,
    eyeWideRight: 0.95,
    mouthFunnel: 0.22,
  };
  moods.disgust.baseline = {
    browDownLeft: 0.46,
    browDownRight: 0.32,
    eyeSquintLeft: 0.42,
    eyeSquintRight: 0.3,
    noseSneerLeft: 0.82,
    noseSneerRight: 0.48,
    mouthUpperUpLeft: 0.7,
    mouthUpperUpRight: 0.28,
    mouthFrownRight: 0.32,
    headRotateX: -0.07,
  };

  moods.pain = {
    ...deepClone(moods.sad),
    baseline: {
      browInnerUp: 0.75,
      browDownLeft: 0.52,
      browDownRight: 0.43,
      eyeSquintLeft: 0.68,
      eyeSquintRight: 0.57,
      cheekSquintLeft: 0.46,
      cheekSquintRight: 0.38,
      mouthFrownLeft: 0.46,
      mouthFrownRight: 0.46,
      mouthUpperUpLeft: 0.34,
      mouthUpperUpRight: 0.26,
      noseSneerLeft: 0.32,
      noseSneerRight: 0.24,
      headRotateX: 0.12,
    },
  };

  moods.anxious = {
    ...deepClone(moods.fear),
    baseline: {
      browInnerUp: 0.95,
      browOuterUpLeft: 0.52,
      browOuterUpRight: 0.42,
      eyeWideLeft: 0.8,
      eyeWideRight: 0.8,
      mouthStretchLeft: 0.42,
      mouthStretchRight: 0.37,
      mouthPressLeft: 0.27,
      mouthPressRight: 0.27,
      headRotateX: -0.08,
    },
  };

  moods.tired = {
    ...deepClone(moods.sad),
    baseline: {
      eyeBlinkLeft: 0.42,
      eyeBlinkRight: 0.42,
      eyeSquintLeft: 0.2,
      eyeSquintRight: 0.2,
      browInnerUp: 0.2,
      mouthFrownLeft: 0.15,
      mouthFrownRight: 0.15,
      eyesLookDown: 0.25,
      headRotateX: 0.1,
    },
  };

  const em = head.animEmojis;

  em.vip_nod = {
    dt: [650, 700],
    vs: {
      eyeContact: [1],
      headMove: [0],
      headRotateX: [0.3, 0],
      headRotateY: [0],
      headRotateZ: [0],
    },
  };

  em.vip_shake_head = {
    dt: [450, 680, 680, 460],
    vs: {
      eyeContact: [1],
      headMove: [0],
      headRotateX: [-0.04, -0.04, -0.04, 0],
      headRotateZ: [0, 0, 0, 0],
      headRotateY: [-0.15, 0.15, -0.12, 0],
    },
  };

  const handUp = head.gestureTemplates.handup;
  head.gestureTemplates.vip_cover_mouth = {
    ...handUp,
    'LeftShoulder.rotation': { x: 1.834, y: 0.13, z: -1.56 },
    'LeftArm.rotation': { x: 0.694, y: -0.474, z: 1.002 },
    'LeftForeArm.rotation': { x: -0.95, y: -0.853, z: 1.951 },
    'LeftHand.rotation': { x: 0.165, y: -0.195, z: -0.097 },
  };
  em.vip_yawn = {
    dt: [1, 550, 650, 650, 850],
    vs: {
      gesture: [['vip_cover_mouth', 2.7, false, 500], null],
      headMove: [0],
      headRotateX: [0, -0.05, -0.13, -0.1, 0],
      jawOpen: [0, 0.28, 0.78, 0.68, 0],
      mouthFunnel: [0, 0.12, 0.38, 0.3, 0],
      eyeBlinkLeft: [0, 0.1, 0.5, 0.42, 0],
      eyeBlinkRight: [0, 0.1, 0.5, 0.42, 0],
      chestInhale: [0, 0.35, 0.82, 0.65, 0],
    },
  };

  em.vip_grimace = {
    dt: [180, 170, 140, 340, 380],
    vs: {
      eyeBlinkLeft: [0.92, 0.96, 0.94, 0.84, 0],
      eyeBlinkRight: [0.92, 0.96, 0.94, 0.84, 0],
      eyeSquintLeft: [0.85, 0.85, 0.85, 0.65, 0],
      eyeSquintRight: [0.85, 0.85, 0.85, 0.65, 0],
      jawOpen: [0.28, 0.025, 0.2, 0.025, 0],
      mouthUpperUpLeft: [0.66, 0.82, 0.74, 0.65, 0],
      mouthUpperUpRight: [0.66, 0.82, 0.74, 0.65, 0],
      mouthLowerDownLeft: [0.56, 0.66, 0.6, 0.5, 0],
      mouthLowerDownRight: [0.56, 0.66, 0.6, 0.5, 0],
      mouthStretchLeft: [0.55, 0.7, 0.7, 0.58, 0],
      mouthStretchRight: [0.55, 0.7, 0.7, 0.58, 0],
    },
  };

  em.vip_wince = {
    dt: [170, 300, 530],
    vs: {
      headMove: [0],
      browDownLeft: [0.75, 0.58, 0],
      browDownRight: [0.75, 0.58, 0],
      eyeSquintLeft: [0.9, 0.84, 0],
      eyeSquintRight: [0.9, 0.84, 0],
      eyeBlinkLeft: [1, 0.94, 0],
      eyeBlinkRight: [1, 0.94, 0],
      jawOpen: [0.36, 0.24, 0],
      mouthStretchLeft: [0.48, 0.3, 0],
      mouthStretchRight: [0.48, 0.3, 0],
      headRotateX: [-0.22, -0.14, 0],
    },
  };

  em.vip_cough = {
    dt: [340, 450, 380, 460, 390, 850],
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

  // Fix shoulder and arm angles so TalkingHead does not pick a new pose each sweep.
  const wavePose = {
    ...handUp,
    'LeftShoulder.rotation': { x: 1.75, y: 0.3, z: -1.4 },
    'LeftArm.rotation': { x: 1.6, y: -0.5, z: 1.1 },
    'LeftForeArm.rotation': { x: -0.815, y: -0.2, z: 1.575 },
    'LeftHand.rotation': { x: -0.529, y: -0.2, z: 0.022 },
  };
  head.gestureTemplates.vip_wave_center = wavePose;
  head.gestureTemplates.vip_wave_in = {
    ...wavePose,
    'LeftForeArm.rotation': { ...wavePose['LeftForeArm.rotation'], y: -0.25 },
    'LeftHand.rotation': { ...wavePose['LeftHand.rotation'], z: -0.19 },
  };
  head.gestureTemplates.vip_wave_out = {
    ...wavePose,
    'LeftForeArm.rotation': { ...wavePose['LeftForeArm.rotation'], y: -0.11 },
    'LeftHand.rotation': { ...wavePose['LeftHand.rotation'], z: 0.23 },
  };
  em.vip_wave = {
    dt: [1, 650, 220, 420, 420, 420, 420, 220, 1100],
    vs: {
      gesture: [
        ['vip_wave_center', null, false, 650],
        ['vip_wave_out', null, false, 220],
        ['vip_wave_in', null, false, 420],
        ['vip_wave_out', null, false, 420],
        ['vip_wave_in', null, false, 420],
        ['vip_wave_out', null, false, 420],
        ['vip_wave_in', null, false, 420],
        ['vip_wave_center', 0.22, false, 850],
        null,
      ],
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
    },
  };
}
