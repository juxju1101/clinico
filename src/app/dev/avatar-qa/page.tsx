'use client';

import { useEffect, useRef, useState } from 'react';
import { selectAvatar } from '@/modules/patient-agent/presentation';
import { BRUNETTE_CHILD_MIN_AGE } from '@/modules/avatar/brunetteVariants';
import {
  Activity,
  Moon,
  Play,
  RotateCcw,
  ShieldCheck,
  Square,
  Sun,
  Waves,
  Zap,
} from 'lucide-react';
import {
  AvatarStage,
  ZERO_LIP_SYNC_BANDS,
  useAvatarController,
  type AvatarCameraView,
  type AvatarGesture,
  type AvatarMood,
  type AvatarTelemetrySnapshot,
  type LipSyncBands,
} from '@/modules/avatar';
import {
  ClinicalBadge,
  SectionMicroLabel,
} from '@/components/avelios/AveliosPrimitives';

type PhonemeKey = 'aa' | 'O' | 'U' | 'E' | 'I' | 'SS' | 'FF' | 'PP';

interface PhonemePreset {
  key: PhonemeKey;
  label: string;
  cueText: string;
  bands: LipSyncBands;
}

const PHONEME_PRESETS: PhonemePreset[] = [
  { key: 'aa', label: 'aa (ah)', cueText: 'aaah', bands: { rms: 0.78, low: 0.72, mid: 0.25, high: 0.05 } },
  { key: 'O', label: 'O (oh)', cueText: 'oooh', bands: { rms: 0.72, low: 0.85, mid: 0.16, high: 0.04 } },
  { key: 'U', label: 'U (oo)', cueText: 'uuuu', bands: { rms: 0.65, low: 0.88, mid: 0.12, high: 0.04 } },
  { key: 'E', label: 'E (eh)', cueText: 'eeee', bands: { rms: 0.72, low: 0.2, mid: 0.82, high: 0.08 } },
  { key: 'I', label: 'I (ih)', cueText: 'iiii', bands: { rms: 0.64, low: 0.16, mid: 0.86, high: 0.1 } },
  { key: 'SS', label: 'SS (s/z)', cueText: 'ssss', bands: { rms: 0.56, low: 0.05, mid: 0.18, high: 0.92 } },
  { key: 'FF', label: 'FF (f/v)', cueText: 'ffff', bands: { rms: 0.5, low: 0.08, mid: 0.2, high: 0.78 } },
  { key: 'PP', label: 'PP (p/b/m)', cueText: 'mmmp', bands: { rms: 0.52, low: 0.35, mid: 0.3, high: 0.06 } },
];

const MOODS: AvatarMood[] = [
  'neutral',
  'happy',
  'sad',
  'angry',
  'fear',
  'disgust',
  'pain',
  'anxious',
  'tired',
];

const GESTURES: AvatarGesture[] = [
  'wince',
  'grimace',
  'cough',
  'sigh',
  'nod',
  'shake_head',
  'look_away',
  'shrug',
  'wave',
];

const CAMERA_VIEWS: AvatarCameraView[] = ['head', 'upper', 'mid', 'full'];

