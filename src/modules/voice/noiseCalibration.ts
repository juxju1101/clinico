export const CALIBRATION_STORAGE_KEY = "avelios.voice.noiseCalibration.v1";
export const CALIBRATION_UPDATED_EVENT = "avelios:voice-calibration-updated";
export const DEFAULT_CALIBRATION_DURATION_MS = 2500;
export const DEFAULT_ECHO_GUARD_SUSTAIN_MS = 85;
export const DEFAULT_TRANSIENT_SPIKE_SUSTAIN_MS = 85;
export const MIN_ECHO_GUARD_THRESHOLD_MULTIPLIER = 1.55;
export const MIN_DB_FLOOR = -90;

export type NoiseEnvironmentLabel =
  | "quiet"
  | "office"
  | "hackathon_hall"
  | "loud_stage";

export type MicInputMode = "open_mic" | "push_to_talk" | "muted";

export interface SpectralFloorBands {
  low: number;
  mid: number;
  high: number;
}

export interface NoiseCalibrationProfile {
  version: 1;
  calibratedAt: number;
  durationMs: number;
  sampleCount: number;
  baselineRms: number;
  peakRms: number;
  noiseFloorDb: number;
  spectralFloor: SpectralFloorBands;
  vadThresholdRms: number;
  vadThresholdDb: number;
  vadHoldTimeMs: number;
  transientSustainMs?: number;
  echoGuardThresholdMultiplier: number;
  echoGuardSustainMs: number;
  environmentLabel: NoiseEnvironmentLabel;
}

export interface NoiseMeterSnapshot {
  rms: number;
  db: number;
  noiseFloorRms: number;
  noiseFloorDb: number;
  effectiveThresholdRms: number;
  effectiveThresholdDb: number;
  isPatientSpeaking: boolean;
  speechDetected: boolean;
  bargeInAllowed: boolean;
  echoGuardActive: boolean;
  sustainedSpeechMs: number;
  rejectedBursts: number;
  bands: SpectralFloorBands;
}

export interface EchoGuardDecision {
  speechDetected: boolean;
  bargeInAllowed: boolean;
  echoGuardActive: boolean;
  effectiveThresholdRms: number;
  effectiveThresholdDb: number;
  sustainedSpeechMs: number;
  rejectedBursts: number;
  burstRejectedNow: boolean;
}

export interface NoiseSampleFrame {
  rms: number;
  bands?: SpectralFloorBands;
}

export interface CalibrateNoiseFloorOptions {
  durationMs?: number;
  stream?: MediaStream;
  signal?: AbortSignal;
  persist?: boolean;
  onProgress?: (progress: number, currentDb: number, currentRms: number) => void;
}

export const DEFAULT_CALIBRATION_PROFILE: NoiseCalibrationProfile = {
  version: 1,
  calibratedAt: 0,
  durationMs: DEFAULT_CALIBRATION_DURATION_MS,
  sampleCount: 0,
  baselineRms: 0.012,
  peakRms: 0.018,
  noiseFloorDb: -38.4,
  spectralFloor: {
    low: 0.03,
    mid: 0.025,
    high: 0.015,
  },
  vadThresholdRms: 0.028,
  vadThresholdDb: -31.1,
  vadHoldTimeMs: 380,
  transientSustainMs: DEFAULT_TRANSIENT_SPIKE_SUSTAIN_MS,
  echoGuardThresholdMultiplier: MIN_ECHO_GUARD_THRESHOLD_MULTIPLIER,
  echoGuardSustainMs: DEFAULT_ECHO_GUARD_SUSTAIN_MS,
  environmentLabel: "quiet",
};

function clamp(value: number, min: number, max: number): number {
  return value <= min ? min : value >= max ? max : value;
}

/**
 * Converts a linear 0..1 RMS amplitude to dBFS, clamped to [-90, 0].
 */
export function rmsToDb(rms: number): number {
  if (!Number.isFinite(rms) || rms <= 0) return MIN_DB_FLOOR;
  const db = 20 * Math.log10(rms);
  return Math.round(clamp(db, MIN_DB_FLOOR, 0) * 10) / 10;
}

