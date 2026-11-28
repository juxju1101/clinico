'use client';

import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { TalkingHeadAvatar } from './TalkingHeadAvatar';
import {
  ZERO_LIP_SYNC_BANDS,
  normalizeAvatarMood,
  type AvatarCameraView,
  type AvatarConfig,
  type AvatarController,
  type AvatarGesture,
  type AvatarInputState,
  type AvatarLoadState,
  type AvatarMood,
  type AvatarTelemetrySnapshot,
  type EmotionEvent,
  type LipSyncBands,
} from './types';

export interface UseAvatarControllerOptions extends AvatarInputState {
  /** Override GLB URL (defaults to `/avatars/brunette.glb`). */
  avatarUrl?: string;
  /** Camera framing preset (defaults to `'upper'`). */
  cameraView?: AvatarCameraView;
  /** Zero-rerender 60fps ref-driven audio bands (preferred for live voice sessions). */
  audioBandsRef?: React.RefObject<LipSyncBands>;
  /** Optional RMS multiplier applied when pumping `audioBandsRef` (defaults to `1`). */
  rmsGain?: number;
  /** Optional remote MediaStream for direct WebRTC audio lip-sync. */
  remoteStream?: MediaStream | null;
  /** Called once the avatar rig finishes loading. */
  onReady?: (controller: AvatarController) => void;
  /** Called if loading fails. */
  onError?: (error: string) => void;
}

export interface UseAvatarControllerResult {
  containerRef: React.RefObject<HTMLDivElement | null>;
  controller: AvatarController | null;
  loadState: AvatarLoadState;
  progress: number;
  error: string | null;
  resolvedMood: AvatarMood;
  triggerGesture: (gesture: AvatarGesture, durationS?: number) => void;
  setMood: (mood: AvatarMood, intensity?: number) => void;
  setView: (view: AvatarCameraView) => void;
  applyEmotion: (event: EmotionEvent) => void;
  attachAudioStream: (stream: MediaStream) => void;
  attachAudioElement: (el: HTMLMediaElement) => void;
  detachAudio: () => void;
  setAudioBands: (bands: LipSyncBands, cueText?: string) => void;
  setMouthLevel: (level: number) => void;
  getTelemetry: () => AvatarTelemetrySnapshot;
}

const DEFAULT_AVATAR_URL = '/avatars/brunette.glb';

/**
 * Headless controller hook that owns the TalkingHead WebGL lifecycle,
 * reactive emotion/lip-sync/idle-profile synchronization, and clean disposal.
 */
