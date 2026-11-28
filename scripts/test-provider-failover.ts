import assert from "node:assert/strict";
import {
  GeminiLiveAdapter,
  OpenAIRealtimeAdapter,
  SET_EMOTION_TOOL_NAME,
  VOICE_EMOTIONS,
  ZERO_AUDIO_BANDS,
  createVoiceAdapter,
  enrichSystemPromptWithEmotionTool,
  enrichSystemPromptWithHistory,
  resolveGeminiVoiceName,
  resolveOpenAIVoiceName,
  type AudioVisemeBands,
  type VoiceAdapter,
  type VoiceAdapterCallbacks,
  type VoiceConnectConfig,
  type VoiceEmotionEvent,
  type VoiceProvider,
  type VoiceStatus,
  type VoiceTranscriptEvent,
} from "../src/modules/voice/index";
import {
  FailoverVoiceController,
  getFallbackProvider,
} from "../src/modules/voice/useVoiceSession";

class MockVoiceAdapter implements VoiceAdapter {
  readonly provider: VoiceProvider;
  onTranscript?: VoiceAdapterCallbacks["onTranscript"];
  onEmotion?: VoiceAdapterCallbacks["onEmotion"];
  onAudioAmplitude?: VoiceAdapterCallbacks["onAudioAmplitude"];
  onAudioBands?: VoiceAdapterCallbacks["onAudioBands"];
  onLatency?: VoiceAdapterCallbacks["onLatency"];
  onStatusChange?: VoiceAdapterCallbacks["onStatusChange"];
  onError?: VoiceAdapterCallbacks["onError"];

  private _status: VoiceStatus = "idle";
  private _isMuted = false;
  private _lastTurnLatencyMs: number | null = null;

  connectCalls: VoiceConnectConfig[] = [];
  sentTexts: string[] = [];
  sentNudges: string[] = [];
  disconnectCalls = 0;
  shouldFailConnectWith: Error | null = null;

  constructor(provider: VoiceProvider, callbacks?: VoiceAdapterCallbacks) {
    this.provider = provider;
    if (callbacks) {
      this.onTranscript = callbacks.onTranscript;
      this.onEmotion = callbacks.onEmotion;
      this.onAudioAmplitude = callbacks.onAudioAmplitude;
      this.onAudioBands = callbacks.onAudioBands;
      this.onLatency = callbacks.onLatency;
      this.onStatusChange = callbacks.onStatusChange;
      this.onError = callbacks.onError;
    }
  }

  get status(): VoiceStatus {
    return this._status;
  }

  get isMuted(): boolean {
    return this._isMuted;
  }

  get lastTurnLatencyMs(): number | null {
    return this._lastTurnLatencyMs;
  }

  setStatus(next: VoiceStatus): void {
    this._status = next;
    this.onStatusChange?.(next);
  }

  async connect(config: VoiceConnectConfig): Promise<void> {
    this.connectCalls.push(config);
    if (typeof config.initialMuted === "boolean") {
      this._isMuted = config.initialMuted;
    }
    this.setStatus("connecting");
    if (this.shouldFailConnectWith) {
      this.setStatus("error");
      this.onError?.(this.shouldFailConnectWith);
      throw this.shouldFailConnectWith;
    }
    this.setStatus("connected");
  }

  async disconnect(): Promise<void> {
    this.disconnectCalls += 1;
    this.onAudioAmplitude?.(0);
    this.onAudioBands?.(ZERO_AUDIO_BANDS);
    this.setStatus("disconnected");
  }

  async sendText(text: string): Promise<void> {
    this.sentTexts.push(text);
  }

  async sendSystemNudge(prompt: string): Promise<void> {
    this.sentNudges.push(prompt);
  }

  setMuted(muted: boolean): void {
    this._isMuted = muted;
  }

  emitTranscript(evt: VoiceTranscriptEvent): void {
    this.onTranscript?.(evt);
  }

  emitEmotion(evt: VoiceEmotionEvent): void {
    this.onEmotion?.(evt);
  }

  emitBands(bands: AudioVisemeBands): void {
    this.onAudioAmplitude?.(bands.rms);
    this.onAudioBands?.(bands);
  }

  emitLatency(ms: number): void {
    this._lastTurnLatencyMs = ms;
    this.onLatency?.(ms);
  }
}