/**
 * Converts a dBFS value to linear 0..1 RMS amplitude.
 */
export function dbToRms(db: number): number {
  if (!Number.isFinite(db) || db <= MIN_DB_FLOOR) return 0;
  return clamp(Math.pow(10, db / 20), 0, 1);
}

/**
 * Computes raw (ungated) linear RMS amplitude from time-domain Float32 samples.
 */
export function computeRawRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSquares = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    sumSquares += s * s;
  }
  return Math.sqrt(sumSquares / samples.length);
}

/**
 * Computes normalized 3-band spectral energy (low 100-600Hz, mid 600-2500Hz, high 3000-8000Hz)
 * from AnalyserNode byte frequency data without applying a speech gate.
 */
export function computeRawSpectralBands(
  freqData: Uint8Array,
  sampleRate: number,
  fftSize: number
): SpectralFloorBands {
  if (freqData.length === 0 || sampleRate <= 0 || fftSize <= 0) {
    return { low: 0, mid: 0, high: 0 };
  }
  const hzPerBin = sampleRate / fftSize;
  const avgBand = (fromHz: number, toHz: number): number => {
    const start = Math.max(0, Math.floor(fromHz / hzPerBin));
    const end = Math.min(freqData.length - 1, Math.ceil(toHz / hzPerBin));
    if (end < start) return 0;
    let sum = 0;
    for (let i = start; i <= end; i++) {
      sum += freqData[i];
    }
    return sum / ((end - start + 1) * 255);
  };

  return {
    low: avgBand(100, 600),
    mid: avgBand(600, 2500),
    high: avgBand(3000, 8000),
  };
}

/**
 * Classifies the room environment from baseline linear RMS.
 */
export function classifyNoiseEnvironment(
  baselineRms: number
): NoiseEnvironmentLabel {
  if (baselineRms < 0.015) return "quiet";
  if (baselineRms < 0.035) return "office";
  if (baselineRms < 0.075) return "hackathon_hall";
  return "loud_stage";
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = clamp(Math.floor((sorted.length - 1) * p), 0, sorted.length - 1);
  return sorted[idx];
}

/**
 * Builds a dynamically tuned NoiseCalibrationProfile from collected ambient frames.
 * Used both by live 3s browser profiling and deterministic tests/simulations.
 */
export function buildCalibrationProfileFromSamples(
  samples: NoiseSampleFrame[],
  durationMs = DEFAULT_CALIBRATION_DURATION_MS
): NoiseCalibrationProfile {
  if (samples.length === 0) {
    return {
      ...DEFAULT_CALIBRATION_PROFILE,
      calibratedAt: Date.now(),
      durationMs,
    };
  }

  const rmsValues = samples
    .map((s) => clamp(s.rms, 0, 1))
    .sort((a, b) => a - b);

  const baselineRms = percentile(rmsValues, 0.5);
  const peakRms = percentile(rmsValues, 0.92);
  const noiseFloorDb = rmsToDb(baselineRms);

  let lowSum = 0;
  let midSum = 0;
  let highSum = 0;
  let bandCount = 0;
  for (const s of samples) {
    if (s.bands) {
      lowSum += clamp(s.bands.low, 0, 1);
      midSum += clamp(s.bands.mid, 0, 1);
      highSum += clamp(s.bands.high, 0, 1);
      bandCount++;
    }
  }

  const spectralFloor: SpectralFloorBands =
    bandCount > 0
      ? {
          low: Math.round((lowSum / bandCount) * 1000) / 1000,
          mid: Math.round((midSum / bandCount) * 1000) / 1000,
          high: Math.round((highSum / bandCount) * 1000) / 1000,
        }
      : { ...DEFAULT_CALIBRATION_PROFILE.spectralFloor };

  // Dynamic VAD threshold: sit comfortably above 92nd-percentile ambient chatter
  const vadThresholdRms = clamp(
    Math.max(baselineRms * 1.9, peakRms * 1.38 + 0.008),
    0.02,
    0.26
  );
  const vadThresholdDb = rmsToDb(vadThresholdRms);

  // Hold-time scales with noise floor so mid-word dips and thinking pauses don't chop speech
  const environmentLabel = classifyNoiseEnvironment(baselineRms);
  const vadHoldTimeMs = Math.round(
    clamp(320 + baselineRms * 2600, 320, 560)
  );
  const transientSustainMs =
    environmentLabel === "loud_stage"
      ? 110
      : environmentLabel === "hackathon_hall"
        ? 100
        : environmentLabel === "office"
          ? 90
          : DEFAULT_TRANSIENT_SPIKE_SUSTAIN_MS;

  // Echo guard raises barge-in threshold above the playback bleed envelope
  // (>= 1.55x dynamic floor, >= 85ms sustained) so laptop speakers don't self-interrupt
  const echoGuardThresholdMultiplier =
    environmentLabel === "loud_stage"
      ? 1.75
      : environmentLabel === "hackathon_hall"
        ? 1.65
        : environmentLabel === "office"
          ? 1.6
          : MIN_ECHO_GUARD_THRESHOLD_MULTIPLIER;

  return {
    version: 1,
    calibratedAt: Date.now(),
    durationMs,
    sampleCount: samples.length,
    baselineRms: Math.round(baselineRms * 10000) / 10000,
    peakRms: Math.round(peakRms * 10000) / 10000,
    noiseFloorDb,
    spectralFloor,
    vadThresholdRms: Math.round(vadThresholdRms * 10000) / 10000,
    vadThresholdDb,
    vadHoldTimeMs,
    transientSustainMs,
    echoGuardThresholdMultiplier,
    echoGuardSustainMs: DEFAULT_ECHO_GUARD_SUSTAIN_MS,
    environmentLabel,
  };
}