export function useAvatarController(
  options: UseAvatarControllerOptions = {},
): UseAvatarControllerResult {
  const {
    avatarUrl = DEFAULT_AVATAR_URL,
    cameraView = 'upper',
    emotion,
    emotionIntensity = 1,
    difficultyIntensity,
    personaPresentation,
    audioBands,
    audioBandsRef,
    rmsGain = 1,
    isSpeaking = false,
    cueText,
    remoteStream,
    onReady,
    onError,
  } = options;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const avatarRef = useRef<TalkingHeadAvatar | null>(null);
  const pendingLoadRef = useRef(Promise.resolve());
  const mountedRef = useRef(false);
  const cueTextRef = useRef<string | undefined>(cueText);
  const isSpeakingRef = useRef<boolean>(isSpeaking);

  useEffect(() => {
    cueTextRef.current = cueText;
  }, [cueText]);

  useEffect(() => {
    isSpeakingRef.current = isSpeaking;
  }, [isSpeaking]);

  const [controller, setController] = useState<AvatarController | null>(null);
  const [loadState, setLoadState] = useState<AvatarLoadState>('idle');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const resolvedMood = normalizeAvatarMood(emotion);
  const body: 'M' | 'F' = personaPresentation?.sex === 'M' ? 'M' : 'F';
  const clampedIntensity = Number.isFinite(emotionIntensity)
    ? Math.min(1, Math.max(0, emotionIntensity))
    : 1;

  const getInitialConfig = useEffectEvent((): AvatarConfig => ({
    url: avatarUrl,
    body,
    mood: resolvedMood,
    cameraView,
  }));

  const notifyReady = useEffectEvent((instance: AvatarController) => {
    onReady?.(instance);
  });

  const notifyError = useEffectEvent((message: string) => {
    onError?.(message);
  });

  // 1. Mount & dispose WebGL TalkingHead instance cleanly.
  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    mountedRef.current = true;
    const avatar = new TalkingHeadAvatar(node);
    avatarRef.current = avatar;

    return () => {
      mountedRef.current = false;
      avatar.detachAudio();
      avatarRef.current = null;
      setController(null);
      void pendingLoadRef.current.then(() => {
        avatar.dispose();
      });
    };
  }, []);

  // 2. Load or reload GLB when url or body changes, serialized via pendingLoadRef.
  useEffect(() => {
    const avatar = avatarRef.current;
    if (!avatar) return;
    let cancelled = false;

    setLoadState('loading');
    setProgress(0);
    setError(null);

    pendingLoadRef.current = pendingLoadRef.current.then(async () => {
      if (cancelled || !mountedRef.current) return;
      try {
        await avatar.load(getInitialConfig(), (pct) => {
          if (!cancelled && mountedRef.current) setProgress(pct);
        });
        if (cancelled || !mountedRef.current) return;
        setController(avatar);
        setLoadState('ready');
        notifyReady(avatar);
      } catch (err) {
        if (cancelled || !mountedRef.current) return;
        const message = err instanceof Error ? err.message : String(err);
        setError(message);
        setLoadState('error');
        notifyError(message);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [avatarUrl, body]);

  // 3. Camera framing updates without reloading the GLB.
  useEffect(() => {
    if (loadState === 'ready') {
      avatarRef.current?.setView(cameraView);
    }
  }, [loadState, cameraView]);

  // 4. Reactive mood + intensity sync.
  useEffect(() => {
    if (loadState !== 'ready') return;
    avatarRef.current?.setMood(resolvedMood, clampedIntensity);
  }, [loadState, resolvedMood, clampedIntensity]);

  // 5. Reactive idle profile (difficulty tension & age presentation).
  useEffect(() => {
    if (loadState !== 'ready') return;
    avatarRef.current?.setIdleProfile?.({
      difficultyIntensity,
      age: personaPresentation?.age,
    });
  }, [loadState, difficultyIntensity, personaPresentation?.age]);

  // 6a. High-frequency 60fps ref-driven audioBandsRef pump (zero React re-renders).
  useEffect(() => {
    if (loadState !== 'ready' || !audioBandsRef) return;
    const avatar = avatarRef.current;
    if (!avatar) return;
    let rafId = 0;
    const tick = () => {
      const bands = audioBandsRef.current ?? ZERO_LIP_SYNC_BANDS;
      if (isSpeakingRef.current || bands.rms > 0.005) {
        avatar.setAudioBands(
          {
            rms: Math.min(1, bands.rms * rmsGain),
            low: bands.low,
            mid: bands.mid,
            high: bands.high,
          },
          cueTextRef.current,
        );
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      avatar.setMouthLevel(0);
    };
  }, [loadState, audioBandsRef, rmsGain]);

  // 6b. Settle mouth cleanly when speaking stops in ref-driven mode.
  useEffect(() => {
    if (loadState !== 'ready' || !audioBandsRef || isSpeaking) return;
    avatarRef.current?.setMouthLevel(0);
  }, [loadState, audioBandsRef, isSpeaking]);

  // 6c. Reactive audioBands / isSpeaking sync (when driven declaratively).
  useEffect(() => {
    if (loadState !== 'ready' || audioBandsRef) return;
    const avatar = avatarRef.current;
    if (!avatar) return;
    if (audioBands !== undefined) {
      if (audioBands === null || !isSpeaking) {
        avatar.setAudioBands(ZERO_LIP_SYNC_BANDS, cueText);
      } else {
        avatar.setAudioBands(audioBands, cueText);
      }
    }
  }, [loadState, audioBandsRef, audioBands, isSpeaking, cueText]);

  // 7. Optional remote MediaStream attachment.
  useEffect(() => {
    if (loadState !== 'ready') return;
    const avatar = avatarRef.current;
    if (!avatar) return;
    if (remoteStream) {
      avatar.attachAudioStream(remoteStream);
    } else if (remoteStream === null) {
      avatar.detachAudio();
    }
  }, [loadState, remoteStream]);

  const triggerGesture = useCallback((gesture: AvatarGesture, durationS?: number) => {
    avatarRef.current?.playGesture(gesture, durationS);
  }, []);

  const setMood = useCallback((mood: AvatarMood, intensity = 1) => {
    avatarRef.current?.setMood(mood, intensity);
  }, []);

  const setView = useCallback((view: AvatarCameraView) => {
    avatarRef.current?.setView(view);
  }, []);

  const applyEmotion = useCallback((event: EmotionEvent) => {
    avatarRef.current?.applyEmotion(event);
  }, []);

  const attachAudioStream = useCallback((stream: MediaStream) => {
    avatarRef.current?.attachAudioStream(stream);
  }, []);

  const attachAudioElement = useCallback((el: HTMLMediaElement) => {
    avatarRef.current?.attachAudioElement(el);
  }, []);

  const detachAudio = useCallback(() => {
    avatarRef.current?.detachAudio();
  }, []);

  const setAudioBands = useCallback((bands: LipSyncBands, cue?: string) => {
    avatarRef.current?.setAudioBands(bands, cue);
  }, []);

  const setMouthLevel = useCallback((level: number) => {
    avatarRef.current?.setMouthLevel(level);
  }, []);

  const telemetryStateRef = useRef({
    loadState,
    progress,
    error,
    resolvedMood,
    clampedIntensity,
    isSpeaking,
  });

  useEffect(() => {
    telemetryStateRef.current = {
      loadState,
      progress,
      error,
      resolvedMood,
      clampedIntensity,
      isSpeaking,
    };
  }, [loadState, progress, error, resolvedMood, clampedIntensity, isSpeaking]);

  const getTelemetry = useCallback((): AvatarTelemetrySnapshot => {
    const avatar = avatarRef.current;
    const snap = avatar?.getTelemetrySnapshot?.();
    const state = telemetryStateRef.current;
    return {
      loadState: state.loadState,
      progress: state.progress,
      error: state.error,
      mood: state.resolvedMood,
      moodIntensity: state.clampedIntensity,
      isSpeaking: snap?.isSpeaking ?? state.isSpeaking,
      mouthLevel: avatar?.level ?? 0,
      activeGesture: snap?.activeGesture ?? null,
      visemes: snap?.visemes ?? {},
    };
  }, []);

  return {
    containerRef,
    controller,
    loadState,
    progress,
    error,
    resolvedMood,
    triggerGesture,
    setMood,
    setView,
    applyEmotion,
    attachAudioStream,
    attachAudioElement,
    detachAudio,
    setAudioBands,
    setMouthLevel,
    getTelemetry,
  };
}
