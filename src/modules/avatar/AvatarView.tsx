'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { TalkingHeadAvatar } from './TalkingHeadAvatar';
import type { AvatarConfig, AvatarController } from './types';

interface Props {
  config: AvatarConfig;
  /** Called once the avatar is loaded; keep the controller to send moods, gestures and audio. */
  onReady?: (avatar: AvatarController) => void;
  className?: string;
}

export function AvatarView({ config, onReady, className }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const avatarRef = useRef<TalkingHeadAvatar | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const pendingLoad = useRef(Promise.resolve());
  const getConfig = useEffectEvent(() => config);
  const notifyReady = useEffectEvent((avatar: AvatarController) => onReady?.(avatar));

  useEffect(() => {
    if (!ref.current) return;
    const avatar = new TalkingHeadAvatar(ref.current);
    avatarRef.current = avatar;
    return () => {
      avatar.detachAudio();
      void pendingLoad.current.then(() => avatar.dispose());
      avatarRef.current = null;
    };
  }, []);

  // TalkingHead mutates a shared scene as each model load finishes.
  useEffect(() => {
    const avatar = avatarRef.current;
    if (!avatar) return;
    let cancelled = false;
    setLoaded(false);
    setError(null);
    setProgress(0);
    pendingLoad.current = pendingLoad.current.then(async () => {
      if (cancelled) return;
      try {
        await avatar.load(getConfig(), (pct) => {
          if (!cancelled) setProgress(pct);
        });
        if (cancelled) return;
        setLoaded(true);
        notifyReady(avatar);
      } catch (error) {
        if (!cancelled) setError(String(error));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [config.url, config.body]);

  // camera framing can change without reloading the model
  useEffect(() => {
    if (loaded && config.cameraView) avatarRef.current?.setView(config.cameraView);
  }, [loaded, config.cameraView]);

  return (
    <div className={className} style={{ position: 'relative', width: '100%', height: '100%' }}>
      <div ref={ref} style={{ position: 'absolute', inset: 0 }} />
      {!loaded && !error && <div role="status" className="absolute inset-0 grid place-items-center text-sm">Loading patient… {progress}%</div>}
      {error && <div role="alert" className="absolute inset-0 grid place-items-center p-6 text-center text-red-300">Avatar failed to load: {error}</div>}
    </div>
  );
}
