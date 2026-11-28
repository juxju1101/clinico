import {
  AcousticEchoGuard,
  CALIBRATION_UPDATED_EVENT,
  DEFAULT_CALIBRATION_PROFILE,
  computeRawRms,
  computeRawSpectralBands,
  rmsToDb,
  type NoiseCalibrationProfile,
  type NoiseMeterSnapshot,
} from "./noiseCalibration";
import {
  activatePlayAndRecordAudioSession,
  createSpeakerAudioElement,
  isMobileBrowser,
  restorePlaybackAudioSession,
  type SpeakerAudioElementHandle,
} from "./mobileAudioRouting";

export const TARGET_INPUT_SAMPLE_RATE = 16000;
export const TARGET_OUTPUT_SAMPLE_RATE = 24000;

const MIN_PCM_SAMPLE_RATE = 8000;
const MAX_PCM_SAMPLE_RATE = 192000;
const INPUT_WORKLET_CHUNK_SAMPLES = 960;
const MAX_PRE_ROLL_FRAMES = 3;
const MAX_PAUSED_SCHEDULE_AHEAD_SEC = 0.25;
const BASE64_CHUNK_SIZE = 0x8000;
const AUDIO_RESUME_TIMEOUT_MS = 150;
const RMS_GAIN = 3.2;
const RMS_NOISE_FLOOR = 0.012;
const ANALYSER_FFT_SIZE = 1024;
const BAND_NOISE_FLOOR = 0.04;
const BAND_ATTACK = 0.52;
const BAND_RELEASE = 0.36;
const BAND_EPSILON = 0.015;

/**
 * Parses `;rate=<N>` from an incoming audio mimeType (e.g. `audio/pcm;rate=24000`
 * or `audio/pcm;rate=16000`), returning `fallback` when missing or invalid.
 */
export function parsePcmSampleRate(
  mimeType?: string,
  fallback: number = TARGET_OUTPUT_SAMPLE_RATE
): number {
  if (!mimeType) return fallback;
  const match = /(?:^|[;\s,])rate\s*=\s*(\d+)/i.exec(mimeType);
  if (!match) return fallback;
  const parsed = Number.parseInt(match[1], 10);
  if (
    !Number.isFinite(parsed) ||
    parsed < MIN_PCM_SAMPLE_RATE ||
    parsed > MAX_PCM_SAMPLE_RATE
  ) {
    return fallback;
  }
  return parsed;
}

/**
 * Produces a pure digital-zero silence frame when the mic is idle so ambient
 * background voices cannot bleed into the model's audio stream.
 */
export function zeroIdleSilenceFrame(rawSamples: Float32Array): Float32Array {
  return new Float32Array(rawSamples.length);
}

function isAudioContextPausedState(state: string): boolean {
  return state === "suspended" || state === "interrupted";
}

export interface AudioVisemeBands {
  /** Smoothed overall RMS amplitude (0..1) */
  rms: number;
  /** Smoothed low-frequency vowel energy, 100–600 Hz (0..1) */
  low: number;
  /** Smoothed mid-frequency formant energy, 600–2500 Hz (0..1) */
  mid: number;
  /** Smoothed high-frequency sibilant/fricative energy, 3000–8000 Hz (0..1) */
  high: number;
}

export const ZERO_AUDIO_BANDS: AudioVisemeBands = {
  rms: 0,
  low: 0,
  mid: 0,
  high: 0,
};

function clamp01(value: number): number {
  return value <= 0 ? 0 : value >= 1 ? 1 : value;
}

function gateAndRescale(value: number, floor: number): number {
  const clamped = clamp01(value);
  if (clamped <= floor) return 0;
  return clamp01((clamped - floor) / (1 - floor));
}

/**
 * Applies a noise gate / deadzone to raw audio viseme bands so micro-noise
 * never keeps the avatar's jaw hovering open.
 */
export function applyBandNoiseGate(raw: AudioVisemeBands): AudioVisemeBands {
  const rms = gateAndRescale(raw.rms, BAND_NOISE_FLOOR);
  if (rms === 0) {
    return ZERO_AUDIO_BANDS;
  }
  return {
    rms,
    low: gateAndRescale(raw.low, BAND_NOISE_FLOOR * 0.75),
    mid: gateAndRescale(raw.mid, BAND_NOISE_FLOOR * 0.75),
    high: gateAndRescale(raw.high, BAND_NOISE_FLOOR * 0.6),
  };
}

function smoothAsymmetric(prev: number, target: number): number {
  const alpha = target > prev ? BAND_ATTACK : BAND_RELEASE;
  const next = prev + (target - prev) * alpha;
  return target === 0 && next < BAND_EPSILON ? 0 : next;
}

function averageFrequencyBand(
  freqData: Uint8Array,
  hzPerBin: number,
  fromHz: number,
  toHz: number
): number {
  if (freqData.length === 0 || hzPerBin <= 0) return 0;
  const start = Math.max(0, Math.floor(fromHz / hzPerBin));
  const end = Math.min(freqData.length - 1, Math.ceil(toHz / hzPerBin));
  if (end < start) return 0;
  let sum = 0;
  for (let i = start; i <= end; i++) {
    sum += freqData[i];
  }
  return sum / ((end - start + 1) * 255);
}

/**
 * Computes raw (unsmoothed) 3-band speech spectrum features from AnalyserNode byte frequency data.
 */
