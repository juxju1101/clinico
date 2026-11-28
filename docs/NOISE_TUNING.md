# Hackathon Venue Noise Calibration & Acoustic Echo Guard

## Overview

In noisy hackathon halls and stage demos, two failure modes degrade live voice consultations:
1. **False VAD barge-ins** triggered by background room chatter, HVAC hum, or applause.
2. **Self-interruption (speaker bleed)** when the simulated patient's loudspeaker output leaks back into the microphone and tricks the voice pipeline into interrupting itself.

The noise calibration & echo-guard subsystem (`src/modules/voice/noiseCalibration.ts`) solves both without breaking low-latency human interruptions.

---

## Architecture

### 1. 3-Second Ambient Room-Noise Profiler (`calibrateNoiseFloor()`)
- Captures 3,000 ms of ambient room audio via Web Audio `AnalyserNode` (`fftSize = 1024`).
- Computes:
  - **Baseline RMS** (`50th` percentile) & **Peak RMS** (`92nd` percentile)
  - **Noise Floor (dBFS)** via `rmsToDb(baselineRms)`
  - **3-Band Spectral Floor** (`100–600 Hz` low vowel band, `600–2500 Hz` mid formant band, `3000–8000 Hz` high sibilant band)
- Dynamically tunes:
  - `vadThresholdRms`: `clamp(max(baselineRms * 1.9, peakRms * 1.38 + 0.008), 0.02, 0.26)`
  - `vadHoldTimeMs`: `220 ms` (quiet) up to `440 ms` (loud stage) to prevent mid-word clipping
  - `echoGuardThresholdMultiplier`: `1.55x` (quiet), `1.70x` (office), `1.85x` (hackathon hall), `2.05x` (loud stage)
- Persists the resulting `NoiseCalibrationProfile` to `localStorage` under key `avelios.voice.noiseCalibration.v1`.

### 2. Acoustic Echo & Self-Interruption Guard (`AcousticEchoGuard`)
- When the patient is **silent** (`isSpeaking === false`), `AcousticEchoGuard` uses the calibrated `vadThresholdRms` and `vadHoldTimeMs`.
- When the patient is **actively speaking** (`isSpeaking === true`):
  1. Raises the effective barge-in threshold to `vadThresholdRms * echoGuardThresholdMultiplier` (capped at `0.55`).
  2. Requires **sustained human speech energy for `> 180 ms`** (`echoGuardSustainMs`) above that elevated dynamic floor before setting `bargeInAllowed = true`.
  3. Tolerates brief intra-syllable micro-dips (`<= 35 ms`) without resetting the sustain timer.
  4. Rejects short speaker-bleed bursts and hall chatter spikes (`<= 180 ms`) and increments `rejectedBursts`.

### 3. Mic Input Modes (`useVoiceSession` & `audioIO.ts`)
- `micMode`: `"open_mic" | "push_to_talk" | "muted"`
  - **`open_mic`**: Continuous mic capture with live `NoiseMeterSnapshot` and `AcousticEchoGuard` telemetry.
  - **`push_to_talk`**: Spacebar hold-to-talk (unmutes on `keydown`, re-mutes on `keyup` / window `blur`).
  - **`muted`**: Demo-safe mute gate.
- `AmbientNoiseMonitor` (`src/modules/voice/audioIO.ts`) streams live `NoiseMeterSnapshot` frames (`db`, `rms`, `effectiveThresholdDb`, `echoGuardActive`, `sustainedSpeechMs`, `rejectedBursts`, `bands`) to `useVoiceSession` (`enableNoiseMeter: true`) and `/dev/voice/audio-calibrator`.

---

## Calibrating on Stage (`/dev/voice/audio-calibrator`)

1. Open `/dev/voice/audio-calibrator` before stepping onto the stage.
2. Click **Start Live Mic** to verify input levels in dBFS.
3. Ask everyone at the table to stay quiet (normal room/hall ambience only) and click **Calibrate Room Noise (3s)**.
4. Verify the environment badge (`Quiet Room`, `Office / Clinic`, `Hackathon Hall`, or `Loud Stage`) and check that the calibrated profile shows `localStorage` persistence.
5. Click **Run Full Stress Suite** (or inject synthetic `90ms` bleed / `140ms` chatter / `260ms` human speech bursts) to confirm false barge-ins are rejected while `> 180ms` human interruptions pass cleanly.
6. For maximum safety in extremely loud venues, switch **Mic Mode** to **Push-to-Talk** (Spacebar).