function dispatchCalibrationUpdated(profile: NoiseCalibrationProfile): void {
  if (typeof window === "undefined" || typeof window.dispatchEvent !== "function") {
    return;
  }
  try {
    window.dispatchEvent(
      new CustomEvent<NoiseCalibrationProfile>(CALIBRATION_UPDATED_EVENT, {
        detail: profile,
      })
    );
  } catch {
    // Ignore environments without CustomEvent support
  }
}

/**
 * Persists a NoiseCalibrationProfile to localStorage and notifies active voice sessions.
 */
export function saveCalibrationProfile(profile: NoiseCalibrationProfile): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      CALIBRATION_STORAGE_KEY,
      JSON.stringify(profile)
    );
  } catch {
    // Ignore storage quota or private-mode failures
  }
  dispatchCalibrationUpdated(profile);
}

/**
 * Loads a saved NoiseCalibrationProfile from localStorage, or returns null.
 */
export function loadCalibrationProfile(): NoiseCalibrationProfile | null {
  if (typeof window === "undefined" || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(CALIBRATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NoiseCalibrationProfile>;
    if (
      parsed.version !== 1 ||
      typeof parsed.baselineRms !== "number" ||
      typeof parsed.vadThresholdRms !== "number" ||
      typeof parsed.vadHoldTimeMs !== "number"
    ) {
      return null;
    }
    return {
      ...DEFAULT_CALIBRATION_PROFILE,
      ...parsed,
      echoGuardThresholdMultiplier: clamp(
        typeof parsed.echoGuardThresholdMultiplier === "number"
          ? parsed.echoGuardThresholdMultiplier
          : DEFAULT_CALIBRATION_PROFILE.echoGuardThresholdMultiplier,
        MIN_ECHO_GUARD_THRESHOLD_MULTIPLIER,
        2.2
      ),
      echoGuardSustainMs: clamp(
        typeof parsed.echoGuardSustainMs === "number"
          ? parsed.echoGuardSustainMs
          : DEFAULT_ECHO_GUARD_SUSTAIN_MS,
        DEFAULT_ECHO_GUARD_SUSTAIN_MS,
        250
      ),
      transientSustainMs: clamp(
        typeof parsed.transientSustainMs === "number"
          ? parsed.transientSustainMs
          : DEFAULT_TRANSIENT_SPIKE_SUSTAIN_MS,
        40,
        250
      ),
      spectralFloor: {
        ...DEFAULT_CALIBRATION_PROFILE.spectralFloor,
        ...(parsed.spectralFloor ?? {}),
      },
    };
  } catch {
    return null;
  }
}

/**
 * Clears the persisted NoiseCalibrationProfile from localStorage and notifies active sessions.
 */
export function clearCalibrationProfile(): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    window.localStorage.removeItem(CALIBRATION_STORAGE_KEY);
  } catch {
    // Ignore
  }
  dispatchCalibrationUpdated(DEFAULT_CALIBRATION_PROFILE);
}

