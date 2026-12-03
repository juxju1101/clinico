import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { StartSensitivity, type LiveServerMessage, type Session } from "@google/genai";
import {
  GeminiLiveAdapter,
  PcmAudioPlayer,
  activatePlayAndRecordAudioSession,
  activatePlaybackAudioSession,
  createSpeakerAudioElement,
  int16ToBase64,
  isMobileBrowser,
  parsePcmSampleRate,
  restorePlaybackAudioSession,
  trySelectLoudspeakerSink,
  zeroIdleSilenceFrame,
} from "../../src/modules/voice/index";
import { computeSessionSeed } from "../../src/modules/voice/geminiAdapter";
import { VoiceSessionController } from "../../src/modules/voice/useVoiceSession";
import {
  DEFAULT_GEMINI_LIVE_MODEL,
  FALLBACK_GEMINI_LIVE_MODEL,
  type VoiceAdapter,
  type VoiceAdapterCallbacks,
  type VoiceStatus,
  type VoiceTranscriptEvent,
  type VoiceTranscriptRetractEvent,
} from "../../src/modules/voice/types";

describe("voice hardening — audioIO & sample-rate stability", () => {
  test("parsePcmSampleRate parses ;rate=<N> and falls back cleanly", () => {
    assert.equal(parsePcmSampleRate("audio/pcm;rate=16000"), 16000);
    assert.equal(parsePcmSampleRate("audio/pcm; rate=24000"), 24000);
    assert.equal(parsePcmSampleRate("audio/L16;rate=48000"), 48000);
    assert.equal(parsePcmSampleRate("audio/pcm;RATE=22050"), 22050);

    assert.equal(parsePcmSampleRate("audio/pcm"), 24000);
    assert.equal(parsePcmSampleRate(undefined), 24000);
    assert.equal(parsePcmSampleRate("audio/pcm;rate=999"), 24000);
    assert.equal(parsePcmSampleRate("audio/pcm;rate=999999", 16000), 16000);
  });

  test("zeroIdleSilenceFrame returns all digital zeros instead of 0.05 bleed", () => {
    const input = new Float32Array([0.12, -0.34, 0.56, -0.78]);
    const out = zeroIdleSilenceFrame(input);
    assert.equal(out.length, input.length);
    for (let i = 0; i < out.length; i++) {
      assert.equal(out[i], 0);
    }
  });

  test("PcmAudioPlayer schedules buffers at the parsed chunk sample rate and handles interrupted state", async () => {
    const createdRates: number[] = [];
    let resumeCalls = 0;
    const g = globalThis as unknown as Record<string, unknown>;
    const prevAudioContext = g.AudioContext;

    class MockAudioContext {
      state = "interrupted";
      sampleRate = 48000;
      currentTime = 0;
      destination = {};
      private listeners = new Map<string, Set<() => void>>();

      addEventListener(type: string, fn: () => void) {
        if (!this.listeners.has(type)) this.listeners.set(type, new Set());
        this.listeners.get(type)?.add(fn);
      }
      removeEventListener(type: string, fn: () => void) {
        this.listeners.get(type)?.delete(fn);
      }
      async resume() {
        resumeCalls += 1;
        this.state = "running";
      }
      async close() {
        this.state = "closed";
      }
      createGain() {
        return { gain: { value: 1 }, connect() {}, disconnect() {} };
      }
      createAnalyser() {
        return {
          fftSize: 1024,
          frequencyBinCount: 512,
          smoothingTimeConstant: 0.35,
          connect() {},
          disconnect() {},
          getFloatTimeDomainData() {},
          getByteFrequencyData() {},
        };
      }
      createBuffer(_channels: number, length: number, sampleRate: number) {
        createdRates.push(sampleRate);
        const buf = new Float32Array(length);
        return {
          duration: length / sampleRate,
          getChannelData: () => buf,
        };
      }
      createBufferSource() {
        return {
          buffer: null,
          onended: null as null | (() => void),
          connect() {},
          disconnect() {},
          start() {},
          stop() {},
        };
      }
    }

    g.AudioContext = MockAudioContext;
    try {
      const player = new PcmAudioPlayer();
      await player.ensureReady();
      assert.ok(resumeCalls >= 1, "expected resume() on interrupted state");

      const chunk = new Int16Array([1000, -1000, 500, -500]);
      player.enqueuePcm16(chunk, 16000);
      player.enqueuePcm16(chunk, 24000);

      assert.deepEqual(createdRates, [16000, 24000]);
      await player.dispose();
    } finally {
      g.AudioContext = prevAudioContext;
    }
  });
});