async function runTests(): Promise<void> {
  // 1. Adapter parity & contract checks
  {
    const gemini = createVoiceAdapter("gemini");
    const openai = createVoiceAdapter("openai");

    assert.ok(gemini instanceof GeminiLiveAdapter);
    assert.ok(openai instanceof OpenAIRealtimeAdapter);
    assert.equal(gemini.provider, "gemini");
    assert.equal(openai.provider, "openai");
    assert.equal(gemini.status, "idle");
    assert.equal(openai.status, "idle");
    assert.equal(gemini.isMuted, false);
    assert.equal(openai.isMuted, false);
    assert.equal(gemini.lastTurnLatencyMs, null);
    assert.equal(openai.lastTurnLatencyMs, null);
    assert.equal(typeof gemini.sendSystemNudge, "function");
    assert.equal(typeof openai.sendSystemNudge, "function");

    gemini.setMuted(true);
    openai.setMuted(true);
    assert.equal(gemini.isMuted, true);
    assert.equal(openai.isMuted, true);

    const bandsSeen: Record<VoiceProvider, AudioVisemeBands[]> = {
      gemini: [],
      openai: [],
    };
    const ampsSeen: Record<VoiceProvider, number[]> = {
      gemini: [],
      openai: [],
    };
    gemini.onAudioBands = (b) => bandsSeen.gemini.push(b);
    openai.onAudioBands = (b) => bandsSeen.openai.push(b);
    gemini.onAudioAmplitude = (a) => ampsSeen.gemini.push(a);
    openai.onAudioAmplitude = (a) => ampsSeen.openai.push(a);

    await gemini.disconnect();
    await openai.disconnect();
    assert.equal(gemini.status, "disconnected");
    assert.equal(openai.status, "disconnected");
    assert.deepEqual(bandsSeen.gemini.at(-1), ZERO_AUDIO_BANDS);
    assert.deepEqual(bandsSeen.openai.at(-1), ZERO_AUDIO_BANDS);
    assert.equal(ampsSeen.gemini.at(-1), 0);
    assert.equal(ampsSeen.openai.at(-1), 0);
  }

  // 2. Shared prompt, history, and voice-mapping helpers
  {
    const basePrompt = "You are a 45-year-old patient with chest pain.";
    const withEmotion = enrichSystemPromptWithEmotionTool(basePrompt);
    assert.ok(withEmotion.includes(SET_EMOTION_TOOL_NAME));
    for (const emotion of VOICE_EMOTIONS) {
      assert.ok(withEmotion.includes(emotion));
    }
    // Idempotent if already present
    assert.equal(enrichSystemPromptWithEmotionTool(withEmotion), withEmotion);

    const withHistory = enrichSystemPromptWithHistory(withEmotion, [
      { speaker: "student", text: "Hello, what brings you in today?" },
      { speaker: "patient", text: "I have had tightness in my chest." },
      { speaker: "student", text: "   " },
    ]);
    assert.ok(
      withHistory.includes(
        "Clinician: Hello, what brings you in today?"
      )
    );
    assert.ok(
      withHistory.includes(
        "Patient: I have had tightness in my chest."
      )
    );
    assert.equal(enrichSystemPromptWithHistory(withEmotion, []), withEmotion);

    // Bidirectional voice mapping
    assert.equal(resolveOpenAIVoiceName("Aoede"), "shimmer");
    assert.equal(resolveGeminiVoiceName("shimmer"), "Aoede");
    assert.equal(getFallbackProvider("gemini"), "openai");
    assert.equal(getFallbackProvider("openai"), "gemini");
  }

  // 3. Initial connection failure in auto mode -> immediate failover to OpenAI
  {
    const created: MockVoiceAdapter[] = [];
    const failovers: Array<{ provider: VoiceProvider; reason: string }> = [];

    const controller = new FailoverVoiceController(
      {
        onFailover: (provider, reason) =>
          failovers.push({ provider, reason }),
      },
      (provider, callbacks) => {
        const mock = new MockVoiceAdapter(provider, callbacks);
        if (provider === "gemini") {
          mock.shouldFailConnectWith = new Error("Gemini 429 quota exceeded");
        }
        created.push(mock);
        return mock;
      }
    );

    await controller.connect(
      {
        systemPrompt: "Patient prompt",
        voiceName: "Aoede",
        initialMuted: true,
      },
      { preference: "auto" }
    );

    assert.equal(controller.provider, "openai");
    assert.equal(controller.status, "connected");
    assert.equal(controller.failoverCount, 1);
    assert.equal(failovers.length, 1);
    assert.equal(failovers[0]?.provider, "openai");
    assert.equal(created.length, 2);
    assert.equal(created[1]?.connectCalls[0]?.initialMuted, true);
    assert.equal(created[1]?.connectCalls[0]?.voiceName, "Aoede");
  }

  // 4. Repeated mid-session drops -> failover with full transcript context & feature parity
  {
    const mocks = new Map<VoiceProvider, MockVoiceAdapter>();
    const emotions: VoiceEmotionEvent[] = [];
    const bands: AudioVisemeBands[] = [];
    const latencies: number[] = [];

    const controller = new FailoverVoiceController(
      {
        onEmotion: (e) => emotions.push(e),
        onAudioBands: (b) => bands.push(b),
        onLatency: (ms) => latencies.push(ms),
      },
      (provider, callbacks) => {
        const mock = new MockVoiceAdapter(provider, callbacks);
        mocks.set(provider, mock);
        return mock;
      }
    );

    await controller.connect(
      {
        systemPrompt: "Patient prompt",
        voiceName: "Kore",
        initialMuted: false,
      },
      { preference: "auto" }
    );

    const gemini = mocks.get("gemini")!;
    assert.equal(controller.provider, "gemini");

    // Simulate interim + final transcript turns and telemetry on Gemini
    gemini.emitTranscript({
      id: "t1",
      speaker: "student",
      text: "How long have you",
      isFinal: false,
      timestamp: 1000,
      source: "voice",
    });
    gemini.emitTranscript({
      id: "t1",
      speaker: "student",
      text: "How long have you had this pain?",
      isFinal: true,
      timestamp: 1001,
      source: "voice",
    });
    gemini.emitTranscript({
      id: "t2",
      speaker: "patient",
      text: "Since this morning.",
      isFinal: true,
      timestamp: 1002,
      source: "voice",
    });
    gemini.emitEmotion({ emotion: "anxious", reason: "pain", timestamp: 1003 });
    gemini.emitBands({ low: 0.3, mid: 0.4, high: 0.2, rms: 0.32 });
    gemini.emitLatency(210);

    // First transient drop -> stays on Gemini in reconnecting state
    gemini.setStatus("reconnecting");
    assert.equal(controller.provider, "gemini");
    assert.equal(controller.status, "reconnecting");
    assert.equal(controller.failoverCount, 0);

    // Second drop -> triggers automatic failover to OpenAI with prior transcript context
    gemini.setStatus("reconnecting");
    await new Promise((r) => setTimeout(r, 10));

    assert.equal(controller.provider, "openai");
    assert.equal(controller.status, "connected");
    assert.equal(controller.failoverCount, 1);

    const openai = mocks.get("openai")!;
    assert.equal(openai.connectCalls.length, 1);
    assert.deepEqual(openai.connectCalls[0]?.historyTurns, [
      { speaker: "student", text: "How long have you had this pain?" },
      { speaker: "patient", text: "Since this morning." },
    ]);

    // Verify emotion, bands, latency, sendText, and sendSystemNudge continue on OpenAI
    openai.emitEmotion({
      emotion: "relieved",
      reason: "reassured",
      timestamp: 2000,
    });
    openai.emitBands({ low: 0.2, mid: 0.5, high: 0.3, rms: 0.35 });
    openai.emitLatency(185);
    await controller.sendText("Let us check your blood pressure.");
    await controller.sendSystemNudge("[nudge]");

    assert.equal(emotions.length, 2);
    assert.equal(emotions[1]?.emotion, "relieved");
    assert.equal(latencies.at(-1), 185);
    assert.deepEqual(openai.sentTexts, ["Let us check your blood pressure."]);
    assert.deepEqual(openai.sentNudges, ["[nudge]"]);
    assert.ok(bands.some((b) => b.mid === 0.5));
  }

  // 5. Single transient drop that recovers stays on primary
  {
    const mocks = new Map<VoiceProvider, MockVoiceAdapter>();
    const controller = new FailoverVoiceController({}, (provider, callbacks) => {
      const mock = new MockVoiceAdapter(provider, callbacks);
      mocks.set(provider, mock);
      return mock;
    });

    await controller.connect(
      { systemPrompt: "Prompt" },
      { preference: "auto" }
    );
    const gemini = mocks.get("gemini")!;
    gemini.setStatus("reconnecting");
    assert.equal(controller.status, "reconnecting");
    gemini.setStatus("connected");
    assert.equal(controller.status, "connected");
    assert.equal(controller.provider, "gemini");
    assert.equal(controller.failoverCount, 0);
  }

  // 6. Explicit provider does NOT fail over
  {
    const controller = new FailoverVoiceController({}, (provider, callbacks) => {
      const mock = new MockVoiceAdapter(provider, callbacks);
      if (provider === "gemini") {
        mock.shouldFailConnectWith = new Error("Explicit failure");
      }
      return mock;
    });

    await assert.rejects(
      () =>
        controller.connect(
          { systemPrompt: "Prompt" },
          { preference: "gemini" }
        ),
      /Explicit failure/
    );
    assert.equal(controller.provider, "gemini");
    assert.equal(controller.failoverCount, 0);
    assert.equal(controller.status, "error");
  }

  // 7. Manual disconnect prevents failover
  {
    const mocks = new Map<VoiceProvider, MockVoiceAdapter>();
    const controller = new FailoverVoiceController({}, (provider, callbacks) => {
      const mock = new MockVoiceAdapter(provider, callbacks);
      mocks.set(provider, mock);
      return mock;
    });

    await controller.connect(
      { systemPrompt: "Prompt" },
      { preference: "auto" }
    );
    await controller.disconnect();
    assert.equal(controller.status, "disconnected");
    assert.equal(controller.failoverCount, 0);
    assert.equal(mocks.has("openai"), false);
  }

  // 8. Unconfigured fallback provider is not attempted
  {
    const controller = new FailoverVoiceController({}, (provider, callbacks) => {
      const mock = new MockVoiceAdapter(provider, callbacks);
      if (provider === "gemini") {
        mock.shouldFailConnectWith = new Error("Gemini down");
      }
      return mock;
    });

    await assert.rejects(
      () =>
        controller.connect(
          { systemPrompt: "Prompt" },
          {
            preference: "auto",
            primaryProvider: "gemini",
            availableProviders: { gemini: true, openai: false },
            configLoaded: true,
          }
        ),
      /Gemini down/
    );
    assert.equal(controller.failoverCount, 0);
  }

  console.log("PASS: All 8 provider parity & failover test suites passed.");
}

runTests().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