/**
 * Stateful Acoustic Echo & Self-Interruption Guard.
 *
 * When the patient is actively speaking (`isPatientSpeaking === true`), the guard:
 *  1. Raises the effective VAD threshold by `profile.echoGuardThresholdMultiplier`.
 *  2. Requires sustained human speech energy (`> profile.echoGuardSustainMs`, default 180ms)
 *     above that elevated dynamic floor before allowing barge-in.
 *  3. Rejects short speaker-bleed bursts and hall chatter spikes, counting them in `rejectedBursts`.
 */
export class AcousticEchoGuard {
  private profile: NoiseCalibrationProfile;
  private sustainedStartMs: number | null = null;
  private lastAboveThresholdMs: number | null = null;
  private idleSustainedStartMs: number | null = null;
  private idleLastAboveMs: number | null = null;
  private holdUntilMs = 0;
  private rejectedBursts = 0;
  private bargeInLatched = false;

  constructor(profile: NoiseCalibrationProfile = DEFAULT_CALIBRATION_PROFILE) {
    this.profile = profile;
  }

  getProfile(): NoiseCalibrationProfile {
    return this.profile;
  }

  updateProfile(profile: NoiseCalibrationProfile): void {
    this.profile = profile;
  }

  reset(): void {
    this.sustainedStartMs = null;
    this.lastAboveThresholdMs = null;
    this.idleSustainedStartMs = null;
    this.idleLastAboveMs = null;
    this.holdUntilMs = 0;
    this.rejectedBursts = 0;
    this.bargeInLatched = false;
  }

  getRejectedBursts(): number {
    return this.rejectedBursts;
  }