describe("voice hardening — mobile audio routing", () => {
  test("isMobileBrowser detects iOS, iPadOS, and Android while excluding desktop", () => {
    assert.equal(
      isMobileBrowser(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15"
      ),
      true
    );
    assert.equal(
      isMobileBrowser(
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36"
      ),
      true
    );
    assert.equal(
      isMobileBrowser("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5),
      true
    );
    assert.equal(
      isMobileBrowser("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0),
      false
    );
  });

  test("navigator.audioSession switches between playback and play-and-record safely", () => {
    const g = globalThis as unknown as Record<string, unknown>;
    const prevNav = g.navigator;

    const audioSession = { type: "auto" };
    Object.defineProperty(g, "navigator", {
      configurable: true,
      value: { audioSession },
    });

    try {
      assert.equal(activatePlaybackAudioSession(), true);
      assert.equal(audioSession.type, "playback");

      assert.equal(activatePlayAndRecordAudioSession(), true);
      assert.equal(audioSession.type, "play-and-record");

      assert.equal(restorePlaybackAudioSession(), true);
      assert.equal(audioSession.type, "playback");

      Object.defineProperty(g, "navigator", {
        configurable: true,
        value: {},
      });
      assert.equal(activatePlaybackAudioSession(), false);
    } finally {
      Object.defineProperty(g, "navigator", {
        configurable: true,
        value: prevNav,
      });
    }
  });

  test("createSpeakerAudioElement attaches playsinline <audio> to body and selects loudspeaker sink", async () => {
    const g = globalThis as unknown as Record<string, unknown>;
    const prevDoc = g.document;
    const prevNav = g.navigator;

    const appended: unknown[] = [];
    const removed: unknown[] = [];
    let chosenSink: string | null = null;
    let paused = false;

    const fakeElement = {
      autoplay: false,
      muted: false,
      playsInline: false,
      srcObject: null as unknown,
      isConnected: false,
      style: { display: "" },
      attributes: new Map<string, string>(),
      setAttribute(name: string, val: string) {
        this.attributes.set(name, val);
      },
      pause() {
        paused = true;
      },
      remove() {
        this.isConnected = false;
        removed.push(this);
      },
      async setSinkId(id: string) {
        chosenSink = id;
      },
    };

    g.document = {
      body: {
        appendChild(el: typeof fakeElement) {
          el.isConnected = true;
          appended.push(el);
        },
      },
      createElement(tag: string) {
        assert.equal(tag, "audio");
        return fakeElement;
      },
    };

    Object.defineProperty(g, "navigator", {
      configurable: true,
      value: {
        mediaDevices: {
          async enumerateDevices() {
            return [
              { kind: "audiooutput", deviceId: "ear-1", label: "Phone Earpiece" },
              { kind: "audiooutput", deviceId: "spk-1", label: "Built-in Speaker" },
            ];
          },
        },
      },
    });

    try {
      const handle = createSpeakerAudioElement({ muted: false });
      assert.equal(appended.length, 1);
      assert.equal(fakeElement.autoplay, true);
      assert.equal(fakeElement.playsInline, true);
      assert.equal(fakeElement.attributes.get("playsinline"), "true");

      const sinkSelected = await trySelectLoudspeakerSink(handle.element);
      assert.equal(sinkSelected, true);
      assert.equal(chosenSink, "spk-1");

      handle.cleanup();
      assert.equal(paused, true);
      assert.equal(fakeElement.srcObject, null);
      assert.equal(removed.length, 1);
    } finally {
      g.document = prevDoc;
      Object.defineProperty(g, "navigator", {
        configurable: true,
        value: prevNav,
      });
    }
  });
});

describe("voice hardening — GeminiLiveAdapter voice lock, fallback & interim retraction", () => {
  test("computeSessionSeed is deterministic for identical case/voice pairs", () => {
    const s1 = computeSessionSeed("case-chest-pain", "Kore");
    const s2 = computeSessionSeed("case-chest-pain", "Kore");
    const s3 = computeSessionSeed("case-other", "Kore");
    assert.equal(s1, s2);
    assert.ok(s1 > 0);
    assert.notEqual(s1, s3);
  });

  test("falls back once to compatible Live config when extended config is rejected and locks voice", async () => {
    const g = globalThis as unknown as Record<string, unknown>;
    const prevFetch = g.fetch;
    const prevAudioContext = g.AudioContext;

    g.fetch = async () =>
      new Response(
        JSON.stringify({ token: "ek_test_token", model: "gemini-4-live" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    g.AudioContext = class {
      state = "running";
      sampleRate = 48000;
      currentTime = 0;
      destination = {};
      addEventListener() {}
      removeEventListener() {}
      async resume() {}
      async close() {}
      createGain() {
        return { gain: { value: 1 }, connect() {}, disconnect() {} };
      }
      createAnalyser() {
        return {
          fftSize: 1024,
          frequencyBinCount: 512,
          smoothingTimeConstant: 0.35,
          connect() {},
          disconnect() {},
          getFloatTimeDomainData() {},
          getByteFrequencyData() {},
        };
      }
    };

    const seenConfigs: Array<Record<string, unknown>> = [];
    const fakeSession = {
      close() {},
      sendClientContent() {},
      sendRealtimeInput() {},
      sendToolResponse() {},
    } as unknown as Session;

    try {
      const adapter = new GeminiLiveAdapter(undefined, {
        connectLive: async ({ config }) => {
          seenConfigs.push(config);
          if (seenConfigs.length === 1) {
            throw new Error("Unsupported field: proactivity");
          }
          return fakeSession;
        },
      });

      await adapter.connect({
        systemPrompt: "You are a patient.",
        caseId: "case-123",
        voiceName: "Kore",
        initialMuted: true,
      });

      assert.equal(seenConfigs.length, 2);
      assert.equal(seenConfigs[0].temperature, 0.5);
      assert.equal(seenConfigs[0].enableAffectiveDialog, false);
      assert.equal("proactivity" in seenConfigs[0], false);
      assert.deepEqual(seenConfigs[0].contextWindowCompression, {
        slidingWindow: {},
      });
      assert.equal(
        seenConfigs[0].seed,
        computeSessionSeed("case-123", "Kore")
      );
      const vadConfig = (
        seenConfigs[0].realtimeInputConfig as {
          automaticActivityDetection?: {
            startOfSpeechSensitivity?: unknown;
            silenceDurationMs?: number;
          };
        }
      )?.automaticActivityDetection;
      assert.equal(
        vadConfig?.startOfSpeechSensitivity,
        StartSensitivity.START_SENSITIVITY_HIGH
      );
      assert.equal(vadConfig?.silenceDurationMs, 1200);

      // Compatible fallback stripped extended fields while preserving temperature & speechConfig voice lock
      assert.equal(seenConfigs[1].temperature, 0.5);
      assert.equal("proactivity" in seenConfigs[1], false);
      assert.equal("enableAffectiveDialog" in seenConfigs[1], false);
      assert.equal("contextWindowCompression" in seenConfigs[1], false);
      assert.equal(adapter.activeVoice, "Kore");
      assert.equal(adapter.status, "connected");

      await adapter.disconnect();
    } finally {
      g.fetch = prevFetch;
      g.AudioContext = prevAudioContext;
    }
  });

  test("retracts interim non-English user bubble and suppresses model output for rejected turns", async () => {
    const g = globalThis as unknown as Record<string, unknown>;
    const prevFetch = g.fetch;
    const prevAudioContext = g.AudioContext;

    g.fetch = async () =>
      new Response(
        JSON.stringify({ token: "ek_test_token", model: "gemini-4-live" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    g.AudioContext = class {
      state = "running";
      sampleRate = 48000;
      currentTime = 0;
      destination = {};
      addEventListener() {}
      removeEventListener() {}
      async resume() {}
      async close() {}
      createGain() {
        return { gain: { value: 1 }, connect() {}, disconnect() {} };
      }
      createAnalyser() {
        return {
          fftSize: 1024,
          frequencyBinCount: 512,
          smoothingTimeConstant: 0.35,
          connect() {},
          disconnect() {},
          getFloatTimeDomainData() {},
          getByteFrequencyData() {},
        };
      }
    };

    let onMessage: ((msg: LiveServerMessage) => void) | undefined;
    const emitted: VoiceTranscriptEvent[] = [];
    const retracted: VoiceTranscriptRetractEvent[] = [];

    const fakeSession = {
      close() {},
      sendClientContent() {},
      sendRealtimeInput() {},
      sendToolResponse() {},
    } as unknown as Session;

    try {
      const adapter = new GeminiLiveAdapter(
        {
          onTranscript: (evt) => emitted.push(evt),
          onTranscriptRetract: (evt) => retracted.push(evt),
        },
        {
          connectLive: async ({ callbacks }) => {
            onMessage = callbacks.onmessage;
            return fakeSession;
          },
        }
      );

      await adapter.connect({
        systemPrompt: "You are a patient.",
        initialMuted: true,
      });
      assert.ok(onMessage);

      // 1. Interim chunk looks acceptable ("Ja"), wait — "Okay" is accepted, then turns into German!
      onMessage({
        serverContent: {
          inputTranscription: { text: "Okay", finished: false },
        },
      } as LiveServerMessage);
      assert.equal(emitted.length, 1);
      const interimId = emitted[0].id;

      onMessage({
        serverContent: {
          inputTranscription: {
            text: " wie geht es Ihnen heute?",
            finished: true,
          },
        },
      } as LiveServerMessage);

      assert.equal(retracted.length, 1);
      assert.equal(retracted[0].id, interimId);
      assert.equal(retracted[0].speaker, "student");

      // 2. Model attempts to reply to that rejected German turn — must be suppressed!
      onMessage({
        serverContent: {
          outputTranscription: {
            text: "Mir geht es nicht gut.",
            finished: true,
          },
          turnComplete: true,
        },
      } as LiveServerMessage);

      assert.equal(
        emitted.some((e) => e.speaker === "patient"),
        false,
        "Model reply to rejected non-English turn must be suppressed"
      );

      // 3. Subsequent valid English turn MUST succeed normally
      onMessage({
        serverContent: {
          inputTranscription: {
            text: "When did the chest pain start?",
            finished: true,
          },
        },
      } as LiveServerMessage);

      onMessage({
        serverContent: {
          outputTranscription: {
            text: "It started about two hours ago.",
            finished: true,
          },
          turnComplete: true,
        },
      } as LiveServerMessage);

      const patientReplies = emitted.filter((e) => e.speaker === "patient");
      assert.equal(patientReplies.length, 1);
      assert.equal(patientReplies[0].text, "It started about two hours ago.");

      await adapter.disconnect();
    } finally {
      g.fetch = prevFetch;
      g.AudioContext = prevAudioContext;
    }
  });
});

describe("voice hardening — VoiceSessionController retraction & telemetry", () => {
  test("forwards telemetry, retracts retracted transcripts, and surfaces connect errors cleanly", async () => {
    const telemetryEvents: Array<{ type: string; message?: string }> = [];
    const retractedIds: string[] = [];
    const activeVoices: string[] = [];

    const controller = new VoiceSessionController(
      {
        onTelemetryEvent: (evt) =>
          telemetryEvents.push({ type: evt.type, message: evt.message }),
        onTranscriptRetract: (evt) => retractedIds.push(evt.id),
        onActiveVoiceChange: (voice) => activeVoices.push(voice),
      },
      (provider, callbacks?: VoiceAdapterCallbacks): VoiceAdapter => {
        let currentStatus: VoiceStatus = "idle";
        return {
          provider,
          get status() {
            return currentStatus;
          },
          isMuted: true,
          lastTurnLatencyMs: null,
          activeVoice: "Kore",
          async connect() {
            currentStatus = "connected";
            callbacks?.onStatusChange?.("connected");
            callbacks?.onTelemetryEvent?.({
              type: "session_connected",
              provider: "gemini",
              message: "Gemini Live connected",
            });
            callbacks?.onTranscript?.({
              id: "turn-1",
              speaker: "student",
              text: "Okay",
              isFinal: false,
              timestamp: Date.now(),
              source: "voice",
            });
            callbacks?.onTranscriptRetract?.({
              id: "turn-1",
              speaker: "student",
              reason: "non_english_language",
            });
          },
          async disconnect() {
            currentStatus = "disconnected";
          },
          async sendText() {},
          setMuted() {},
        };
      }
    );

    await controller.connect({
      systemPrompt: "Patient prompt",
      initialMuted: true,
    });

    assert.equal(controller.provider, "gemini");
    assert.equal(controller.status, "connected");
    assert.deepEqual(retractedIds, ["turn-1"]);
    assert.ok(activeVoices.includes("Kore"));
    assert.ok(
      telemetryEvents.some((e) => e.type === "session_connected"),
      "Expected session_connected telemetry event"
    );

    await controller.disconnect();
  });
});

describe("voice hardening — aborted attempt isolation", () => {
  test("late onclose/onerror from aborted extended-config attempt #1 never disrupts fallback attempt #2", async () => {
    const g = globalThis as unknown as Record<string, unknown>;
    const prevFetch = g.fetch;
    const prevAudioContext = g.AudioContext;

    g.fetch = async () =>
      new Response(
        JSON.stringify({ token: "ek_test_token", model: "gemini-4-live" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    g.AudioContext = class {
      state = "running";
      sampleRate = 48000;
      currentTime = 0;
      destination = {};
      addEventListener() {}
      removeEventListener() {}
      async resume() {}
      async close() {}
      createGain() {
        return { gain: { value: 1 }, connect() {}, disconnect() {} };
      }
      createAnalyser() {
        return {
          fftSize: 1024,
          frequencyBinCount: 512,
          smoothingTimeConstant: 0.35,
          connect() {},
          disconnect() {},
          getFloatTimeDomainData() {},
          getByteFrequencyData() {},
        };
      }
    };

    const callbackSets: Array<{
      onerror?: (event: { message?: string }) => void;
      onclose?: (event: { code?: number; reason?: string }) => void;
    }> = [];
    const errors: Error[] = [];
    const fakeSession = {
      close() {},
      sendClientContent() {},
      sendRealtimeInput() {},
      sendToolResponse() {},
    } as unknown as Session;

    try {
      const adapter = new GeminiLiveAdapter(
        { onError: (e) => errors.push(e) },
        {
          connectLive: async ({ callbacks }) => {
            callbackSets.push(callbacks);
            if (callbackSets.length === 1) {
              throw new Error("Unsupported field: proactivity");
            }
            return fakeSession;
          },
        }
      );

      await adapter.connect({
        systemPrompt: "You are a patient.",
        initialMuted: true,
      });

      assert.equal(adapter.status, "connected");
      assert.equal(callbackSets.length, 2);

      // Late error/close fired on aborted attempt #1 must be completely ignored
      callbackSets[0].onerror?.({ message: "Late attempt 1 socket error" });
      callbackSets[0].onclose?.({ code: 1007, reason: "Late attempt 1 close" });

      assert.equal(adapter.status, "connected");
      assert.equal(errors.length, 0);

      await adapter.disconnect();
    } finally {
      g.fetch = prevFetch;
      g.AudioContext = prevAudioContext;
    }
  });
});

describe("voice hardening — odd-byte carryover, turn suppression reset & reconnect telemetry", () => {
  test("PcmAudioPlayer carries over odd bytes across base64 PCM16 chunks and resets on interrupt", async () => {
    const scheduledSamples: Int16Array[] = [];
    const g = globalThis as unknown as Record<string, unknown>;
    const prevAudioContext = g.AudioContext;

    class MockAudioContext {
      state = "running";
      sampleRate = 24000;
      currentTime = 0;
      destination = {};
      addEventListener() {}
      removeEventListener() {}
      async resume() {}
      async close() {
        this.state = "closed";
      }
      createGain() {
        return { gain: { value: 1 }, connect() {}, disconnect() {} };
      }
      createAnalyser() {
        return {
          fftSize: 1024,
          frequencyBinCount: 512,
          smoothingTimeConstant: 0.35,
          connect() {},
          disconnect() {},
          getFloatTimeDomainData() {},
          getByteFrequencyData() {},
        };
      }
      createBuffer(_channels: number, length: number, sampleRate: number) {
        const buf = new Float32Array(length);
        return {
          duration: length / sampleRate,
          getChannelData: () => buf,
        };
      }
      createBufferSource() {
        return {
          buffer: null as unknown,
          onended: null as null | (() => void),
          connect() {},
          disconnect() {},
          start() {},
          stop() {},
        };
      }
    }

    g.AudioContext = MockAudioContext;
    try {
      const player = new PcmAudioPlayer();
      await player.ensureReady();
      const origEnqueuePcm16 = player.enqueuePcm16.bind(player);
      player.enqueuePcm16 = (pcm16: Int16Array, sampleRate?: number) => {
        scheduledSamples.push(new Int16Array(pcm16));
        origEnqueuePcm16(pcm16, sampleRate);
      };

      // Two 16-bit samples: [0x1234, -0x2345] -> 4 little-endian bytes split as 3 + 1
      const samples = new Int16Array([0x1234, -0x2345]);
      const fullBytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
      const chunk1Base64 = Buffer.from(fullBytes.subarray(0, 3)).toString("base64");
      const chunk2Base64 = Buffer.from(fullBytes.subarray(3, 4)).toString("base64");

      player.enqueueBase64Pcm16(chunk1Base64, 24000);
      player.enqueueBase64Pcm16(chunk2Base64, 24000);

      assert.equal(scheduledSamples.length, 2);
      assert.deepEqual(Array.from(scheduledSamples[0]), [samples[0]]);
      assert.deepEqual(Array.from(scheduledSamples[1]), [samples[1]]);

      // Interrupt clears any dangling odd byte so the next turn stays aligned
      player.enqueueBase64Pcm16(Buffer.from([0xaa]).toString("base64"), 24000);
      player.interrupt();
      const aligned = int16ToBase64(new Int16Array([0x0102]));
      player.enqueueBase64Pcm16(aligned, 24000);
      assert.deepEqual(Array.from(scheduledSamples[2]), [0x0102]);

      await player.dispose();
    } finally {
      g.AudioContext = prevAudioContext;
    }
  });

  test("GeminiLiveAdapter does not prematurely reject incomplete inputTranscription or latch suppression across turns/reconnects", async () => {
    const g = globalThis as unknown as Record<string, unknown>;
    const prevFetch = g.fetch;
    const prevAudioContext = g.AudioContext;

    g.fetch = async () =>
      new Response(
        JSON.stringify({ token: "ek_test_token", model: "gemini-4-live" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    g.AudioContext = class {
      state = "running";
      sampleRate = 48000;
      currentTime = 0;
      destination = {};
      addEventListener() {}
      removeEventListener() {}
      async resume() {}
      async close() {}
      createGain() {
        return { gain: { value: 1 }, connect() {}, disconnect() {} };
      }
      createAnalyser() {
        return {
          fftSize: 1024,
          frequencyBinCount: 512,
          smoothingTimeConstant: 0.35,
          connect() {},
          disconnect() {},
          getFloatTimeDomainData() {},
          getByteFrequencyData() {},
        };
      }
    };

    let callbacksRef:
      | {
          onmessage?: (msg: LiveServerMessage) => void;
          onclose?: (event: { code?: number; reason?: string }) => void;
        }
      | undefined;
    const emitted: VoiceTranscriptEvent[] = [];
    const fakeSession = {
      close() {},
      sendClientContent() {},
      sendRealtimeInput() {},
      sendToolResponse() {},
    } as unknown as Session;

    try {
      const adapter = new GeminiLiveAdapter(
        {
          onTranscript: (evt) => emitted.push(evt),
        },
        {
          connectLive: async ({ callbacks }) => {
            callbacksRef = callbacks;
            return fakeSession;
          },
        }
      );

      await adapter.connect({
        systemPrompt: "You are a patient.",
        initialMuted: true,
      });
      assert.ok(callbacksRef?.onmessage);

      // Incomplete filler fragment arrives, followed by outputTranscription BEFORE inputTranscription finishes
      callbacksRef.onmessage({
        serverContent: {
          inputTranscription: { text: "uh ", finished: false },
        },
      } as LiveServerMessage);
      callbacksRef.onmessage({
        serverContent: {
          outputTranscription: { text: "My side has been aching", finished: false },
        },
      } as LiveServerMessage);
      callbacksRef.onmessage({
        serverContent: {
          inputTranscription: { text: "tell me everything", finished: true },
        },
      } as LiveServerMessage);
      callbacksRef.onmessage({
        serverContent: {
          outputTranscription: { text: " since this morning.", finished: true },
          turnComplete: true,
        },
      } as LiveServerMessage);

      const patientTurns = emitted.filter((e) => e.speaker === "patient");
      assert.equal(
        patientTurns.some((e) => e.text === "My side has been aching since this morning."),
        true,
        "Assistant response must NOT be swallowed by premature flush of incomplete inputTranscription"
      );

      // Even if suppressRejectedTurnResponse was armed before a reconnect, scheduleReconnect resets it
      (
        adapter as unknown as {
          suppressRejectedTurnResponse: boolean;
          suppressRejectedTurnUntilMs: number;
          scheduleReconnect: (seq: number, code?: number, reason?: string) => void;
          clearReconnectTimer: () => void;
          connectSeq: number;
        }
      ).suppressRejectedTurnResponse = true;
      (
        adapter as unknown as {
          suppressRejectedTurnUntilMs: number;
        }
      ).suppressRejectedTurnUntilMs = performance.now() + 10_000;

      const seq = (adapter as unknown as { connectSeq: number }).connectSeq;
      (
        adapter as unknown as {
          scheduleReconnect: (seq: number, code?: number, reason?: string) => void;
          clearReconnectTimer: () => void;
        }
      ).scheduleReconnect(seq, 1011, "Transient drop");
      (
        adapter as unknown as {
          clearReconnectTimer: () => void;
        }
      ).clearReconnectTimer();

      assert.equal(
        (adapter as unknown as { suppressRejectedTurnResponse: boolean })
          .suppressRejectedTurnResponse,
        false
      );

      await adapter.disconnect();
    } finally {
      g.fetch = prevFetch;
      g.AudioContext = prevAudioContext;
    }
  });

  test("VoiceSessionController forwards reconnect_start telemetry and status transitions on Gemini Live", async () => {
    const telemetryEvents: Array<{ type: string; message?: string }> = [];
    const statuses: VoiceStatus[] = [];
    let geminiCallbacks: VoiceAdapterCallbacks | undefined;

    const controller = new VoiceSessionController(
      {
        onTelemetryEvent: (evt) =>
          telemetryEvents.push({ type: evt.type, message: evt.message }),
        onStatusChange: (status) => statuses.push(status),
      },
      (provider, callbacks?: VoiceAdapterCallbacks): VoiceAdapter => {
        let currentStatus: VoiceStatus = "idle";
        geminiCallbacks = callbacks;
        return {
          provider,
          get status() {
            return currentStatus;
          },
          isMuted: true,
          lastTurnLatencyMs: null,
          activeVoice: "Kore",
          async connect() {
            currentStatus = "connected";
            callbacks?.onStatusChange?.("connected");
          },
          async disconnect() {
            currentStatus = "disconnected";
          },
          async sendText() {},
          setMuted() {},
        };
      }
    );

    await controller.connect({
      systemPrompt: "Patient prompt",
      initialMuted: true,
    });
    assert.equal(controller.provider, "gemini");
    assert.ok(geminiCallbacks);

    geminiCallbacks.onTelemetryEvent?.({
      type: "reconnect_start",
      provider: "gemini",
      message: "Reconnect attempt 1",
    });
    geminiCallbacks.onStatusChange?.("reconnecting");
    assert.equal(controller.provider, "gemini");
    assert.equal(controller.status, "reconnecting");

    geminiCallbacks.onTelemetryEvent?.({
      type: "reconnect_recovered",
      provider: "gemini",
      message: "Recovered on Gemini Live",
    });
    geminiCallbacks.onStatusChange?.("connected");
    assert.equal(controller.provider, "gemini");
    assert.equal(controller.status, "connected");
    assert.ok(telemetryEvents.some((e) => e.type === "reconnect_start"));
    assert.ok(telemetryEvents.some((e) => e.type === "reconnect_recovered"));
    assert.ok(statuses.includes("reconnecting"));

    await controller.disconnect();
  });

  test("defaults to gemini-4-live and falls back gracefully to gemini-3.8-live if Live setup rejects primary model", async () => {
    assert.equal(DEFAULT_GEMINI_LIVE_MODEL, "gemini-4-live");
    assert.equal(FALLBACK_GEMINI_LIVE_MODEL, "gemini-3.8-live");

    const g = globalThis as unknown as Record<string, unknown>;
    const prevFetch = g.fetch;
    const prevAudioContext = g.AudioContext;

    g.fetch = async () =>
      new Response(
        JSON.stringify({ token: "ek_test_token", model: DEFAULT_GEMINI_LIVE_MODEL }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    g.AudioContext = class {
      state = "running";
      sampleRate = 48000;
      currentTime = 0;
      destination = {};
      addEventListener() {}
      removeEventListener() {}
      async resume() {}
      async close() {}
      createGain() {
        return { gain: { value: 1 }, connect() {}, disconnect() {} };
      }
      createAnalyser() {
        return {
          fftSize: 1024,
          frequencyBinCount: 512,
          smoothingTimeConstant: 0.35,
          connect() {},
          disconnect() {},
          getFloatTimeDomainData() {},
          getByteFrequencyData() {},
        };
      }
    };

    const attemptedModels: string[] = [];
    const telemetry: Array<{ type: string; message?: string; meta?: Record<string, unknown> }> = [];
    const fakeSession = {
      close() {},
      sendClientContent() {},
      sendRealtimeInput() {},
      sendToolResponse() {},
    } as unknown as Session;

    try {
      const adapter = new GeminiLiveAdapter(
        {
          onTelemetryEvent: (evt) =>
            telemetry.push({ type: evt.type, message: evt.message, meta: evt.meta }),
        },
        {
          connectLive: async ({ model }) => {
            attemptedModels.push(model);
            if (model === "gemini-4-live") {
              throw new Error("Model gemini-4-live is not supported for BidiGenerateContent");
            }
            return fakeSession;
          },
        }
      );

      await adapter.connect({
        systemPrompt: "You are a patient.",
        caseId: "case-fallback",
        voiceName: "Kore",
        initialMuted: true,
      });

      assert.deepEqual(attemptedModels, [
        "gemini-4-live",
        "gemini-4-live",
        "gemini-3.8-live",
      ]);
      assert.equal(adapter.activeModel, "gemini-3.8-live");
      assert.equal(adapter.status, "connected");
      assert.ok(
        telemetry.some(
          (evt) =>
            evt.meta?.fallback === "legacy_live_model" &&
            evt.meta?.fromModel === "gemini-4-live" &&
            evt.meta?.toModel === "gemini-3.8-live"
        )
      );

      await adapter.disconnect();
    } finally {
      g.fetch = prevFetch;
      g.AudioContext = prevAudioContext;
    }
  });
});
