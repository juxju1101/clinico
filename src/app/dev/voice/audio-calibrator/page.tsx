"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  Mic,
  MicOff,
  Moon,
  Radio,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sun,
  Volume2,
  Waves,
  Zap,
} from "lucide-react";
import { AveliosLogo } from "@/components/avelios/AveliosLogo";
import {
  ClinicalBadge,
  SectionMicroLabel,
  SegmentedControl,
  type ClinicalBadgeTone,
} from "@/components/avelios/AveliosPrimitives";
import {
  AcousticEchoGuard,
  AmbientNoiseMonitor,
  DEFAULT_CALIBRATION_PROFILE,
  calibrateNoiseFloor,
  clearCalibrationProfile,
  loadCalibrationProfile,
  rmsToDb,
  type MicInputMode,
  type NoiseCalibrationProfile,
  type NoiseEnvironmentLabel,
  type NoiseMeterSnapshot,
} from "@/modules/voice";

interface StressTestResult {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

const ENV_BADGE_TONE: Record<NoiseEnvironmentLabel, ClinicalBadgeTone> = {
  quiet: "mint",
  office: "blue",
  hackathon_hall: "warning",
  loud_stage: "danger",
};

const ENV_LABEL_TEXT: Record<NoiseEnvironmentLabel, string> = {
  quiet: "Quiet Room",
  office: "Office / Clinic",
  hackathon_hall: "Hackathon Hall",
  loud_stage: "Loud Stage",
};

function dbToPercent(db: number): number {
  // Map [-70, 0] dBFS to [0, 100]%
  const clamped = Math.max(-70, Math.min(0, db));
  return ((clamped + 70) / 70) * 100;
}

function makeInitialSnapshot(
  profile: NoiseCalibrationProfile
): NoiseMeterSnapshot {
  return {
    rms: 0,
    db: -90,
    noiseFloorRms: profile.baselineRms,
    noiseFloorDb: profile.noiseFloorDb,
    effectiveThresholdRms: profile.vadThresholdRms,
    effectiveThresholdDb: profile.vadThresholdDb,
    isPatientSpeaking: false,
    speechDetected: false,
    bargeInAllowed: false,
    echoGuardActive: false,
    sustainedSpeechMs: 0,
    rejectedBursts: 0,
    bands: profile.spectralFloor,
  };
}

export default function AudioCalibratorPage() {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [profile, setProfile] = useState<NoiseCalibrationProfile>(
    DEFAULT_CALIBRATION_PROFILE
  );
  const [hasSavedProfile, setHasSavedProfile] = useState<boolean>(false);
  const [micMode, setMicMode] = useState<MicInputMode>("open_mic");
  const [isMonitoring, setIsMonitoring] = useState<boolean>(false);
  const [isCalibrating, setIsCalibrating] = useState<boolean>(false);
  const [calibrationProgress, setCalibrationProgress] = useState<number>(0);
  const [isPatientSpeaking, setIsPatientSpeaking] = useState<boolean>(false);
  const [meter, setMeter] = useState<NoiseMeterSnapshot>(() =>
    makeInitialSnapshot(DEFAULT_CALIBRATION_PROFILE)
  );
  const [error, setError] = useState<string | null>(null);
  const [stressResults, setStressResults] = useState<StressTestResult[]>([]);
  const [simStatus, setSimStatus] = useState<string | null>(null);

  const monitorRef = useRef<AmbientNoiseMonitor | null>(null);
  const simGuardRef = useRef<AcousticEchoGuard>(
    new AcousticEchoGuard(DEFAULT_CALIBRATION_PROFILE)
  );
  const isPatientSpeakingRef = useRef<boolean>(false);
  const simTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    isPatientSpeakingRef.current = isPatientSpeaking;
  }, [isPatientSpeaking]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      const saved = loadCalibrationProfile();
      if (saved) {
        setProfile(saved);
        setHasSavedProfile(true);
        simGuardRef.current.updateProfile(saved);
        setMeter(makeInitialSnapshot(saved));
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const stopMonitor = useCallback(async () => {
    const m = monitorRef.current;
    monitorRef.current = null;
    if (m) {
      await m.stop();
    }
    setIsMonitoring(false);
  }, []);

  const startMonitor = useCallback(async () => {
    setError(null);
    await stopMonitor();
    const monitor = new AmbientNoiseMonitor({
      profile,
      isPatientSpeaking: () => isPatientSpeakingRef.current,
      onMeter: (snapshot) => {
        setMeter(snapshot);
      },
      onError: (err) => {
        setError(err.message);
      },
    });
    monitorRef.current = monitor;
    try {
      await monitor.start();
      setIsMonitoring(true);
    } catch (err) {
      monitorRef.current = null;
      setIsMonitoring(false);
      setError(
        err instanceof Error ? err.message : "Unable to access microphone."
      );
    }
  }, [profile, stopMonitor]);

  useEffect(() => {
    return () => {
      if (simTimerRef.current !== null) {
        clearInterval(simTimerRef.current);
      }
      if (monitorRef.current) {
        void monitorRef.current.stop();
      }
    };
  }, []);

  const handleCalibrate3s = async () => {
    setError(null);
    setIsCalibrating(true);
    setCalibrationProgress(0);

    try {
      const existingStream = monitorRef.current?.getStream() ?? undefined;
      const nextProfile = await calibrateNoiseFloor({
        durationMs: 3000,
        stream: existingStream,
        onProgress: (progress, currentDb, currentRms) => {
          setCalibrationProgress(progress);
          setMeter((prev) => ({
            ...prev,
            rms: currentRms,
            db: currentDb,
          }));
        },
      });
      setProfile(nextProfile);
      setHasSavedProfile(true);
      simGuardRef.current.updateProfile(nextProfile);
      simGuardRef.current.reset();
      monitorRef.current?.updateProfile(nextProfile);
      setMeter(makeInitialSnapshot(nextProfile));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Room noise calibration failed."
      );
    } finally {
      setIsCalibrating(false);
      setCalibrationProgress(0);
    }
  };