export function computeFrequencyBands(
  freqData: Uint8Array,
  sampleRate: number,
  fftSize: number
): Omit<AudioVisemeBands, "rms"> {
  const hzPerBin = sampleRate / fftSize;
  const rawLow = averageFrequencyBand(freqData, hzPerBin, 100, 600);
  const rawMid = averageFrequencyBand(freqData, hzPerBin, 600, 2500);
  const rawHigh = averageFrequencyBand(freqData, hzPerBin, 3000, 8000);

  return {
    low: clamp01((rawLow - 0.04) * 1.6),
    mid: clamp01((rawMid - 0.03) * 1.9),
    high: clamp01((rawHigh - 0.02) * 2.5),
  };
}

/**
 * Stateful asymmetric exponential smoother (fast attack ~0.45, smooth release ~0.18)
 * for 3-band speech analysis + overall RMS.
 */
export class AudioBandSmoother {
  private rms = 0;
  private low = 0;
  private mid = 0;
  private high = 0;

  update(raw: AudioVisemeBands): AudioVisemeBands {
    const gated = applyBandNoiseGate(raw);
    this.rms = smoothAsymmetric(this.rms, gated.rms);
    this.low = smoothAsymmetric(this.low, gated.low);
    this.mid = smoothAsymmetric(this.mid, gated.mid);
    this.high = smoothAsymmetric(this.high, gated.high);
    return this.snapshot();
  }

  decay(): AudioVisemeBands {
    return this.update(ZERO_AUDIO_BANDS);
  }

  reset(): AudioVisemeBands {
    this.rms = 0;
    this.low = 0;
    this.mid = 0;
    this.high = 0;
    return ZERO_AUDIO_BANDS;
  }

  snapshot(): AudioVisemeBands {
    return {
      rms: this.rms,
      low: this.low,
      mid: this.mid,
      high: this.high,
    };
  }

  get isSilent(): boolean {
    return (
      this.rms === 0 && this.low === 0 && this.mid === 0 && this.high === 0
    );
  }
}

/**
 * Linearly resamples mono Float32 audio between sample rates.
 */
export function resampleFloat32(
  input: Float32Array,
  inputSampleRate: number,
  outputSampleRate: number
): Float32Array {
  if (
    input.length === 0 ||
    inputSampleRate <= 0 ||
    outputSampleRate <= 0 ||
    inputSampleRate === outputSampleRate
  ) {
    return input;
  }

  const ratio = inputSampleRate / outputSampleRate;
  const outputLength = Math.max(1, Math.round(input.length / ratio));
  const output = new Float32Array(outputLength);

  for (let i = 0; i < outputLength; i++) {
    const srcIndex = i * ratio;
    const low = Math.floor(srcIndex);
    const high = Math.min(low + 1, input.length - 1);
    const frac = srcIndex - low;
    output[i] = input[low] * (1 - frac) + input[high] * frac;
  }

  return output;
}

/**
 * Converts normalized Float32 [-1, 1] audio samples to signed 16-bit PCM.
 */
export function float32ToInt16Pcm(float32: Float32Array): Int16Array {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
  }
  return int16;
}

/**
 * Converts signed 16-bit PCM samples to normalized Float32 [-1, 1].
 */
export function int16ToFloat32Pcm(int16: Int16Array): Float32Array {
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 32768;
  }
  return float32;
}

/**
 * Encodes a little-endian Int16Array into base64 without overflowing the call stack.
 */
export function int16ToBase64(int16: Int16Array): string {
  const bytes = new Uint8Array(int16.buffer, int16.byteOffset, int16.byteLength);
  if (typeof btoa !== "function") {
    return Buffer.from(bytes).toString("base64");
  }

  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += BASE64_CHUNK_SIZE) {
    const slice = bytes.subarray(i, Math.min(i + BASE64_CHUNK_SIZE, bytes.length));
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(""));
}

function base64ToBytes(base64: string): Uint8Array {
  if (!base64) {
    return new Uint8Array(0);
  }

  if (typeof atob !== "function") {
    const buf = Buffer.from(base64, "base64");
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }

  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Decodes a base64 little-endian PCM16 payload into an Int16Array.
 */
export function base64ToInt16(base64: string): Int16Array {
  const bytes = base64ToBytes(base64);
  if (bytes.byteLength === 0) {
    return new Int16Array(0);
  }

  const evenByteLength = bytes.byteLength - (bytes.byteLength % 2);
  const alignedBuffer = new ArrayBuffer(evenByteLength);
  new Uint8Array(alignedBuffer).set(bytes.subarray(0, evenByteLength));
  return new Int16Array(alignedBuffer);
}

/**
 * Computes a speech-scaled 0..1 RMS amplitude from time-domain Float32 samples.
 */
export function computeRmsAmplitude(samples: Float32Array): number {
  if (samples.length === 0) return 0;

  let sumSquares = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    sumSquares += s * s;
  }

  const rms = Math.sqrt(sumSquares / samples.length);
  if (rms <= RMS_NOISE_FLOOR) {
    return 0;
  }

  return clamp01((rms - RMS_NOISE_FLOOR) * RMS_GAIN);
}

const CAPTURE_WORKLET_SOURCE = `
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.chunkSize = ${INPUT_WORKLET_CHUNK_SAMPLES};
    this.buffer = new Float32Array(this.chunkSize);
    this.offset = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const channel = input[0];

    for (let i = 0; i < channel.length; i++) {
      this.buffer[this.offset++] = channel[i];
      if (this.offset >= this.chunkSize) {
        const copy = new Float32Array(this.buffer);
        this.port.postMessage(copy.buffer, [copy.buffer]);
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor("pcm-capture-processor", PcmCaptureProcessor);
`;

const BLUETOOTH_MIC_LABEL_RE =
  /bluetooth|airpods|buds|hands-free|hfp|hsp|headset|bose|sony wh|jabra/i;