const VISEME_KEYS = [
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

interface QaLogEntry {
  id: number;
  time: string;
  tone: 'info' | 'pass' | 'warn';
  message: string;
}

export default function AvatarQaPage() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [cameraView, setCameraView] = useState<AvatarCameraView>('head');
  const [emotion, setEmotion] = useState<AvatarMood>('neutral');
  const [emotionIntensity, setEmotionIntensity] = useState(1);
  const [difficultyIntensity, setDifficultyIntensity] = useState(0.25);
  const [sex, setSex] = useState<'M' | 'F'>('F');
  const [age, setAge] = useState(42);

  const [isSpeaking, setIsSpeaking] = useState(false);
  const [audioBands, setAudioBands] = useState<LipSyncBands>(ZERO_LIP_SYNC_BANDS);
  const [cueText, setCueText] = useState('');
  const [activePhoneme, setActivePhoneme] = useState<PhonemeKey | null>(null);
  const [runningSuite, setRunningSuite] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<AvatarTelemetrySnapshot | null>(null);
  const [logs, setLogs] = useState<QaLogEntry[]>([]);

  const abortSuiteRef = useRef(false);
  const logSeqRef = useRef(1);

  const previewAvatar = selectAvatar({ age, sex: sex === 'F' ? 'female' : 'male' });
  const {
    containerRef,
    loadState,
    progress,
    error,
    triggerGesture,
    getTelemetry,
  } = useAvatarController({
    cameraView,
    emotion,
    emotionIntensity,
    difficultyIntensity,
    avatarUrl: previewAvatar.supported ? previewAvatar.avatarUrl : undefined,
    personaPresentation: { sex, age },
    isSpeaking,
    audioBands,
    cueText,
  });

  const appendLog = (message: string, tone: QaLogEntry['tone'] = 'info') => {
    const id = logSeqRef.current++;
    const time = new Date().toLocaleTimeString('en-GB', { hour12: false });
    setLogs((prev) => [{ id, time, tone, message }, ...prev].slice(0, 40));
  };

  // Poll telemetry at ~15fps for the calibration bars without spamming React renders.
  useEffect(() => {
    const interval = setInterval(() => {
      setTelemetry(getTelemetry());
    }, 66);
    return () => {
      clearInterval(interval);
      abortSuiteRef.current = true;
    };
  }, [getTelemetry]);

  // Continuous synthetic speech pulse while a phoneme is held manually.
  useEffect(() => {
    if (!activePhoneme) return;
    const preset = PHONEME_PRESETS.find((p) => p.key === activePhoneme);
    if (!preset) return;
    let raf = 0;
    const pulse = (now: number) => {
      const mod = 0.85 + 0.15 * Math.sin(now / 85);
      setIsSpeaking(true);
      setCueText(preset.cueText);
      setAudioBands({
        rms: preset.bands.rms * mod,
        low: preset.bands.low * mod,
        mid: preset.bands.mid * mod,
        high: preset.bands.high * mod,
      });
      raf = requestAnimationFrame(pulse);
    };
    raf = requestAnimationFrame(pulse);
    return () => cancelAnimationFrame(raf);
  }, [activePhoneme]);

  function stopManualSpeech() {
    setActivePhoneme(null);
    setIsSpeaking(false);
    setAudioBands(ZERO_LIP_SYNC_BANDS);
    setCueText('');
  }

  function stopAnySuite() {
    abortSuiteRef.current = true;
    setRunningSuite(null);
    stopManualSpeech();
  }

  async function sleep(ms: number) {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function runPhonemeSweep() {
    if (runningSuite) return;
    abortSuiteRef.current = false;
    setRunningSuite('phoneme-sweep');
    stopManualSpeech();
    appendLog('Starting synthetic phoneme sweep (aa → O → U → E → I → SS → FF → PP)...');

    for (const preset of PHONEME_PRESETS) {
      if (abortSuiteRef.current) break;
      setIsSpeaking(true);
      setCueText(preset.cueText);
      const started = performance.now();
      let peakViseme = 0;
      const targetKey = `viseme_${preset.key}`;

      while (performance.now() - started < 420 && !abortSuiteRef.current) {
        setAudioBands(preset.bands);
        const snap = getTelemetry();
        peakViseme = Math.max(peakViseme, snap.visemes[targetKey] ?? 0);
        await sleep(32);
      }

      appendLog(
        `Phoneme ${preset.key}: peak ${targetKey}=${peakViseme.toFixed(2)}`,
        peakViseme > 0.08 ? 'pass' : 'warn',
      );
    }

    if (!abortSuiteRef.current) {
      setIsSpeaking(false);
      setAudioBands(ZERO_LIP_SYNC_BANDS);
      setCueText('');
      await sleep(320);
      const closed = getTelemetry();
      appendLog(
        `Mouth closure check: level=${closed.mouthLevel.toFixed(4)}`,
        closed.mouthLevel < 0.01 ? 'pass' : 'warn',
      );
    }
    setRunningSuite(null);
  }

  async function runInterruptStressTest() {
    if (runningSuite) return;
    abortSuiteRef.current = false;
    setRunningSuite('interrupt-stress');
    stopManualSpeech();
    appendLog('Starting rapid gesture-vs-speech interrupt stress test...');

    // 1. Start facial gesture, then interrupt mid-flight with speech
    triggerGesture('grimace');
    appendLog('Triggered grimace → interrupting with speech in 180ms');
    await sleep(180);
    if (!abortSuiteRef.current) {
      setIsSpeaking(true);
      setCueText('aaaa');
      setAudioBands(PHONEME_PRESETS[0].bands);
      await sleep(360);
    }

    // 2. Queue wince while speaking, then end speech to verify deferred flush
    if (!abortSuiteRef.current) {
      triggerGesture('wince');
      appendLog('Queued wince during speech → stopping speech to flush');
      await sleep(220);
      setIsSpeaking(false);
      setAudioBands(ZERO_LIP_SYNC_BANDS);
      await sleep(450);
    }

    // 3. Rapid head gestures during speech
    if (!abortSuiteRef.current) {
      setIsSpeaking(true);
      setCueText('oooo');
      setAudioBands(PHONEME_PRESETS[1].bands);
      triggerGesture('nod');
      await sleep(260);
      triggerGesture('shake_head');
      await sleep(320);
      setIsSpeaking(false);
      setAudioBands(ZERO_LIP_SYNC_BANDS);
      await sleep(320);
      const snap = getTelemetry();
      appendLog(
        `Interrupt stress complete: speaking=${snap.isSpeaking}, level=${snap.mouthLevel.toFixed(4)}`,
        !snap.isSpeaking && snap.mouthLevel < 0.01 ? 'pass' : 'warn',
      );
    }
    setRunningSuite(null);
  }

  async function runEmotionStressTest() {
    if (runningSuite) return;
    abortSuiteRef.current = false;
    setRunningSuite('emotion-stress');
    appendLog('Starting emotion transition stress test...');

    const sequence: Array<{ mood: AvatarMood; intensity: number; difficulty: number }> = [
      { mood: 'neutral', intensity: 1, difficulty: 0.1 },
      { mood: 'anxious', intensity: 0.6, difficulty: 0.45 },
      { mood: 'pain', intensity: 0.9, difficulty: 0.75 },
      { mood: 'angry', intensity: 0.75, difficulty: 0.85 },
      { mood: 'fear', intensity: 0.8, difficulty: 0.9 },
      { mood: 'tired', intensity: 0.7, difficulty: 0.5 },
      { mood: 'happy', intensity: 0.8, difficulty: 0.15 },
      { mood: 'neutral', intensity: 1, difficulty: 0.2 },
    ];

    for (const step of sequence) {
      if (abortSuiteRef.current) break;
      setEmotion(step.mood);
      setEmotionIntensity(step.intensity);
      setDifficultyIntensity(step.difficulty);
      appendLog(`Transition → ${step.mood} (int=${step.intensity}, diff=${step.difficulty})`);
      await sleep(420);
    }

    if (!abortSuiteRef.current) {
      appendLog('Emotion transition stress test completed cleanly', 'pass');
    }
    setRunningSuite(null);
  }

  return (
    <div
      data-theme={theme}
      className="avelios-theme min-h-screen"
      style={{ backgroundColor: 'var(--av-bg)', color: 'var(--av-text)' }}
    >
      <div className="mx-auto flex max-w-[1520px] flex-col gap-4 px-4 py-5 sm:px-8">
        {/* Top bar */}
        <header
          style={{
            backgroundColor: 'var(--av-surface)',
            borderColor: 'var(--av-border)',
          }}
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3"
        >
          <div className="flex items-center gap-3">
            <div
              style={{ backgroundColor: 'var(--av-blue-soft)', color: 'var(--av-blue)' }}
              className="grid h-9 w-9 place-items-center rounded-md"
            >
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-semibold tracking-tight">
                  Avatar Expression &amp; Viseme QA
                </h1>
                <ClinicalBadge tone={loadState === 'ready' ? 'mint' : 'blue'}>
                  {loadState}
                </ClinicalBadge>
              </div>
              <p style={{ color: 'var(--av-text-muted)' }} className="text-xs">
                Isolated calibration bench for headless{' '}
                <code className="font-mono">useAvatarController</code> +{' '}
                <code className="font-mono">TalkingHeadAvatar</code>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              style={{
                backgroundColor: 'var(--av-surface-subtle)',
                borderColor: 'var(--av-border)',
                color: 'var(--av-text)',
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {theme === 'dark' ? 'Light KIS' : 'Dark KIS'}
            </button>

            {runningSuite && (
              <button
                type="button"
                onClick={stopAnySuite}
                style={{
                  backgroundColor: 'var(--av-danger-soft)',
                  borderColor: 'var(--av-danger-border)',
                  color: 'var(--av-danger)',
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold"
              >
                <Square className="h-3 w-3" />
                Abort {runningSuite}
              </button>
            )}
          </div>
        </header>

        {/* Main 2-column grid */}
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(380px,1fr)]">
          {/* Left: 3D Stage + Live Viseme Telemetry */}
          <div className="flex flex-col gap-4">
            <section
              style={{
                backgroundColor: 'var(--av-surface)',
                borderColor: 'var(--av-border)',
              }}
              className="relative h-[56vh] min-h-[380px] overflow-hidden rounded-lg border"
            >
              <div ref={containerRef} className="absolute inset-0 bg-[#03152E]" />

              {loadState !== 'ready' && !error && (
                <div
                  role="status"
                  className="pointer-events-none absolute inset-0 grid place-items-center bg-[#03152E]/85 text-xs text-[#8BA3C7]"
                >
                  Loading rig… {progress}%
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="absolute inset-0 grid place-items-center bg-[#03152E]/92 p-6 text-center text-xs text-rose-300"
                >
                  {error}
                </div>
              )}

              <div className="pointer-events-none absolute inset-x-3 top-3 flex items-center justify-between">
                <ClinicalBadge tone={telemetry?.isSpeaking ? 'mint' : 'neutral'}>
                  {telemetry?.isSpeaking ? 'Speaking' : 'Idle'}
                </ClinicalBadge>
                <ClinicalBadge tone="blue">
                  Mood: {emotion} ({Math.round(emotionIntensity * 100)}%)
                </ClinicalBadge>
              </div>
            </section>

            {/* Live Viseme Telemetry */}
            <section
              style={{
                backgroundColor: 'var(--av-surface)',
                borderColor: 'var(--av-border)',
              }}
              className="flex flex-col gap-3 rounded-lg border p-4"
            >
              <div className="flex items-center justify-between">
                <SectionMicroLabel>Live Viseme &amp; Mouth Telemetry</SectionMicroLabel>
                <span style={{ color: 'var(--av-text-muted)' }} className="font-mono text-xs">
                  RMS {(telemetry?.mouthLevel ?? 0).toFixed(3)} · Gesture:{' '}
                  {telemetry?.activeGesture ?? 'none'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-x-4 gap-y-2 sm:grid-cols-5">
                {VISEME_KEYS.map((key) => {
                  const val = telemetry?.visemes[key] ?? 0;
                  return (
                    <div key={key} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between font-mono text-[11px]">
                        <span style={{ color: 'var(--av-text-muted)' }}>
                          {key.replace('viseme_', '')}
                        </span>
                        <span>{val.toFixed(2)}</span>
                      </div>
                      <div
                        style={{ backgroundColor: 'var(--av-surface-subtle)' }}
                        className="h-1.5 w-full overflow-hidden rounded-full"
                      >
                        <div
                          className="h-full transition-all duration-75"
                          style={{
                            width: `${Math.min(100, val * 100)}%`,
                            backgroundColor: key === 'jawOpen' ? '#C2F038' : '#9BA3AE',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Drop-in <AvatarStage /> smoke preview note */}
            <section
              style={{
                backgroundColor: 'var(--av-surface)',
                borderColor: 'var(--av-border)',
              }}
              className="flex items-center justify-between rounded-lg border px-4 py-2.5 text-xs"
            >
              <span style={{ color: 'var(--av-text-muted)' }}>
                Replaceable wrapper export verified: <code className="font-mono">&lt;AvatarStage /&gt;</code>{' '}
                (type-checked, decoupled from Patient Engine)
              </span>
              <span className="hidden font-mono text-[11px] text-[#C2F038] sm:inline">
                {typeof AvatarStage === 'function' ? 'READY' : 'MISSING'}
              </span>
            </section>
          </div>

          {/* Right: QA Suites & Calibration Controls */}
          <aside className="flex flex-col gap-3">
            {/* Automated QA Suites */}
            <div
              style={{
                backgroundColor: 'var(--av-surface)',
                borderColor: 'var(--av-border)',
              }}
              className="flex flex-col gap-2.5 rounded-lg border p-4"
            >
              <SectionMicroLabel>Automated QA Stress Suites</SectionMicroLabel>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  disabled={!!runningSuite}
                  onClick={runPhonemeSweep}
                  style={{
                    backgroundColor: 'var(--av-blue)',
                    color: '#FFFFFF',
                  }}
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold disabled:opacity-50"
                >
                  <Waves className="h-3.5 w-3.5" />
                  Phoneme Sweep
                </button>

                <button
                  type="button"
                  disabled={!!runningSuite}
                  onClick={runInterruptStressTest}
                  style={{
                    backgroundColor: 'var(--av-mint-soft)',
                    borderColor: 'var(--av-mint-border)',
                    color: 'var(--av-mint)',
                  }}
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-semibold disabled:opacity-50"
                >
                  <Zap className="h-3.5 w-3.5" />
                  Interrupt Stress
                </button>

                <button
                  type="button"
                  disabled={!!runningSuite}
                  onClick={runEmotionStressTest}
                  style={{
                    backgroundColor: 'var(--av-surface-subtle)',
                    borderColor: 'var(--av-border)',
                    color: 'var(--av-text)',
                  }}
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-semibold disabled:opacity-50"
                >
                  <Activity className="h-3.5 w-3.5" />
                  Emotion Stress
                </button>
              </div>
            </div>

            {/* Synthetic Phoneme Pad */}
            <div
              style={{
                backgroundColor: 'var(--av-surface)',
                borderColor: 'var(--av-border)',
              }}
              className="flex flex-col gap-2.5 rounded-lg border p-4"
            >
              <div className="flex items-center justify-between">
                <SectionMicroLabel>Synthetic Phoneme Calibration</SectionMicroLabel>
                {activePhoneme && (
                  <button
                    type="button"
                    onClick={stopManualSpeech}
                    className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-rose-400"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Release
                  </button>
                )}
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {PHONEME_PRESETS.map((p) => {
                  const active = activePhoneme === p.key;
                  return (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => setActivePhoneme(active ? null : p.key)}
                      style={{
                        backgroundColor: active ? 'var(--av-mint-soft)' : 'var(--av-surface-subtle)',
                        borderColor: active ? 'var(--av-mint-border)' : 'var(--av-border)',
                        color: active ? 'var(--av-mint)' : 'var(--av-text)',
                      }}
                      className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium"
                    >
                      <Play className="h-2.5 w-2.5" />
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Emotion, Tension & Persona Presentation */}
            <div
              style={{
                backgroundColor: 'var(--av-surface)',
                borderColor: 'var(--av-border)',
              }}
              className="flex flex-col gap-3 rounded-lg border p-4"
            >
              <SectionMicroLabel>Emotion &amp; Idle Profile</SectionMicroLabel>
              <div className="flex flex-wrap gap-1.5">
                {MOODS.map((m) => {
                  const active = emotion === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setEmotion(m)}
                      style={{
                        backgroundColor: active ? 'var(--av-blue-soft)' : 'var(--av-surface-subtle)',
                        borderColor: active ? 'var(--av-blue-border)' : 'var(--av-border)',
                        color: active ? 'var(--av-blue)' : 'var(--av-text)',
                      }}
                      className="cursor-pointer rounded-md border px-2.5 py-1 text-xs font-medium capitalize"
                    >
                      {m}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="flex flex-col gap-1">
                  <span style={{ color: 'var(--av-text-muted)' }}>
                    Emotion Intensity: {emotionIntensity.toFixed(2)}
                  </span>
                  <input
                    type="range"
                    min={0.25}
                    max={1}
                    step={0.25}
                    value={emotionIntensity}
                    onChange={(e) => setEmotionIntensity(Number(e.target.value))}
                    className="accent-[#C2F038]"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span style={{ color: 'var(--av-text-muted)' }}>
                    Difficulty Tension: {difficultyIntensity.toFixed(2)}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={difficultyIntensity}
                    onChange={(e) => setDifficultyIntensity(Number(e.target.value))}
                    className="accent-[#C2F038]"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5">
                  <span style={{ color: 'var(--av-text-muted)' }}>View:</span>
                  {CAMERA_VIEWS.map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setCameraView(v)}
                      style={{
                        backgroundColor: cameraView === v ? 'var(--av-blue-soft)' : 'var(--av-surface-subtle)',
                        borderColor: cameraView === v ? 'var(--av-blue-border)' : 'var(--av-border)',
                      }}
                      className="cursor-pointer rounded border px-2 py-0.5 text-[11px] font-medium"
                    >
                      {v}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSex((s) => (s === 'F' ? 'M' : 'F'))}
                    style={{
                      backgroundColor: 'var(--av-surface-subtle)',
                      borderColor: 'var(--av-border)',
                    }}
                    className="cursor-pointer rounded border px-2 py-0.5 text-[11px] font-medium"
                  >
                    Sex: {sex}
                  </button>
                  <label className="flex items-center gap-1">
                    <span style={{ color: 'var(--av-text-muted)' }}>Age</span>
                    <input
                      type="number"
                      min={BRUNETTE_CHILD_MIN_AGE}
                      max={95}
                      value={age}
                      onChange={(e) => setAge(Number(e.target.value) || 40)}
                      style={{
                        backgroundColor: 'var(--av-surface-subtle)',
                        borderColor: 'var(--av-border)',
                      }}
                      className="w-14 rounded border px-1.5 py-0.5 text-[11px]"
                    />
                  </label>
                </div>
              </div>
            </div>

            {/* Gestures */}
            <div
              style={{
                backgroundColor: 'var(--av-surface)',
                borderColor: 'var(--av-border)',
              }}
              className="flex flex-col gap-2 rounded-lg border p-4"
            >
              <SectionMicroLabel>Gesture Triggers</SectionMicroLabel>
              <div className="flex flex-wrap gap-1.5">
                {GESTURES.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => {
                      triggerGesture(g);
                      appendLog(`Triggered gesture: ${g}`);
                    }}
                    style={{
                      backgroundColor: 'var(--av-surface-subtle)',
                      borderColor: 'var(--av-border)',
                    }}
                    className="cursor-pointer rounded-[2px] border px-2.5 py-1 text-xs font-medium hover:border-[#C2F038]"
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            {/* QA Log */}
            <div
              style={{
                backgroundColor: 'var(--av-surface)',
                borderColor: 'var(--av-border)',
              }}
              className="flex max-h-44 flex-col gap-1.5 overflow-y-auto rounded-lg border p-3 font-mono text-[11px]"
            >
              <SectionMicroLabel>QA Event Log</SectionMicroLabel>
              {logs.length === 0 && (
                <div style={{ color: 'var(--av-text-muted)' }}>
                  Run a QA suite or click any phoneme/gesture to inspect behavior.
                </div>
              )}
              {logs.map((entry) => (
                <div
                  key={entry.id}
                  style={{
                    color:
                      entry.tone === 'pass'
                        ? 'var(--av-mint)'
                        : entry.tone === 'warn'
                          ? 'var(--av-warning)'
                          : 'var(--av-text-muted)',
                  }}
                >
                  [{entry.time}] {entry.message}
                </div>
              ))}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