  evaluateFrame(
    rms: number,
    nowMs: number,
    isPatientSpeaking: boolean
  ): EchoGuardDecision {
    const cleanRms = clamp(rms, 0, 1);

    if (!isPatientSpeaking) {
      this.bargeInLatched = false;
      this.sustainedStartMs = null;
      this.lastAboveThresholdMs = null;

      const effectiveThresholdRms = this.profile.vadThresholdRms;
      const effectiveThresholdDb = rmsToDb(effectiveThresholdRms);
      const transientSustainMs = Math.max(
        0,
        this.profile.transientSustainMs ?? DEFAULT_TRANSIENT_SPIKE_SUSTAIN_MS
      );
      const above = cleanRms >= effectiveThresholdRms;
      const inHoldWindow = nowMs <= this.holdUntilMs;
      let burstRejectedNow = false;

      if (above) {
        if (this.idleSustainedStartMs === null) {
          this.idleSustainedStartMs = nowMs;
        }
        this.idleLastAboveMs = nowMs;
        const sustainedSpeechMs = Math.max(
          0,
          nowMs - this.idleSustainedStartMs
        );

        if (inHoldWindow || sustainedSpeechMs >= transientSustainMs) {
          this.holdUntilMs = nowMs + this.profile.vadHoldTimeMs;
          return {
            speechDetected: true,
            bargeInAllowed: true,
            echoGuardActive: false,
            effectiveThresholdRms,
            effectiveThresholdDb,
            sustainedSpeechMs,
            rejectedBursts: this.rejectedBursts,
            burstRejectedNow: false,
          };
        }

        // Still accumulating sustained energy; wait before committing speech
        return {
          speechDetected: false,
          bargeInAllowed: false,
          echoGuardActive: false,
          effectiveThresholdRms,
          effectiveThresholdDb,
          sustainedSpeechMs,
          rejectedBursts: this.rejectedBursts,
          burstRejectedNow: false,
        };
      }

      // Allow tiny micro-dips (<= 35ms) inside speech onset without resetting
      const idleGapMs =
        this.idleLastAboveMs !== null ? nowMs - this.idleLastAboveMs : Infinity;
      if (this.idleSustainedStartMs !== null && idleGapMs <= 35) {
        const sustainedSpeechMs = Math.max(
          0,
          nowMs - this.idleSustainedStartMs
        );
        return {
          speechDetected: inHoldWindow,
          bargeInAllowed: inHoldWindow,
          echoGuardActive: false,
          effectiveThresholdRms,
          effectiveThresholdDb,
          sustainedSpeechMs,
          rejectedBursts: this.rejectedBursts,
          burstRejectedNow: false,
        };
      }

      // Brief transient spike (keyboard click, desk bump, sharp cough) ended before
      // crossing transientSustainMs -> reject and count it.
      if (this.idleSustainedStartMs !== null && !inHoldWindow) {
        this.rejectedBursts += 1;
        burstRejectedNow = true;
      }

      this.idleSustainedStartMs = null;
      this.idleLastAboveMs = null;

      return {
        speechDetected: inHoldWindow,
        bargeInAllowed: inHoldWindow,
        echoGuardActive: false,
        effectiveThresholdRms,
        effectiveThresholdDb,
        sustainedSpeechMs: 0,
        rejectedBursts: this.rejectedBursts,
        burstRejectedNow,
      };
    }

    // Patient is actively speaking -> Echo Guard engaged
    this.idleSustainedStartMs = null;
    this.idleLastAboveMs = null;
    const effectiveMultiplier = Math.max(
      MIN_ECHO_GUARD_THRESHOLD_MULTIPLIER,
      this.profile.echoGuardThresholdMultiplier
    );
    const effectiveSustainMs = Math.max(
      DEFAULT_ECHO_GUARD_SUSTAIN_MS,
      this.profile.echoGuardSustainMs
    );
    const effectiveThresholdRms = clamp(
      this.profile.vadThresholdRms * effectiveMultiplier,
      this.profile.vadThresholdRms,
      0.55
    );
    const effectiveThresholdDb = rmsToDb(effectiveThresholdRms);
    const above = cleanRms >= effectiveThresholdRms;
    let burstRejectedNow = false;

    if (above) {
      if (this.sustainedStartMs === null) {
        this.sustainedStartMs = nowMs;
      }
      this.lastAboveThresholdMs = nowMs;
      const sustainedSpeechMs = Math.max(0, nowMs - this.sustainedStartMs);

      if (sustainedSpeechMs >= effectiveSustainMs) {
        this.bargeInLatched = true;
        this.holdUntilMs = nowMs + this.profile.vadHoldTimeMs;
      }

      return {
        speechDetected: true,
        bargeInAllowed: this.bargeInLatched,
        echoGuardActive: true,
        effectiveThresholdRms,
        effectiveThresholdDb,
        sustainedSpeechMs,
        rejectedBursts: this.rejectedBursts,
        burstRejectedNow: false,
      };
    }

    // Allow tiny micro-dips (< 35ms) inside real human syllables without resetting
    const gapMs =
      this.lastAboveThresholdMs !== null
        ? nowMs - this.lastAboveThresholdMs
        : Infinity;

    if (this.sustainedStartMs !== null && gapMs <= 35) {
      const sustainedSpeechMs = Math.max(0, nowMs - this.sustainedStartMs);
      return {
        speechDetected: true,
        bargeInAllowed: this.bargeInLatched,
        echoGuardActive: true,
        effectiveThresholdRms,
        effectiveThresholdDb,
        sustainedSpeechMs,
        rejectedBursts: this.rejectedBursts,
        burstRejectedNow: false,
      };
    }

    // Burst ended: if it never crossed >180ms, count it as a rejected bleed/chatter burst
    if (this.sustainedStartMs !== null && !this.bargeInLatched) {
      this.rejectedBursts += 1;
      burstRejectedNow = true;
    }

    this.sustainedStartMs = null;
    this.lastAboveThresholdMs = null;
    if (nowMs > this.holdUntilMs) {
      this.bargeInLatched = false;
    }

    return {
      speechDetected: false,
      bargeInAllowed: this.bargeInLatched,
      echoGuardActive: true,
      effectiveThresholdRms,
      effectiveThresholdDb,
      sustainedSpeechMs: 0,
      rejectedBursts: this.rejectedBursts,
      burstRejectedNow,
    };
  }
}