function isBluetoothMicLabel(label: string): boolean {
  return BLUETOOTH_MIC_LABEL_RE.test(label);
}

/**
 * Selects a non-Bluetooth microphone deviceId when available so Bluetooth
 * headphones stay in high-quality A2DP stereo output mode instead of HFP.
 */
export async function selectPreferredMicDeviceId(): Promise<
  string | undefined
> {
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices?.enumerateDevices
  ) {
    return undefined;
  }

  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const audioInputs = devices.filter(
      (d) => d.kind === "audioinput" && d.deviceId && d.deviceId !== "default"
    );
    if (audioInputs.length === 0) {
      return undefined;
    }

    const nonBluetooth = audioInputs.find(
      (d) => d.label && !isBluetoothMicLabel(d.label)
    );
    return nonBluetooth?.deviceId;
  } catch {
    return undefined;
  }
}

/**
 * Acquires a mono microphone MediaStream, prioritizing non-Bluetooth inputs
 * to prevent Bluetooth headphones from downgrading from A2DP to HFP mono.
 */
export async function acquirePreferredMicrophoneStream(
  extraConstraints: MediaTrackConstraints = {}
): Promise<MediaStream> {
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices?.getUserMedia
  ) {
    throw new Error("Microphone capture is not supported in this browser.");
  }

  const baseAudio: MediaTrackConstraints = {
    channelCount: 1,
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
    ...extraConstraints,
  };

  const preferredId = await selectPreferredMicDeviceId();
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: preferredId
      ? { ...baseAudio, deviceId: { ideal: preferredId } }
      : baseAudio,
  });

  // If labels were hidden pre-permission and we landed on a Bluetooth mic,
  // check once more now that permission is granted and swap if a non-BT mic exists.
  const activeTrack = stream.getAudioTracks()[0];
  if (!preferredId && activeTrack && isBluetoothMicLabel(activeTrack.label)) {
    const postGrantId = await selectPreferredMicDeviceId();
    if (postGrantId && postGrantId !== activeTrack.getSettings().deviceId) {
      try {
        const betterStream = await navigator.mediaDevices.getUserMedia({
          audio: { ...baseAudio, deviceId: { exact: postGrantId } },
        });
        for (const t of stream.getTracks()) t.stop();
        return betterStream;
      } catch {
        // Keep the original stream if re-acquisition fails
      }
    }
  }

  return stream;
}

export interface MicrophoneCaptureOptions {
  initialMuted?: boolean;
  onChunk: (pcm16: Int16Array, base64: string) => void;
  onBargeIn?: () => void;
  onError?: (error: Error) => void;
  noiseProfile?: NoiseCalibrationProfile;
  echoGuard?: AcousticEchoGuard;
  isPatientSpeaking?: () => boolean;
  gateBleedDuringPlayback?: boolean;
  onMeter?: (snapshot: NoiseMeterSnapshot) => void;
}

/**
 * Captures 16kHz mono PCM from the browser microphone with AEC/NS and Push-to-Talk mute gating.
 */
export class MicrophoneCapture {
  private readonly options: MicrophoneCaptureOptions;
  private stream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private scriptProcessor: ScriptProcessorNode | null = null;
  private muteGain: GainNode | null = null;
  private workletUrl: string | null = null;
  private calibrationListenerCleanup: (() => void) | null = null;
  private contextStateCleanup: (() => void) | null = null;
  private preRollFrames: Float32Array[] = [];
  private wasSpeechDetected = false;
  private _muted: boolean;
  private stopped = false;

  constructor(options: MicrophoneCaptureOptions) {
    this.options = options;
    this._muted = Boolean(options.initialMuted);
  }

  get isMuted(): boolean {
    return this._muted;
  }

  async start(): Promise<void> {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      throw new Error("Microphone capture is not supported in this browser.");
    }

    this.stopped = false;

    if (isMobileBrowser() && !this._muted) {
      activatePlayAndRecordAudioSession();
    }

    const stream = await acquirePreferredMicrophoneStream({
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    });

    if (this.stopped) {
      for (const track of stream.getTracks()) track.stop();
      return;
    }

    this.stream = stream;
    this.applyTrackMuteState();

    // Use the OS native sample rate (do NOT force 16000 Hz) so the audio HAL
    // never re-clocks or switches hardware routes mid-session; resampleFloat32
    // converts cleanly to TARGET_INPUT_SAMPLE_RATE.
    const AudioCtx = getAudioContextConstructor();
    const ctx = new AudioCtx();
    this.audioContext = ctx;

    const handleStateChange = () => {
      if (this.stopped || !this.audioContext) return;
      if (isAudioContextPausedState(this.audioContext.state)) {
        void this.audioContext.resume().catch(() => {});
      }
    };
    ctx.addEventListener?.("statechange", handleStateChange);
    this.contextStateCleanup = () => {
      ctx.removeEventListener?.("statechange", handleStateChange);
    };

    if (isAudioContextPausedState(ctx.state)) {
      await ctx.resume();
    }

    if (this.stopped) {
      await this.stop();
      return;
    }

    const source = ctx.createMediaStreamSource(stream);
    this.sourceNode = source;

    const silentGain = ctx.createGain();
    silentGain.gain.value = 0;
    this.muteGain = silentGain;

    const ownsEchoGuard = !this.options.echoGuard;
    const echoGuard =
      this.options.echoGuard ??
      (this.options.noiseProfile ||
      this.options.onMeter ||
      this.options.gateBleedDuringPlayback ||
      this.options.isPatientSpeaking
        ? new AcousticEchoGuard(
            this.options.noiseProfile ?? DEFAULT_CALIBRATION_PROFILE
          )
        : null);

