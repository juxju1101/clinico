export const TARGET_INPUT_SAMPLE_RATE = 16000;
export const TARGET_OUTPUT_SAMPLE_RATE = 24000;

const INPUT_WORKLET_CHUNK_SAMPLES = 1024;
const BASE64_CHUNK_SIZE = 0x8000;
const RMS_GAIN = 3.2;
const RMS_NOISE_FLOOR = 0.01;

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

/**
 * Decodes a base64 little-endian PCM16 payload into an Int16Array.
 */
export function base64ToInt16(base64: string): Int16Array {
  if (!base64) {
    return new Int16Array(0);
  }

  let bytes: Uint8Array;
  if (typeof atob !== "function") {
    const buf = Buffer.from(base64, "base64");
    bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  } else {
    const binary = atob(base64);
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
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
  if (rms < RMS_NOISE_FLOOR) {
    return 0;
  }

  return Math.min(1, rms * RMS_GAIN);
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
  onError?: (error: Error) => void;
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

    const stream = await acquirePreferredMicrophoneStream({
      sampleRate: { ideal: TARGET_INPUT_SAMPLE_RATE },
    });

    if (this.stopped) {
      for (const track of stream.getTracks()) track.stop();
      return;
    }

    this.stream = stream;
    this.applyTrackMuteState();

    const AudioCtx = getAudioContextConstructor();
    let ctx: AudioContext;
    try {
      ctx = new AudioCtx({ sampleRate: TARGET_INPUT_SAMPLE_RATE });
    } catch {
      ctx = new AudioCtx();
    }
    this.audioContext = ctx;

    if (ctx.state === "suspended") {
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

    const emitSamples = (rawSamples: Float32Array) => {
      if (this.stopped || this._muted) return;
      const resampled = resampleFloat32(
        rawSamples,
        ctx.sampleRate,
        TARGET_INPUT_SAMPLE_RATE
      );
      const pcm16 = float32ToInt16Pcm(resampled);
      const base64 = int16ToBase64(pcm16);
      this.options.onChunk(pcm16, base64);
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
  }
}

/**
 * Gapless 24kHz PCM AudioContext queue with instant barge-in interrupt and rAF RMS metering.
 */
export class PcmAudioPlayer {
  private readonly onAmplitude?: (amplitude: number) => void;
  private audioContext: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserData: Float32Array<ArrayBuffer> | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private rafId: number | null = null;
  private lastEmittedAmplitude = -1;
  private disposed = false;

  constructor(onAmplitude?: (amplitude: number) => void) {
    this.onAmplitude = onAmplitude;
  }

  async ensureReady(): Promise<void> {
    if (this.disposed) return;

    if (!this.audioContext) {
      const AudioCtx = getAudioContextConstructor();
      const ctx = new AudioCtx();

      const gain = ctx.createGain();
      gain.gain.value = 1;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.4;

      gain.connect(analyser);
      analyser.connect(ctx.destination);

      this.audioContext = ctx;
      this.masterGain = gain;
      this.analyser = analyser;
      this.analyserData = new Float32Array(
        new ArrayBuffer(analyser.fftSize * Float32Array.BYTES_PER_ELEMENT)
      );
      this.startAmplitudeLoop();
    }

    if (this.audioContext.state === "suspended") {
      await this.audioContext.resume();
    }
  }

  enqueueBase64Pcm16(base64: string): void {
    const pcm16 = base64ToInt16(base64);
    if (pcm16.length === 0) return;
    this.enqueuePcm16(pcm16);
  }

  enqueuePcm16(pcm16: Int16Array): void {
    if (this.disposed || pcm16.length === 0) return;

    if (!this.audioContext || !this.masterGain) {
      void this.ensureReady().then(() => {
        if (!this.disposed) {
          this.schedulePcm16(pcm16);
        }
      });
      return;
    }

    if (this.audioContext.state === "suspended") {
      void this.audioContext.resume();
    }

    this.schedulePcm16(pcm16);
  }

  private schedulePcm16(pcm16: Int16Array): void {
    const ctx = this.audioContext;
    const masterGain = this.masterGain;
    if (!ctx || !masterGain || this.disposed) return;

    const float32 = int16ToFloat32Pcm(pcm16);
    const audioBuffer = ctx.createBuffer(
      1,
      float32.length,
      TARGET_OUTPUT_SAMPLE_RATE
    );
    audioBuffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(masterGain);

    const now = ctx.currentTime;
    const startAt =
      this.nextStartTime > now + 0.005 ? this.nextStartTime : now + 0.02;
    this.nextStartTime = startAt + audioBuffer.duration;

    this.activeSources.add(source);
    source.onended = () => {
      this.activeSources.delete(source);
      source.disconnect();
    };

    source.start(startAt);
  }

  /**
   * Immediately halts all queued and currently playing audio for instant barge-in.
   */
  interrupt(): void {
    for (const source of Array.from(this.activeSources)) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // Ignore sources that already stopped
      }
      source.disconnect();
    }
    this.activeSources.clear();
    this.nextStartTime = 0;
    this.emitAmplitude(0);
  }

  private startAmplitudeLoop(): void {
    if (this.rafId !== null || typeof requestAnimationFrame !== "function") {
      return;
    }

    const tick = () => {
      if (this.disposed) return;

      if (this.activeSources.size > 0 && this.analyser && this.analyserData) {
        this.analyser.getFloatTimeDomainData(this.analyserData);
        this.emitAmplitude(computeRmsAmplitude(this.analyserData));
      } else {
        this.emitAmplitude(0);
      }

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private emitAmplitude(amplitude: number): void {
    if (!this.onAmplitude) return;
    if (amplitude === 0 && this.lastEmittedAmplitude === 0) return;
    this.lastEmittedAmplitude = amplitude;
    this.onAmplitude(amplitude);
  }

  async dispose(): Promise<void> {
    this.disposed = true;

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

    this.analyserData = null;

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
 * Computes 0..1 RMS lip-sync amplitude from a remote WebRTC MediaStream via AnalyserNode.
 */
export class MediaStreamAmplitudeMonitor {
  private readonly onAmplitude: (amplitude: number) => void;
  private audioContext: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserData: Float32Array<ArrayBuffer> | null = null;
  private rafId: number | null = null;
  private lastEmittedAmplitude = -1;
  private stopped = false;

  constructor(
    stream: MediaStream,
    onAmplitude: (amplitude: number) => void
  ) {
    this.onAmplitude = onAmplitude;

    const AudioCtx = getAudioContextConstructor();
    const ctx = new AudioCtx();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.4;

    // Intentionally do not connect to ctx.destination; <audio> plays the WebRTC stream.
    source.connect(analyser);

    this.audioContext = ctx;
    this.sourceNode = source;
    this.analyser = analyser;
    this.analyserData = new Float32Array(
      new ArrayBuffer(analyser.fftSize * Float32Array.BYTES_PER_ELEMENT)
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

      if (this.analyser && this.analyserData) {
        this.analyser.getFloatTimeDomainData(this.analyserData);
        const amp = computeRmsAmplitude(this.analyserData);
        if (!(amp === 0 && this.lastEmittedAmplitude === 0)) {
          this.lastEmittedAmplitude = amp;
          this.onAmplitude(amp);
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