  const handleResetProfile = () => {
    clearCalibrationProfile();
    setProfile(DEFAULT_CALIBRATION_PROFILE);
    setHasSavedProfile(false);
    simGuardRef.current.updateProfile(DEFAULT_CALIBRATION_PROFILE);
    simGuardRef.current.reset();
    monitorRef.current?.updateProfile(DEFAULT_CALIBRATION_PROFILE);
    setMeter(makeInitialSnapshot(DEFAULT_CALIBRATION_PROFILE));
    setStressResults([]);
    setSimStatus(null);
  };

  const runSyntheticBurst = (
    label: string,
    durationMs: number,
    amplitudeRms: number,
    patientSpeaking: boolean
  ) => {
    if (simTimerRef.current !== null) {
      clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }
    setIsPatientSpeaking(patientSpeaking);
    isPatientSpeakingRef.current = patientSpeaking;

    const guard = simGuardRef.current;
    guard.updateProfile(profile);
    const stepMs = 20;
    let elapsed = 0;
    let simNow = performance.now();
    let maxSustained = 0;
    let allowed = false;

    setSimStatus(`Running: ${label} (${durationMs}ms @ ${rmsToDb(amplitudeRms)} dBFS)...`);

    simTimerRef.current = setInterval(() => {
      elapsed += stepMs;
      simNow += stepMs;
      const active = elapsed <= durationMs;
      const frameRms = active ? amplitudeRms : profile.baselineRms * 0.85;
      const decision = guard.evaluateFrame(frameRms, simNow, patientSpeaking);

      if (decision.sustainedSpeechMs > maxSustained) {
        maxSustained = decision.sustainedSpeechMs;
      }
      if (decision.bargeInAllowed) {
        allowed = true;
      }

      setMeter({
        rms: frameRms,
        db: rmsToDb(frameRms),
        noiseFloorRms: profile.baselineRms,
        noiseFloorDb: profile.noiseFloorDb,
        effectiveThresholdRms: decision.effectiveThresholdRms,
        effectiveThresholdDb: decision.effectiveThresholdDb,
        isPatientSpeaking: patientSpeaking,
        speechDetected: decision.speechDetected,
        bargeInAllowed: decision.bargeInAllowed,
        echoGuardActive: decision.echoGuardActive,
        sustainedSpeechMs: decision.sustainedSpeechMs,
        rejectedBursts: decision.rejectedBursts,
        bands: profile.spectralFloor,
      });

      if (elapsed >= durationMs + 120) {
        if (simTimerRef.current !== null) {
          clearInterval(simTimerRef.current);
          simTimerRef.current = null;
        }
        setSimStatus(
          `${label}: ${allowed ? "BARGE-IN ALLOWED" : "BLEED REJECTED"} (peak sustain ${Math.round(maxSustained)}ms)`
        );
      }
    }, stepMs);
  };