    if (
      echoGuard &&
      ownsEchoGuard &&
      typeof window !== "undefined" &&
      typeof window.addEventListener === "function"
    ) {
      const handleCalibrationUpdate = (event: Event) => {
        const detail = (event as CustomEvent<NoiseCalibrationProfile>).detail;
        if (detail && typeof detail.vadThresholdRms === "number") {
          echoGuard.updateProfile(detail);
          echoGuard.reset();
        }
      };
      window.addEventListener(
        CALIBRATION_UPDATED_EVENT,
        handleCalibrationUpdate
      );
      this.calibrationListenerCleanup = () => {
        window.removeEventListener(
          CALIBRATION_UPDATED_EVENT,
          handleCalibrationUpdate
        );
      };
    }

    let wasBargeInAllowed = false;
    this.preRollFrames = [];
    this.wasSpeechDetected = false;

    const sendAudioFrame = (frame: Float32Array) => {
      const resampled = resampleFloat32(
        frame,
        ctx.sampleRate,
        TARGET_INPUT_SAMPLE_RATE
      );
      const pcm16 = float32ToInt16Pcm(resampled);
      const base64 = int16ToBase64(pcm16);
      this.options.onChunk(pcm16, base64);
    };

    const emitSamples = (rawSamples: Float32Array) => {
      if (this.stopped || this._muted) return;

      let samplesToSend = rawSamples;

      if (echoGuard) {
        const rawRms = computeRawRms(rawSamples);
        const nowMs =
          typeof performance !== "undefined" ? performance.now() : Date.now();
        const isPatientSpeaking = this.options.isPatientSpeaking?.() ?? false;
        const decision = echoGuard.evaluateFrame(
          rawRms,
          nowMs,
          isPatientSpeaking
        );

        if (this.options.onMeter) {
          const profile = echoGuard.getProfile();
          this.options.onMeter({
            rms: rawRms,
            db: rmsToDb(rawRms),
            noiseFloorRms: profile.baselineRms,
            noiseFloorDb: profile.noiseFloorDb,
            effectiveThresholdRms: decision.effectiveThresholdRms,
            effectiveThresholdDb: decision.effectiveThresholdDb,
            isPatientSpeaking,
            speechDetected: decision.speechDetected,
            bargeInAllowed: decision.bargeInAllowed,
            echoGuardActive: decision.echoGuardActive,
            sustainedSpeechMs: decision.sustainedSpeechMs,
            rejectedBursts: decision.rejectedBursts,
            bands: profile.spectralFloor,
          });
        }

        if (isPatientSpeaking && decision.bargeInAllowed) {
          if (!wasBargeInAllowed) {
            wasBargeInAllowed = true;
            this.options.onBargeIn?.();
          }
        } else {
          wasBargeInAllowed = false;
        }

        if (
          this.options.gateBleedDuringPlayback &&
          isPatientSpeaking &&
          !decision.bargeInAllowed
        ) {
          this.preRollFrames.length = 0;
          this.wasSpeechDetected = false;
          return;
        }

        if (isPatientSpeaking) {
          this.preRollFrames.length = 0;
        }

        // Zero out idle silence frames completely so ambient background voices
        // never bleed into Gemini's native-audio input stream, while buffering
        // a short pre-roll ring so the speech onset is never clipped.
        if (!isPatientSpeaking && !decision.speechDetected) {
          this.preRollFrames.push(new Float32Array(rawSamples));
          if (this.preRollFrames.length > MAX_PRE_ROLL_FRAMES) {
            this.preRollFrames.shift();
          }
          this.wasSpeechDetected = false;
          samplesToSend = zeroIdleSilenceFrame(rawSamples);
        } else if (decision.speechDetected) {
          if (!this.wasSpeechDetected && this.preRollFrames.length > 0) {
            for (const buffered of this.preRollFrames) {
              sendAudioFrame(buffered);
            }
            this.preRollFrames.length = 0;
          }
          this.wasSpeechDetected = true;
        }
      }

      sendAudioFrame(samplesToSend);
    };

    if (typeof AudioWorkletNode !== "undefined" && ctx.audioWorklet) {
      try {
        const blob = new Blob([CAPTURE_WORKLET_SOURCE], {
          type: "application/javascript",
        });
        const workletUrl = URL.createObjectURL(blob);
        this.workletUrl = workletUrl;
        await ctx.audioWorklet.addModule(workletUrl);

        if (this.stopped) {
          await this.stop();
          return;
        }

        const worklet = new AudioWorkletNode(ctx, "pcm-capture-processor");
        worklet.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
          emitSamples(new Float32Array(event.data));
        };
        this.workletNode = worklet;
        source.connect(worklet);
        worklet.connect(silentGain);
        silentGain.connect(ctx.destination);
        return;
      } catch {
        this.revokeWorkletUrl();
        // Fall through to ScriptProcessorNode fallback
      }
    }

    const processor = ctx.createScriptProcessor(2048, 1, 1);
    processor.onaudioprocess = (event: AudioProcessingEvent) => {
      const channelData = event.inputBuffer.getChannelData(0);
      emitSamples(new Float32Array(channelData));
    };
    this.scriptProcessor = processor;
    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(ctx.destination);
  }

  setMuted(muted: boolean): void {
    this._muted = muted;
    if (muted) {
      this.preRollFrames = [];
      this.wasSpeechDetected = false;
    }
    this.applyTrackMuteState();
  }

  private applyTrackMuteState(): void {
    if (!this.stream) return;
    for (const track of this.stream.getAudioTracks()) {
      track.enabled = !this._muted;
    }
  }

  private revokeWorkletUrl(): void {
    if (this.workletUrl) {
      URL.revokeObjectURL(this.workletUrl);
      this.workletUrl = null;
    }
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.preRollFrames = [];
    this.wasSpeechDetected = false;

    if (this.calibrationListenerCleanup) {
      this.calibrationListenerCleanup();
      this.calibrationListenerCleanup = null;
    }

    if (this.contextStateCleanup) {
      this.contextStateCleanup();
      this.contextStateCleanup = null;
    }

    if (this.workletNode) {
      this.workletNode.port.onmessage = null;
      this.workletNode.disconnect();
      this.workletNode = null;
    }

    if (this.scriptProcessor) {
      this.scriptProcessor.onaudioprocess = null;
      this.scriptProcessor.disconnect();
      this.scriptProcessor = null;
    }

    if (this.sourceNode) {
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }

    if (this.muteGain) {
      this.muteGain.disconnect();
      this.muteGain = null;
    }

    this.revokeWorkletUrl();

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }

    if (this.audioContext) {
      const ctx = this.audioContext;
      this.audioContext = null;
      if (ctx.state !== "closed") {
        await ctx.close().catch(() => {});
      }
    }

    if (isMobileBrowser()) {
      restorePlaybackAudioSession();
    }
  }
}