/**
 * 3-second ambient room-noise profiler.
 * Samples the microphone via Web Audio AnalyserNode, computes baseline RMS + spectral floor,
 * dynamically tunes VAD threshold & hold-time, and persists the profile to localStorage.
 */
export async function calibrateNoiseFloor(
  options: CalibrateNoiseFloorOptions = {}
): Promise<NoiseCalibrationProfile> {
  const durationMs = options.durationMs ?? DEFAULT_CALIBRATION_DURATION_MS;
  const persist = options.persist ?? true;

  if (options.signal?.aborted) {
    throw new DOMException("Noise calibration aborted.", "AbortError");
  }

  if (
    typeof window === "undefined" ||
    (!options.stream &&
      (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia))
  ) {
    throw new Error("Microphone calibration is only supported in a browser.");
  }

  const AudioCtx =
    globalThis.AudioContext ??
    (globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;

  if (!AudioCtx) {
    throw new Error("Web Audio API AudioContext is unavailable in this browser.");
  }

  let ownStream: MediaStream | null = null;
  const stream =
    options.stream ??
    (ownStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    }));

  const ctx = new AudioCtx();
  if (ctx.state === "suspended") {
    await ctx.resume();
  }

  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.25;
  source.connect(analyser);

  const timeData = new Float32Array(analyser.fftSize);
  const freqData = new Uint8Array(analyser.frequencyBinCount);
  const samples: NoiseSampleFrame[] = [];

  try {
    await new Promise<void>((resolve, reject) => {
      const startMs = performance.now();
      let intervalId: ReturnType<typeof setInterval> | null = null;
      let aborted = false;

      const cleanup = () => {
        if (intervalId !== null) {
          clearInterval(intervalId);
          intervalId = null;
        }
        options.signal?.removeEventListener("abort", onAbort);
      };

      const onAbort = () => {
        aborted = true;
        cleanup();
        reject(new DOMException("Noise calibration aborted.", "AbortError"));
      };

      options.signal?.addEventListener("abort", onAbort, { once: true });

      const sampleOnce = () => {
        if (aborted) return;
        const elapsed = performance.now() - startMs;
        analyser.getFloatTimeDomainData(timeData);
        analyser.getByteFrequencyData(freqData);

        const rms = computeRawRms(timeData);
        const bands = computeRawSpectralBands(
          freqData,
          ctx.sampleRate,
          analyser.fftSize
        );
        samples.push({ rms, bands });

        const progress = clamp(elapsed / durationMs, 0, 1);
        options.onProgress?.(progress, rmsToDb(rms), rms);

        if (elapsed >= durationMs) {
          cleanup();
          resolve();
        }
      };

      sampleOnce();
      intervalId = setInterval(sampleOnce, 30);
    });
  } finally {
    source.disconnect();
    analyser.disconnect();
    if (ctx.state !== "closed") {
      await ctx.close().catch(() => {});
    }
    if (ownStream) {
      for (const track of ownStream.getTracks()) {
        track.stop();
      }
    }
  }

  const profile = buildCalibrationProfileFromSamples(samples, durationMs);
  if (persist) {
    saveCalibrationProfile(profile);
  }
  return profile;
}

/**
 * Dedicated 2.5-second Ambient Mic Calibration helper.
 * Measures the ambient noise floor, computes a dynamic RMS speech threshold,
 * persists it to localStorage, and broadcasts `CALIBRATION_UPDATED_EVENT` so
 * active voice sessions pick up the updated threshold immediately.
 */
export async function calibrateAmbientMic(
  options: CalibrateNoiseFloorOptions = {}
): Promise<NoiseCalibrationProfile> {
  return calibrateNoiseFloor({
    durationMs: DEFAULT_CALIBRATION_DURATION_MS,
    persist: true,
    ...options,
  });
}