  const runFullStressSuite = () => {
    const guard = new AcousticEchoGuard(profile);
    const results: StressTestResult[] = [];
    let t = 1000;

    // 1. Ambient hall noise while patient is silent -> should NOT trigger speech
    let ambientTriggered = false;
    for (let i = 0; i < 15; i++) {
      t += 20;
      const d = guard.evaluateFrame(profile.baselineRms * 1.1, t, false);
      if (d.speechDetected) ambientTriggered = true;
    }
    results.push({
      id: "ambient-idle",
      label: "Ambient Hall Baseline (Patient Silent)",
      passed: !ambientTriggered,
      detail: ambientTriggered
        ? "False VAD trigger on baseline room noise"
        : `Cleanly below VAD threshold (${profile.vadThresholdDb} dBFS)`,
    });

    // 2. Speaker bleed burst (100ms) while patient is speaking -> MUST be rejected
    const bleedRms = Math.min(0.4, profile.vadThresholdRms * 1.25);
    let bleedAllowed = false;
    for (let i = 0; i < 5; i++) {
      t += 20;
      const d = guard.evaluateFrame(bleedRms, t, true);
      if (d.bargeInAllowed) bleedAllowed = true;
    }
    t += 60;
    guard.evaluateFrame(profile.baselineRms, t, true);
    results.push({
      id: "speaker-bleed-100ms",
      label: "Speaker Bleed Burst (100ms @ 1.25x VAD)",
      passed: !bleedAllowed,
      detail: bleedAllowed
        ? "Speaker bleed triggered false barge-in"
        : `Rejected by Echo Guard (multiplier ${profile.echoGuardThresholdMultiplier}x)`,
    });

    // 3. Loud hall chatter spike (140ms) while patient is speaking -> MUST be rejected (<180ms)
    const chatterRms = Math.min(
      0.5,
      profile.vadThresholdRms * profile.echoGuardThresholdMultiplier * 1.15
    );
    let chatterAllowed = false;
    for (let i = 0; i < 7; i++) {
      t += 20;
      const d = guard.evaluateFrame(chatterRms, t, true);
      if (d.bargeInAllowed) chatterAllowed = true;
    }
    t += 60;
    const postChatter = guard.evaluateFrame(profile.baselineRms, t, true);
    results.push({
      id: "hall-chatter-140ms",
      label: "Loud Hall Chatter Spike (140ms < 180ms)",
      passed: !chatterAllowed && postChatter.rejectedBursts >= 1,
      detail: chatterAllowed
        ? "Short chatter spike falsely interrupted patient"
        : `Rejected under >${profile.echoGuardSustainMs}ms sustain gate (rejectedBursts=${postChatter.rejectedBursts})`,
    });

    // 4. Real human interruption (240ms) while patient is speaking -> MUST allow barge-in
    const humanRms = Math.min(
      0.52,
      profile.vadThresholdRms * profile.echoGuardThresholdMultiplier * 1.25
    );
    let humanAllowed = false;
    let sustainAtTrigger = 0;
    for (let i = 0; i < 12; i++) {
      t += 20;
      const d = guard.evaluateFrame(humanRms, t, true);
      if (d.bargeInAllowed && !humanAllowed) {
        humanAllowed = true;
        sustainAtTrigger = d.sustainedSpeechMs;
      }
    }
    results.push({
      id: "human-bargein-240ms",
      label: "Real Human Interruption (240ms > 180ms)",
      passed: humanAllowed && sustainAtTrigger > profile.echoGuardSustainMs,
      detail: humanAllowed
        ? `Crisp barge-in triggered at ${sustainAtTrigger}ms sustained speech`
        : "Failed to allow sustained human interruption",
    });

    setStressResults(results);
    setSimStatus(
      `Suite complete: ${results.filter((r) => r.passed).length}/${results.length} checks passed`
    );
  };