/**
 * Gapless PCM AudioContext queue with dynamic sample-rate handling, mobile
 * loudspeaker routing, instant barge-in interrupt, and rAF RMS metering.
 */
export class PcmAudioPlayer {
  private readonly onAmplitude?: (amplitude: number) => void;
  private readonly onBands?: (bands: AudioVisemeBands) => void;
  private audioContext: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private mediaStreamDestination: MediaStreamAudioDestinationNode | null = null;
  private speakerElementHandle: SpeakerAudioElementHandle | null = null;
  private analyserData: Float32Array<ArrayBuffer> | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private readonly bandSmoother = new AudioBandSmoother();
  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private rafId: number | null = null;
  private lastEmittedAmplitude = -1;
  private lastEmittedSilent = false;
  private disposed = false;
  private interruptEpoch = 0;
  private _muted = false;
  private gestureUnlockCleanup: (() => void) | null = null;
  private contextStateCleanup: (() => void) | null = null;
  private oddByteCarryover: number | null = null;

  constructor(
    onAmplitude?: (amplitude: number) => void,
    onBands?: (bands: AudioVisemeBands) => void
  ) {
    this.onAmplitude = onAmplitude;
    this.onBands = onBands;
  }

  get isPlaying(): boolean {
    return this.activeSources.size > 0;
  }

  get isMuted(): boolean {
    return this._muted;
  }

  setMuted(muted: boolean): void {
    this._muted = muted;
    if (this.masterGain) {
      this.masterGain.gain.value = muted ? 0 : 1;
    }
    if (this.speakerElementHandle) {
      this.speakerElementHandle.element.muted = muted;
    }
  }

  private isPlaybackFullyUnlocked(): boolean {
    if (!this.audioContext || this.audioContext.state !== "running") {
      return false;
    }
    if (
      this.speakerElementHandle &&
      this.speakerElementHandle.element.paused
    ) {
      return false;
    }
    return true;
  }

  resumePlayback(): void {
    if (this.disposed) return;
    if (
      this.audioContext &&
      isAudioContextPausedState(this.audioContext.state)
    ) {
      void this.audioContext
        .resume()
        .then(() => {
          if (this.isPlaybackFullyUnlocked()) {
            this.removeGestureUnlockListeners();
          }
        })
        .catch(() => {});
    }
    if (
      this.speakerElementHandle &&
      this.speakerElementHandle.element.paused &&
      !this._muted
    ) {
      void this.speakerElementHandle.element
        .play()
        .then(() => {
          if (this.isPlaybackFullyUnlocked()) {
            this.removeGestureUnlockListeners();
          }
        })
        .catch(() => {});
    }
    if (this.isPlaybackFullyUnlocked()) {
      this.removeGestureUnlockListeners();
    }
  }

