'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef } from 'react';
import type { VipEventBus } from '@/types/events';
import type { EmotionState } from '@/types/patient';
import type { AvatarConfig, AvatarController, AvatarGesture, AvatarMood } from './types';

const AvatarView = dynamic(
  () => import('./AvatarView').then((module) => module.AvatarView),
  { ssr: false },
);

const MOOD_BY_EMOTION: Record<EmotionState, AvatarMood> = {
  neutral: 'neutral',
  anxious: 'anxious',
  in_pain: 'pain',
  defensive: 'angry',
  cooperative: 'neutral',
  confused: 'neutral',
  relieved: 'happy',
  distressed: 'anxious',
};

const GESTURE_BY_EMOTION: Partial<Record<EmotionState, AvatarGesture>> = {
  in_pain: 'wince',
  anxious: 'look_away',
  relieved: 'sigh',
  defensive: 'shake_head',
};

interface SessionAvatarProps {
  sessionId: string;
  eventBus: VipEventBus;
  baselineEmotion: EmotionState;
  config?: Omit<AvatarConfig, 'mood'>;
  /** The session's audio element remains responsible for playback. */
  remoteStream?: MediaStream | null;
  className?: string;
}

const DEFAULT_CONFIG = { url: '/avatars/brunette.glb', body: 'F', cameraView: 'upper' } as const;

export function SessionAvatar(props: SessionAvatarProps) {
  return <SessionAvatarContent key={props.sessionId} {...props} />;
}

function SessionAvatarContent({
  sessionId,
  eventBus,
  baselineEmotion,
  config = DEFAULT_CONFIG,
  remoteStream,
  className,
}: SessionAvatarProps) {
  const controller = useRef<AvatarController | null>(null);
  const currentMood = useRef<{ mood: AvatarMood; intensity: number } | null>(null);

  useEffect(() => eventBus.on('EMOTION_CHANGE', (event) => {
    if (event.sessionId !== sessionId) return;
    const { currentEmotion, previousEmotion, intensity } = event.payload;
    const mood = MOOD_BY_EMOTION[currentEmotion];
    currentMood.current = { mood, intensity };
    controller.current?.setMood(mood, intensity);
    if (currentEmotion !== previousEmotion) {
      const gesture = GESTURE_BY_EMOTION[currentEmotion];
      if (gesture) controller.current?.playGesture(gesture);
    }
  }), [eventBus, sessionId]);

  useEffect(() => {
    const avatar = controller.current;
    if (!avatar) return;
    if (remoteStream) avatar.attachAudioStream(remoteStream);
    else avatar.detachAudio();
  }, [remoteStream]);

  return (
    <AvatarView
      className={className}
      config={{ ...config, mood: MOOD_BY_EMOTION[baselineEmotion] }}
      onReady={(avatar) => {
        const previousController = controller.current;
        controller.current = avatar;
        if (currentMood.current) {
          const { mood, intensity } = currentMood.current;
          avatar.setMood(mood, intensity);
        }
        if (remoteStream && previousController !== avatar) avatar.attachAudioStream(remoteStream);
      }}
    />
  );
}