  const livePercent = useMemo(() => dbToPercent(meter.db), [meter.db]);
  const floorPercent = useMemo(
    () => dbToPercent(profile.noiseFloorDb),
    [profile.noiseFloorDb]
  );
  const vadPercent = useMemo(
    () => dbToPercent(profile.vadThresholdDb),
    [profile.vadThresholdDb]
  );
  const echoVadPercent = useMemo(
    () =>
      dbToPercent(
        rmsToDb(profile.vadThresholdRms * profile.echoGuardThresholdMultiplier)
      ),
    [profile.vadThresholdRms, profile.echoGuardThresholdMultiplier]
  );

  return (
    <div
      data-theme={theme}
      className="avelios-theme min-h-screen transition-colors"
      style={{
        backgroundColor: "var(--av-bg)",
        color: "var(--av-text)",
      }}
    >
      {/* Top Clinical Header */}
      <header
        className="border-b px-6 py-3 flex flex-wrap items-center justify-between gap-3"
        style={{
          backgroundColor: "var(--av-surface)",
          borderColor: "var(--av-border)",
        }}
      >
        <div className="flex items-center gap-3">
          <AveliosLogo />
          <div
            className="h-5 w-px"
            style={{ backgroundColor: "var(--av-border)" }}
          />
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold tracking-tight">
                Audio Calibrator &amp; Echo Guard
              </h1>
              <ClinicalBadge tone={ENV_BADGE_TONE[profile.environmentLabel]}>
                {ENV_LABEL_TEXT[profile.environmentLabel]}
              </ClinicalBadge>
            </div>
            <p
              className="text-xs"
              style={{ color: "var(--av-text-muted)" }}
            >
              Hackathon Hall Noise Profiler · 180ms Acoustic Self-Interruption
              Guard
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/dev/voice"
            className="inline-flex items-center gap-1.5 rounded-md border px-2.5 h-8 text-xs font-medium transition-colors"
            style={{
              backgroundColor: "var(--av-surface-subtle)",
              borderColor: "var(--av-border)",
              color: "var(--av-text)",
            }}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voice Sandbox
          </Link>

          <div
            className="inline-flex items-center rounded-lg p-0.5 h-8"
            style={{ backgroundColor: "var(--av-surface-subtle)" }}
            role="group"
            aria-label="Theme Switch"
          >
            <button
              type="button"
              onClick={() => setTheme("dark")}
              title="Dark Mode"
              style={{
                backgroundColor:
                  theme === "dark" ? "var(--av-surface)" : "transparent",
                color:
                  theme === "dark" ? "var(--av-text)" : "var(--av-text-muted)",
              }}
              className="h-7 w-7 inline-flex items-center justify-center rounded-md cursor-pointer"
            >
              <Moon className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setTheme("light")}
              title="Light Mode"
              style={{
                backgroundColor:
                  theme === "light" ? "var(--av-surface)" : "transparent",
                color:
                  theme === "light" ? "var(--av-text)" : "var(--av-text-muted)",
              }}
              className="h-7 w-7 inline-flex items-center justify-center rounded-md cursor-pointer"
            >
              <Sun className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl p-6 space-y-5">
        {error && (
          <div
            className="rounded-lg border px-4 py-2.5 text-xs flex items-center justify-between"
            style={{
              backgroundColor: "var(--av-danger-soft)",
              borderColor: "var(--av-danger-border)",
              color: "var(--av-danger)",
            }}
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Controls Row */}
        <section
          className="rounded-none border p-4 flex flex-wrap items-center justify-between gap-4"
          style={{
            backgroundColor: "var(--av-surface)",
            borderColor: "var(--av-border)",
          }}
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleCalibrate3s()}
              disabled={isCalibrating}
              className="inline-flex items-center gap-2 rounded-full px-4 h-9 text-xs font-semibold text-[#0B0E11] transition-opacity disabled:opacity-60 cursor-pointer"
              style={{ backgroundColor: "var(--av-blue)" }}
            >
              <Sliders className="h-3.5 w-3.5" />
              {isCalibrating
                ? `Calibrating Room Noise... ${Math.round(calibrationProgress * 100)}%`
                : "Calibrate Room Noise (3s)"}
            </button>