  private installGestureUnlockListeners(): void {
    if (
      this.disposed ||
      this.gestureUnlockCleanup ||
      typeof window === "undefined"
    ) {
      return;
    }
    const unlock = () => {
      this.resumePlayback();
    };
    window.addEventListener("pointerdown", unlock, { passive: true });
    window.addEventListener("keydown", unlock, { passive: true });
    window.addEventListener("click", unlock, { passive: true });
    this.gestureUnlockCleanup = () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      window.removeEventListener("click", unlock);
    };
  }

  private removeGestureUnlockListeners(): void {
    if (this.gestureUnlockCleanup) {
      this.gestureUnlockCleanup();
      this.gestureUnlockCleanup = null;
    }
  }

  async ensureReady(): Promise<void> {
    if (this.disposed) return;

    if (!this.audioContext) {
      const AudioCtx = getAudioContextConstructor();
      const ctx = new AudioCtx();

      const gain = ctx.createGain();
      gain.gain.value = this._muted ? 0 : 1;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = ANALYSER_FFT_SIZE;
      analyser.smoothingTimeConstant = 0.35;

      gain.connect(analyser);

      let routedViaSpeakerElement = false;
      if (
        isMobileBrowser() &&
        typeof ctx.createMediaStreamDestination === "function" &&
        typeof document !== "undefined"
      ) {
        let speakerHandle: SpeakerAudioElementHandle | null = null;
        try {
          const streamDest = ctx.createMediaStreamDestination();
          speakerHandle = createSpeakerAudioElement({
            muted: this._muted,
          });
          speakerHandle.element.srcObject = streamDest.stream;
          analyser.connect(streamDest);
          this.mediaStreamDestination = streamDest;
          this.speakerElementHandle = speakerHandle;
          void speakerHandle.setSinkToSpeaker();
          void speakerHandle.element.play().catch(() => {
            this.installGestureUnlockListeners();
          });
          routedViaSpeakerElement = true;
        } catch {
          this.mediaStreamDestination = null;
          if (this.speakerElementHandle) {
            this.speakerElementHandle.cleanup();
            this.speakerElementHandle = null;
          } else if (speakerHandle) {
            speakerHandle.cleanup();
          }
        }
      }

      if (!routedViaSpeakerElement) {
        analyser.connect(ctx.destination);
      }

      const handleStateChange = () => {
        if (this.disposed || !this.audioContext) return;
        if (isAudioContextPausedState(this.audioContext.state)) {
          this.installGestureUnlockListeners();
          this.resumePlayback();
        }
      };
      ctx.addEventListener?.("statechange", handleStateChange);
      this.contextStateCleanup = () => {
        ctx.removeEventListener?.("statechange", handleStateChange);
      };

      this.audioContext = ctx;
      this.masterGain = gain;
      this.analyser = analyser;
      this.analyserData = new Float32Array(
        new ArrayBuffer(analyser.fftSize * Float32Array.BYTES_PER_ELEMENT)
      );
      this.freqData = new Uint8Array(
        new ArrayBuffer(analyser.frequencyBinCount)
      );
      this.startAmplitudeLoop();
    }

    if (isAudioContextPausedState(this.audioContext.state)) {
      let timer: ReturnType<typeof setTimeout> | null = null;
      try {
        await Promise.race([
          this.audioContext.resume().catch(() => {}),
          new Promise<void>((resolve) => {
            timer = setTimeout(resolve, AUDIO_RESUME_TIMEOUT_MS);
          }),
        ]);
      } finally {
        if (timer !== null) {
          clearTimeout(timer);
        }
      }

      if (this.audioContext && !this.isPlaybackFullyUnlocked()) {
        this.installGestureUnlockListeners();
      }
    } else if (this.audioContext && !this.isPlaybackFullyUnlocked()) {
      this.installGestureUnlockListeners();
    }
  }

  enqueueBase64Pcm16(
    base64: string,
    sampleRate: number = TARGET_OUTPUT_SAMPLE_RATE
  ): void {
    if (this.disposed || !base64) return;
    const bytes = base64ToBytes(base64);
    if (bytes.byteLength === 0) return;

    let combined: Uint8Array;
    if (this.oddByteCarryover !== null) {
      combined = new Uint8Array(bytes.byteLength + 1);
      combined[0] = this.oddByteCarryover;
      combined.set(bytes, 1);
      this.oddByteCarryover = null;
    } else {
      combined = bytes;
    }

    if (combined.byteLength % 2 === 1) {
      this.oddByteCarryover = combined[combined.byteLength - 1];
      combined = combined.subarray(0, combined.byteLength - 1);
    }

    if (combined.byteLength < 2) {
      return;
    }

    const alignedBuffer = new ArrayBuffer(combined.byteLength);
    new Uint8Array(alignedBuffer).set(combined);
    const pcm16 = new Int16Array(alignedBuffer);
    this.enqueuePcm16(pcm16, sampleRate);
  }

  enqueuePcm16(
    pcm16: Int16Array,
    sampleRate: number = TARGET_OUTPUT_SAMPLE_RATE
  ): void {
    if (this.disposed || pcm16.length === 0) return;

    const resolvedRate =
      Number.isFinite(sampleRate) &&
      sampleRate >= MIN_PCM_SAMPLE_RATE &&
      sampleRate <= MAX_PCM_SAMPLE_RATE
        ? sampleRate
        : TARGET_OUTPUT_SAMPLE_RATE;

    if (!this.audioContext || !this.masterGain) {
      const epoch = this.interruptEpoch;
      void this.ensureReady().then(() => {
        if (!this.disposed && epoch === this.interruptEpoch) {
          this.schedulePcm16(pcm16, resolvedRate);
        }
      });
      return;
    }

    if (isAudioContextPausedState(this.audioContext.state)) {
      this.resumePlayback();
      this.installGestureUnlockListeners();
    }

    this.schedulePcm16(pcm16, resolvedRate);
  }

  private schedulePcm16(
    pcm16: Int16Array,
    sampleRate: number = TARGET_OUTPUT_SAMPLE_RATE
  ): void {
    const ctx = this.audioContext;
    const masterGain = this.masterGain;
    if (!ctx || !masterGain || this.disposed || ctx.state === "closed") return;

    if (ctx.state !== "running") {
      this.resumePlayback();
      this.installGestureUnlockListeners();
    }

    const now = ctx.currentTime;
    if (
      ctx.state !== "running" &&
      this.nextStartTime >= now + MAX_PAUSED_SCHEDULE_AHEAD_SEC
    ) {
      return;
    }

    const float32 = int16ToFloat32Pcm(pcm16);
    const audioBuffer = ctx.createBuffer(1, float32.length, sampleRate);
    audioBuffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(masterGain);

    const startAt =
      this.nextStartTime > now + 0.005 ? this.nextStartTime : now + 0.02;
    const nextEnd = startAt + audioBuffer.duration;
    this.nextStartTime =
      ctx.state === "running"
        ? nextEnd
        : Math.min(nextEnd, now + MAX_PAUSED_SCHEDULE_AHEAD_SEC);

    this.activeSources.add(source);
    source.onended = () => {
      this.activeSources.delete(source);
      source.disconnect();
      source.buffer = null;
    };

    source.start(startAt);
  }

  /**
   * Immediately halts all queued and currently playing audio for instant barge-in.
   */
  interrupt(): void {
    this.interruptEpoch++;
    this.oddByteCarryover = null;
    for (const source of Array.from(this.activeSources)) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // Ignore sources that already stopped
      }
      source.disconnect();
      source.buffer = null;
    }
    this.activeSources.clear();
    this.nextStartTime = 0;
    const zero = this.bandSmoother.reset();
    this.emitBands(zero);
  }

  private startAmplitudeLoop(): void {
    if (this.rafId !== null || typeof requestAnimationFrame !== "function") {
      return;
    }

    const tick = () => {
      if (this.disposed) return;

      if (
        this.activeSources.size > 0 &&
        this.analyser &&
        this.analyserData &&
        this.freqData &&
        this.audioContext
      ) {
        this.analyser.getFloatTimeDomainData(this.analyserData);
        this.analyser.getByteFrequencyData(this.freqData);
        const rms = computeRmsAmplitude(this.analyserData);
        const spectrum = computeFrequencyBands(
          this.freqData,
          this.audioContext.sampleRate,
          this.analyser.fftSize
        );
        const smoothed = this.bandSmoother.update({ rms, ...spectrum });
        this.emitBands(smoothed);
      } else {
        const decayed = this.bandSmoother.decay();
        this.emitBands(decayed);
      }

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private emitBands(bands: AudioVisemeBands): void {
    const isSilent =
      bands.rms === 0 && bands.low === 0 && bands.mid === 0 && bands.high === 0;
    if (isSilent && this.lastEmittedSilent) return;
    this.lastEmittedSilent = isSilent;

    if (this.onBands) {
      this.onBands(bands);
    }
    if (this.onAmplitude) {
      if (!(bands.rms === 0 && this.lastEmittedAmplitude === 0)) {
        this.lastEmittedAmplitude = bands.rms;
        this.onAmplitude(bands.rms);
      }
    }
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    this.oddByteCarryover = null;
    this.removeGestureUnlockListeners();

    if (this.contextStateCleanup) {
      this.contextStateCleanup();
      this.contextStateCleanup = null;
    }

    if (this.rafId !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.interrupt();

    if (this.masterGain) {
      this.masterGain.disconnect();
      this.masterGain = null;
    }

    if (this.analyser) {
      this.analyser.disconnect();
      this.analyser = null;
    }

    if (this.mediaStreamDestination) {
      this.mediaStreamDestination.disconnect();
      this.mediaStreamDestination = null;
    }

    if (this.speakerElementHandle) {
      this.speakerElementHandle.cleanup();
      this.speakerElementHandle = null;
    }

    this.analyserData = null;
    this.freqData = null;

    if (this.audioContext) {
      const ctx = this.audioContext;
      this.audioContext = null;
      if (ctx.state !== "closed") {
        await ctx.close().catch(() => {});
      }
    }
  }
}

/**
 * Computes smoothed 0..1 RMS + 3-band speech spectrum from a remote WebRTC MediaStream via AnalyserNode.
 */
export class MediaStreamAmplitudeMonitor {
  private readonly onAmplitude: (amplitude: number) => void;
  private readonly onBands?: (bands: AudioVisemeBands) => void;
  private audioContext: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserData: Float32Array<ArrayBuffer> | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private readonly bandSmoother = new AudioBandSmoother();
  private rafId: number | null = null;
  private lastEmittedAmplitude = -1;
  private lastEmittedSilent = false;
  private stopped = false;

  constructor(
    stream: MediaStream,
    onAmplitude: (amplitude: number) => void,
    onBands?: (bands: AudioVisemeBands) => void
  ) {
    this.onAmplitude = onAmplitude;
    this.onBands = onBands;

    const AudioCtx = getAudioContextConstructor();
    const ctx = new AudioCtx();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = ANALYSER_FFT_SIZE;
    analyser.smoothingTimeConstant = 0.35;

    // Intentionally do not connect to ctx.destination; <audio> plays the WebRTC stream.
    source.connect(analyser);

    this.audioContext = ctx;
    this.sourceNode = source;
    this.analyser = analyser;
    this.analyserData = new Float32Array(
      new ArrayBuffer(analyser.fftSize * Float32Array.BYTES_PER_ELEMENT)
    );
    this.freqData = new Uint8Array(
      new ArrayBuffer(analyser.frequencyBinCount)
    );

    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }

    this.startLoop();
  }

  private startLoop(): void {
    if (typeof requestAnimationFrame !== "function") return;

    const tick = () => {
      if (this.stopped) return;

      if (
        this.analyser &&
        this.analyserData &&
        this.freqData &&
        this.audioContext
      ) {
        this.analyser.getFloatTimeDomainData(this.analyserData);
        this.analyser.getByteFrequencyData(this.freqData);
        const rms = computeRmsAmplitude(this.analyserData);
        const spectrum = computeFrequencyBands(
          this.freqData,
          this.audioContext.sampleRate,
          this.analyser.fftSize
        );
        const smoothed = this.bandSmoother.update({ rms, ...spectrum });
        const isSilent =
          smoothed.rms === 0 &&
          smoothed.low === 0 &&
          smoothed.mid === 0 &&
          smoothed.high === 0;

        if (!(isSilent && this.lastEmittedSilent)) {
          this.lastEmittedSilent = isSilent;
          this.onBands?.(smoothed);
          if (!(smoothed.rms === 0 && this.lastEmittedAmplitude === 0)) {
            this.lastEmittedAmplitude = smoothed.rms;
            this.onAmplitude(smoothed.rms);
          }
        }
      }

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  async stop(): Promise<void> {
    this.stopped = true;

    if (this.rafId !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    if (this.sourceNode) {
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }

    if (this.analyser) {
      this.analyser.disconnect();
      this.analyser = null;
    }

    this.analyserData = null;
    this.freqData = null;
    const zero = this.bandSmoother.reset();

    if (!this.lastEmittedSilent) {
      this.lastEmittedSilent = true;
      this.onBands?.(zero);
    }

    if (this.lastEmittedAmplitude !== 0) {
      this.lastEmittedAmplitude = 0;
      this.onAmplitude(0);
    }

    if (this.audioContext) {
      const ctx = this.audioContext;
      this.audioContext = null;
      if (ctx.state !== "closed") {
        await ctx.close().catch(() => {});
      }
    }
  }
}

function getAudioContextConstructor(): typeof AudioContext {
  const win = globalThis as typeof globalThis & {
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctor = win.AudioContext ?? win.webkitAudioContext;
  if (!Ctor) {
    throw new Error("Web Audio API AudioContext is unavailable in this browser.");
  }
  return Ctor;
}

export interface AmbientNoiseMonitorOptions {
  stream?: MediaStream;
  echoGuard?: AcousticEchoGuard;
  profile?: NoiseCalibrationProfile;
  isPatientSpeaking?: () => boolean;
  onMeter: (snapshot: NoiseMeterSnapshot) => void;
  onError?: (error: Error) => void;
}

/**
 * Monitors live microphone ambient noise, spectral floor, and AcousticEchoGuard
 * barge-in decisions without interfering with active WebRTC/WebSocket adapters.
 */
export class AmbientNoiseMonitor {
  private readonly options: AmbientNoiseMonitorOptions;
  private readonly echoGuard: AcousticEchoGuard;
  private stream: MediaStream | null = null;
  private ownsStream = false;
  private audioContext: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private timeData: Float32Array<ArrayBuffer> | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private stopped = false;

  constructor(options: AmbientNoiseMonitorOptions) {
    this.options = options;
    this.echoGuard =
      options.echoGuard ??
      new AcousticEchoGuard(options.profile ?? DEFAULT_CALIBRATION_PROFILE);
  }

  updateProfile(profile: NoiseCalibrationProfile): void {
    this.echoGuard.updateProfile(profile);
  }

  getStream(): MediaStream | null {
    return this.stream;
  }

  async start(): Promise<void> {
    this.stopped = false;
    try {
      const stream =
        this.options.stream ??
        ((this.ownsStream = true), await acquirePreferredMicrophoneStream());

      if (this.stopped) {
        if (this.ownsStream) {
          for (const t of stream.getTracks()) t.stop();
        }
        return;
      }

      this.stream = stream;
      const AudioCtx = getAudioContextConstructor();
      const ctx = new AudioCtx();
      if (ctx.state === "suspended") {
        await ctx.resume();
      }

      if (this.stopped) {
        if (ctx.state !== "closed") await ctx.close().catch(() => {});
        return;
      }

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = ANALYSER_FFT_SIZE;
      analyser.smoothingTimeConstant = 0.25;
      source.connect(analyser);

      this.audioContext = ctx;
      this.sourceNode = source;
      this.analyser = analyser;
      this.timeData = new Float32Array(
        new ArrayBuffer(analyser.fftSize * Float32Array.BYTES_PER_ELEMENT)
      );
      this.freqData = new Uint8Array(
        new ArrayBuffer(analyser.frequencyBinCount)
      );

      this.intervalId = setInterval(() => {
        if (
          this.stopped ||
          !this.analyser ||
          !this.timeData ||
          !this.freqData ||
          !this.audioContext
        ) {
          return;
        }
        this.analyser.getFloatTimeDomainData(this.timeData);
        this.analyser.getByteFrequencyData(this.freqData);

        const rms = computeRawRms(this.timeData);
        const bands = computeRawSpectralBands(
          this.freqData,
          this.audioContext.sampleRate,
          this.analyser.fftSize
        );
        const isPatientSpeaking = this.options.isPatientSpeaking?.() ?? false;
        const nowMs =
          typeof performance !== "undefined" ? performance.now() : Date.now();
        const decision = this.echoGuard.evaluateFrame(
          rms,
          nowMs,
          isPatientSpeaking
        );
        const profile = this.echoGuard.getProfile();

        this.options.onMeter({
          rms,
          db: rmsToDb(rms),
          noiseFloorRms: profile.baselineRms,
          noiseFloorDb: profile.noiseFloorDb,
          effectiveThresholdRms: decision.effectiveThresholdRms,
          effectiveThresholdDb: decision.effectiveThresholdDb,
          isPatientSpeaking,
          speechDetected: decision.speechDetected,
          bargeInAllowed: decision.bargeInAllowed,
          echoGuardActive: decision.echoGuardActive,
          sustainedSpeechMs: decision.sustainedSpeechMs,
          rejectedBursts: decision.rejectedBursts,
          bands,
        });
      }, 40);
    } catch (err) {
      const errorObj =
        err instanceof Error
          ? err
          : new Error("Failed to start ambient noise monitor.");
      this.options.onError?.(errorObj);
      throw errorObj;
    }
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.intervalId !== null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    if (this.sourceNode) {
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }
    if (this.analyser) {
      this.analyser.disconnect();
      this.analyser = null;
    }
    this.timeData = null;
    this.freqData = null;
    if (this.ownsStream && this.stream) {
      for (const t of this.stream.getTracks()) t.stop();
    }
    this.stream = null;
    if (this.audioContext) {
      const ctx = this.audioContext;
      this.audioContext = null;
      if (ctx.state !== "closed") {
        await ctx.close().catch(() => {});
      }
    }
  }
}
