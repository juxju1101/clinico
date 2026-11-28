import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  AcousticEchoGuard,
  DEFAULT_CALIBRATION_DURATION_MS,
  DEFAULT_TRANSIENT_SPIKE_SUSTAIN_MS,
  buildCalibrationProfileFromSamples,
  type NoiseSampleFrame,
} from "../../src/modules/voice/index";

function makeSamples(rmsValues: number[]): NoiseSampleFrame[] {
  return rmsValues.map((rms) => ({
    rms,
    bands: { low: rms * 1.1, mid: rms, high: rms * 0.6 },
  }));
}

describe("noiseCalibration — 2.5s ambient calibration & transient spike rejection", () => {
  test("default calibration duration is 2.5 seconds (2500ms)", () => {
    assert.equal(DEFAULT_CALIBRATION_DURATION_MS, 2500);
    const profile = buildCalibrationProfileFromSamples(
      makeSamples([0.008, 0.009, 0.01, 0.011])
    );
    assert.equal(profile.durationMs, 2500);
  });

  test("computes monotonically increasing dynamic RMS thresholds across quiet, office, and loud floors", () => {
    const quiet = buildCalibrationProfileFromSamples(
      makeSamples(Array.from({ length: 40 }, () => 0.008))
    );
    const office = buildCalibrationProfileFromSamples(
      makeSamples(Array.from({ length: 40 }, () => 0.025))
    );
    const loud = buildCalibrationProfileFromSamples(
      makeSamples(Array.from({ length: 40 }, () => 0.06))
    );

    assert.equal(quiet.environmentLabel, "quiet");
    assert.equal(office.environmentLabel, "office");
    assert.equal(loud.environmentLabel, "hackathon_hall");

    assert.ok(quiet.vadThresholdRms > quiet.baselineRms);
    assert.ok(office.vadThresholdRms > quiet.vadThresholdRms);
    assert.ok(loud.vadThresholdRms > office.vadThresholdRms);

    // Hold time increases in noisier rooms to tolerate pauses without chopping speech
    assert.ok(loud.vadHoldTimeMs >= office.vadHoldTimeMs);
    assert.ok(office.vadHoldTimeMs >= quiet.vadHoldTimeMs);
  });

  test("rejects brief transient spikes (keyboard click / desk bump) when idle, accepts sustained speech", () => {
    const profile = buildCalibrationProfileFromSamples(
      makeSamples(Array.from({ length: 30 }, () => 0.01))
    );
    const guard = new AcousticEchoGuard(profile);
    const loudRms = profile.vadThresholdRms * 2.5;
    const quietRms = profile.baselineRms * 0.5;

    // Brief 40ms transient spike (< DEFAULT_TRANSIENT_SPIKE_SUSTAIN_MS = 85ms)
    const f1 = guard.evaluateFrame(loudRms, 1000, false);
    assert.equal(f1.speechDetected, false);
    const f2 = guard.evaluateFrame(loudRms, 1040, false);
    assert.equal(f2.speechDetected, false);

    // Drop back to quiet after >35ms gap -> spike rejected and counted
    const f3 = guard.evaluateFrame(quietRms, 1090, false);
    assert.equal(f3.speechDetected, false);
    assert.equal(f3.burstRejectedNow, true);
    assert.equal(guard.getRejectedBursts(), 1);

    // Now simulate sustained human speech >= transientSustainMs
    const sustainMs =
      profile.transientSustainMs ?? DEFAULT_TRANSIENT_SPIKE_SUSTAIN_MS;
    guard.evaluateFrame(loudRms, 2000, false);
    guard.evaluateFrame(loudRms, 2000 + Math.floor(sustainMs / 2), false);
    const sustained = guard.evaluateFrame(loudRms, 2000 + sustainMs + 10, false);
    assert.equal(sustained.speechDetected, true);
    assert.equal(sustained.bargeInAllowed, true);

    // Short intra-phrase dip within vadHoldTimeMs keeps speech active
    const duringHold = guard.evaluateFrame(
      quietRms,
      2000 + sustainMs + 150,
      false
    );
    assert.equal(duringHold.speechDetected, true);
  });

  test("echo guard raises threshold and rejects speaker bleed while patient is speaking", () => {
    const profile = buildCalibrationProfileFromSamples(
      makeSamples(Array.from({ length: 30 }, () => 0.01))
    );
    const guard = new AcousticEchoGuard(profile);

    // Barely above idle threshold but below elevated echo-guard threshold
    const bleedRms = profile.vadThresholdRms * 1.2;
    const d1 = guard.evaluateFrame(bleedRms, 1000, true);
    assert.equal(d1.echoGuardActive, true);
    assert.equal(d1.bargeInAllowed, false);
    assert.ok(d1.effectiveThresholdRms > profile.vadThresholdRms);
  });
});