            <button
              type="button"
              onClick={() =>
                void (isMonitoring ? stopMonitor() : startMonitor())
              }
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 h-9 text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: isMonitoring
                  ? "var(--av-mint-soft)"
                  : "var(--av-surface-subtle)",
                borderColor: isMonitoring
                  ? "var(--av-mint-border)"
                  : "var(--av-border)",
                color: isMonitoring ? "var(--av-mint)" : "var(--av-text)",
              }}
            >
              {isMonitoring ? (
                <>
                  <Radio className="h-3.5 w-3.5 animate-pulse" />
                  Stop Live Mic
                </>
              ) : (
                <>
                  <Mic className="h-3.5 w-3.5" />
                  Start Live Mic
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleResetProfile}
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 h-9 text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: "var(--av-surface-subtle)",
                borderColor: "var(--av-border)",
                color: "var(--av-text-muted)",
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <SectionMicroLabel>Mic Mode</SectionMicroLabel>
              <SegmentedControl
                value={micMode}
                onChange={setMicMode}
                options={[
                  { value: "open_mic", label: "Open Mic" },
                  { value: "push_to_talk", label: "Push-to-Talk" },
                  { value: "muted", label: "Muted" },
                ]}
              />
            </div>

            <button
              type="button"
              onClick={() => setIsPatientSpeaking((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 h-8 text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: isPatientSpeaking
                  ? "var(--av-warning-soft)"
                  : "var(--av-surface-subtle)",
                borderColor: isPatientSpeaking
                  ? "var(--av-warning-border)"
                  : "var(--av-border)",
                color: isPatientSpeaking
                  ? "var(--av-warning)"
                  : "var(--av-text-muted)",
              }}
            >
              <Volume2 className="h-3.5 w-3.5" />
              {isPatientSpeaking
                ? "Patient Speaking (Echo Guard ON)"
                : "Patient Silent"}
            </button>
          </div>
        </section>

        {/* Live Meter + Profile Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Live Ambient Noise & Threshold Visualizer */}
          <section
            className="lg:col-span-2 rounded-none border p-5 space-y-4"
            style={{
              backgroundColor: "var(--av-surface)",
              borderColor: "var(--av-border)",
            }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity
                  className="h-4 w-4"
                  style={{ color: "var(--av-blue)" }}
                />
                <SectionMicroLabel>
                  Live Ambient Noise &amp; Dynamic VAD Threshold
                </SectionMicroLabel>
              </div>
              <div className="flex items-center gap-2">
                {micMode === "muted" ? (
                  <ClinicalBadge tone="neutral">
                    <MicOff className="h-3 w-3" /> Muted
                  </ClinicalBadge>
                ) : meter.echoGuardActive ? (
                  <ClinicalBadge
                    tone={meter.bargeInAllowed ? "mint" : "warning"}
                  >
                    <ShieldCheck className="h-3 w-3" />
                    {meter.bargeInAllowed
                      ? "Barge-In Allowed (>180ms)"
                      : "Echo Guard Active"}
                  </ClinicalBadge>
                ) : (
                  <ClinicalBadge tone={meter.speechDetected ? "mint" : "blue"}>
                    {meter.speechDetected ? "Speech Active" : "Idle Floor"}
                  </ClinicalBadge>
                )}
              </div>
            </div>

            {/* Calibration Progress Bar */}
            {isCalibrating && (
              <div className="space-y-1">
                <div
                  className="h-2 w-full rounded-full overflow-hidden"
                  style={{ backgroundColor: "var(--av-surface-subtle)" }}
                >
                  <div
                    className="h-full transition-all duration-75"
                    style={{
                      width: `${Math.round(calibrationProgress * 100)}%`,
                      backgroundColor: "var(--av-blue)",
                    }}
                  />
                </div>
                <p
                  className="text-[11px] font-mono"
                  style={{ color: "var(--av-text-muted)" }}
                >
                  Profiling room acoustics (RMS + 3-band spectral floor)...{" "}
                  {Math.round(calibrationProgress * 100)}%
                </p>
              </div>
            )}

            {/* Main dBFS Meter */}
            <div className="space-y-2">
              <div className="flex items-baseline justify-between font-mono text-xs">
                <span>
                  Input:{" "}
                  <strong className="text-sm">{meter.db.toFixed(1)} dBFS</strong>{" "}
                  <span style={{ color: "var(--av-text-muted)" }}>
                    (RMS {meter.rms.toFixed(4)})
                  </span>
                </span>
                <span style={{ color: "var(--av-text-muted)" }}>
                  Effective Gate:{" "}
                  <strong style={{ color: "var(--av-text)" }}>
                    {meter.effectiveThresholdDb.toFixed(1)} dBFS
                  </strong>
                </span>
              </div>

              <div
                className="relative h-7 w-full rounded-lg border overflow-hidden"
                style={{
                  backgroundColor: "var(--av-surface-subtle)",
                  borderColor: "var(--av-border)",
                }}
              >
                {/* Live RMS Fill */}
                <div
                  className="h-full transition-all duration-75"
                  style={{
                    width: `${livePercent}%`,
                    backgroundColor: meter.bargeInAllowed
                      ? "var(--av-mint)"
                      : meter.speechDetected
                        ? "var(--av-warning)"
                        : "var(--av-blue)",
                  }}
                />
                {/* Noise Floor Marker */}
                <div
                  title={`Noise Floor: ${profile.noiseFloorDb} dBFS`}
                  className="absolute top-0 bottom-0 w-0.5"
                  style={{
                    left: `${floorPercent}%`,
                    backgroundColor: "var(--av-text-muted)",
                  }}
                />
                {/* Base VAD Threshold Marker */}
                <div
                  title={`Base VAD: ${profile.vadThresholdDb} dBFS`}
                  className="absolute top-0 bottom-0 w-0.5"
                  style={{
                    left: `${vadPercent}%`,
                    backgroundColor: "var(--av-mint)",
                  }}
                />
                {/* Echo-Guard Threshold Marker */}
                <div
                  title={`Echo-Guard VAD: ${rmsToDb(profile.vadThresholdRms * profile.echoGuardThresholdMultiplier)} dBFS`}
                  className="absolute top-0 bottom-0 w-0.5"
                  style={{
                    left: `${echoVadPercent}%`,
                    backgroundColor: "var(--av-warning)",
                  }}
                />
              </div>

              <div
                className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono"
                style={{ color: "var(--av-text-muted)" }}
              >
                <span>-70 dBFS</span>
                <span>
                  Floor: {profile.noiseFloorDb} dBFS · Base VAD:{" "}
                  {profile.vadThresholdDb} dBFS · Echo Gate:{" "}
                  {rmsToDb(
                    profile.vadThresholdRms *
                      profile.echoGuardThresholdMultiplier
                  )}{" "}
                  dBFS
                </span>
                <span>0 dBFS</span>
              </div>
            </div>

            {/* 3-Band Spectral Floor + Echo Guard Telemetry */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
              <div
                className="rounded-lg border p-3"
                style={{
                  backgroundColor: "var(--av-surface-subtle)",
                  borderColor: "var(--av-border)",
                }}
              >
                <div
                  className="text-[10px] uppercase tracking-wider"
                  style={{ color: "var(--av-label)" }}
                >
                  Low (100-600Hz)
                </div>
                <div className="mt-1 font-mono text-sm font-semibold">
                  {(meter.bands.low * 100).toFixed(1)}%
                </div>
              </div>
              <div
                className="rounded-lg border p-3"
                style={{
                  backgroundColor: "var(--av-surface-subtle)",
                  borderColor: "var(--av-border)",
                }}
              >
                <div
                  className="text-[10px] uppercase tracking-wider"
                  style={{ color: "var(--av-label)" }}
                >
                  Mid (0.6-2.5kHz)
                </div>
                <div className="mt-1 font-mono text-sm font-semibold">
                  {(meter.bands.mid * 100).toFixed(1)}%
                </div>
              </div>
              <div
                className="rounded-lg border p-3"
                style={{
                  backgroundColor: "var(--av-surface-subtle)",
                  borderColor: "var(--av-border)",
                }}
              >
                <div
                  className="text-[10px] uppercase tracking-wider"
                  style={{ color: "var(--av-label)" }}
                >
                  Sustained Speech
                </div>
                <div className="mt-1 font-mono text-sm font-semibold">
                  {Math.round(meter.sustainedSpeechMs)} ms
                </div>
              </div>
              <div
                className="rounded-lg border p-3"
                style={{
                  backgroundColor: "var(--av-surface-subtle)",
                  borderColor: "var(--av-border)",
                }}
              >
                <div
                  className="text-[10px] uppercase tracking-wider"
                  style={{ color: "var(--av-label)" }}
                >
                  Bleed Rejected
                </div>
                <div
                  className="mt-1 font-mono text-sm font-semibold"
                  style={{ color: "var(--av-mint)" }}
                >
                  {meter.rejectedBursts} bursts
                </div>
              </div>
            </div>
          </section>

          {/* Saved Profile Card */}
          <section
            className="rounded-none border p-5 space-y-3"
            style={{
              backgroundColor: "var(--av-surface)",
              borderColor: "var(--av-border)",
            }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Waves
                  className="h-4 w-4"
                  style={{ color: "var(--av-mint)" }}
                />
                <SectionMicroLabel>Saved Calibration Profile</SectionMicroLabel>
              </div>
              <ClinicalBadge tone={hasSavedProfile ? "mint" : "neutral"}>
                {hasSavedProfile ? "localStorage" : "Default"}
              </ClinicalBadge>
            </div>

            <dl className="space-y-2 text-xs">
              <div className="flex justify-between">
                <dt style={{ color: "var(--av-text-muted)" }}>Baseline RMS</dt>
                <dd className="font-mono">{profile.baselineRms.toFixed(4)}</dd>
              </div>
              <div className="flex justify-between">
                <dt style={{ color: "var(--av-text-muted)" }}>Noise Floor</dt>
                <dd className="font-mono">{profile.noiseFloorDb} dBFS</dd>
              </div>
              <div className="flex justify-between">
                <dt style={{ color: "var(--av-text-muted)" }}>VAD Threshold</dt>
                <dd className="font-mono">
                  {profile.vadThresholdRms.toFixed(4)} ({profile.vadThresholdDb}{" "}
                  dBFS)
                </dd>
              </div>
              <div className="flex justify-between">
                <dt style={{ color: "var(--av-text-muted)" }}>VAD Hold Time</dt>
                <dd className="font-mono">{profile.vadHoldTimeMs} ms</dd>
              </div>
              <div className="flex justify-between">
                <dt style={{ color: "var(--av-text-muted)" }}>
                  Echo Multiplier
                </dt>
                <dd className="font-mono">
                  {profile.echoGuardThresholdMultiplier}x
                </dd>
              </div>
              <div className="flex justify-between">
                <dt style={{ color: "var(--av-text-muted)" }}>
                  Barge-In Sustain
                </dt>
                <dd className="font-mono">&gt; {profile.echoGuardSustainMs} ms</dd>
              </div>
              <div className="flex justify-between">
                <dt style={{ color: "var(--av-text-muted)" }}>Samples</dt>
                <dd className="font-mono">{profile.sampleCount}</dd>
              </div>
            </dl>
          </section>
        </div>

        {/* Simulated Hall-Noise Stress Test */}
        <section
          className="rounded-none border p-5 space-y-4"
          style={{
            backgroundColor: "var(--av-surface)",
            borderColor: "var(--av-border)",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert
                className="h-4 w-4"
                style={{ color: "var(--av-warning)" }}
              />
              <SectionMicroLabel>
                Simulated Hall-Noise &amp; Speaker-Bleed Stress Test
              </SectionMicroLabel>
            </div>
            {simStatus && (
              <span
                className="font-mono text-xs"
                style={{ color: "var(--av-text-muted)" }}
              >
                {simStatus}
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() =>
                runSyntheticBurst(
                  "Speaker Bleed Burst",
                  90,
                  Math.min(0.4, profile.vadThresholdRms * 1.25),
                  true
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 h-8 text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: "var(--av-surface-subtle)",
                borderColor: "var(--av-border)",
              }}
            >
              Inject Speaker Bleed (90ms)
            </button>

            <button
              type="button"
              onClick={() =>
                runSyntheticBurst(
                  "Hall Chatter Spike",
                  140,
                  Math.min(
                    0.5,
                    profile.vadThresholdRms *
                      profile.echoGuardThresholdMultiplier *
                      1.15
                  ),
                  true
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 h-8 text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: "var(--av-surface-subtle)",
                borderColor: "var(--av-border)",
              }}
            >
              Inject Hall Chatter (140ms)
            </button>

            <button
              type="button"
              onClick={() =>
                runSyntheticBurst(
                  "Real Human Barge-In",
                  260,
                  Math.min(
                    0.55,
                    profile.vadThresholdRms *
                      profile.echoGuardThresholdMultiplier *
                      1.3
                  ),
                  true
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 h-8 text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: "var(--av-mint-soft)",
                borderColor: "var(--av-mint-border)",
                color: "var(--av-mint)",
              }}
            >
              Inject Human Speech (260ms)
            </button>

            <button
              type="button"
              onClick={runFullStressSuite}
              className="inline-flex items-center gap-1.5 rounded-full px-3.5 h-8 text-xs font-semibold text-[#0B0E11] cursor-pointer"
              style={{ backgroundColor: "var(--av-blue)" }}
            >
              <Zap className="h-3.5 w-3.5" />
              Run Full Stress Suite
            </button>
          </div>

          {stressResults.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              {stressResults.map((res) => (
                <div
                  key={res.id}
                  className="rounded-lg border p-3 flex items-start gap-2.5"
                  style={{
                    backgroundColor: res.passed
                      ? "var(--av-mint-soft)"
                      : "var(--av-danger-soft)",
                    borderColor: res.passed
                      ? "var(--av-mint-border)"
                      : "var(--av-danger-border)",
                  }}
                >
                  <CheckCircle2
                    className="h-4 w-4 mt-0.5 shrink-0"
                    style={{
                      color: res.passed ? "var(--av-mint)" : "var(--av-danger)",
                    }}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold">{res.label}</div>
                    <div
                      className="text-[11px] mt-0.5"
                      style={{ color: "var(--av-text-muted)" }}
                    >
                      {res.detail}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
