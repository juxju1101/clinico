'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { notFound } from 'next/navigation';
import type {
  AvatarConfig,
  AvatarController,
  AvatarGesture,
  AvatarMood,
  EmotionEvent,
} from '@/modules/avatar/types';

const AvatarView = dynamic(
  () => import('@/modules/avatar/AvatarView').then((module) => module.AvatarView),
  { ssr: false },
);

const MOODS: AvatarMood[] = ['neutral', 'happy', 'sad', 'angry', 'fear', 'disgust', 'pain', 'anxious', 'tired'];
const GESTURES: AvatarGesture[] = ['nod', 'shake_head', 'shrug', 'grimace', 'wince', 'cough', 'sigh', 'look_away', 'wave'];
const BUTTON = 'cursor-pointer rounded-vip border border-vip-border px-2.5 py-1.5 text-sm hover:border-vip-muted aria-pressed:border-vip-accent aria-pressed:text-vip-accent';
const VIEWS = ['full', 'mid', 'upper', 'head'] as const;

const SAMPLE_EVENT: EmotionEvent = { type: 'emotion', mood: 'pain', intensity: 0.75, gesture: 'wince' };

export default function AvatarLab() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <AvatarLabControls />;
}

function AvatarLabControls() {
  const [view, setView] = useState<(typeof VIEWS)[number]>('upper');
  const [mood, setMood] = useState<AvatarMood>('neutral');
  const [intensity, setIntensity] = useState(1);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioRate, setAudioRate] = useState(0.85);
  const [micPending, setMicPending] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [eventJson, setEventJson] = useState(JSON.stringify(SAMPLE_EVENT, null, 2));
  const [log, setLog] = useState<string[]>([]);
  const [level, setLevel] = useState(0);

  const avatar = useRef<AvatarController | null>(null);
  const audioEl = useRef<HTMLAudioElement>(null);
  const mounted = useRef(false);
  const micStream = useRef<MediaStream | null>(null);

  const say = (msg: string) => setLog((l) => [`${new Date().toLocaleTimeString()}  ${msg}`, ...l].slice(0, 30));

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      micStream.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  useEffect(() => {
    if (audioUrl) return () => URL.revokeObjectURL(audioUrl);
  }, [audioUrl]);

  useEffect(() => {
    const audio = audioEl.current;
    if (!audio) return;
    audio.defaultPlaybackRate = audioRate;
    audio.playbackRate = audioRate;
    audio.preservesPitch = true;
  }, [audioRate, audioUrl]);

  // level meter
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      setLevel(avatar.current?.level ?? 0);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const config: AvatarConfig = { url: '/avatars/brunette.glb', body: 'F', cameraView: view, mood };

  function applyMood(m: AvatarMood, i = intensity) {
    setMood(m);
    avatar.current?.setMood(m, i);
    say(`setMood(${m}, ${i})`);
  }

  function gesture(g: AvatarGesture) {
    avatar.current?.playGesture(g);
    say(`playGesture(${g})`);
  }

  function sendEvent() {
    try {
      const e = JSON.parse(eventJson) as EmotionEvent;
      avatar.current?.applyEmotion(e);
      if (e.mood) setMood(e.mood);
      if (e.intensity !== undefined) setIntensity(e.intensity);
      say(`applyEmotion(${JSON.stringify(e)})`);
    } catch (err) {
      say(`Invalid JSON: ${String(err)}`);
    }
  }

  function onFile(f: File | undefined) {
    if (!f) return;
    stopMic();
    setAudioUrl(URL.createObjectURL(f));
    say(`Loaded ${f.name} – press play`);
  }

  async function startMic() {
    setMicPending(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      if (!mounted.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      audioEl.current?.pause();
      micStream.current = stream;
      avatar.current?.attachAudioStream(stream);
      setMicOn(true);
      say('Mic attached – talk and watch the mouth (no playback)');
    } catch (err) {
      stopMic();
      say(`Mic error: ${String(err)}`);
    } finally {
      if (mounted.current) setMicPending(false);
    }
  }

  function stopMic() {
    micStream.current?.getTracks().forEach((t) => t.stop());
    micStream.current = null;
    if (micOn) avatar.current?.detachAudio();
    setMicOn(false);
  }

  return (
    <div className="min-h-screen bg-vip-navy bg-[radial-gradient(ellipse_at_bottom_left,var(--color-vip-glow),transparent_55%)] text-white">
      <div className="mx-auto max-w-[1500px] px-4 py-7 sm:px-10">
        <header className="mb-5">
          <div className="text-xs tracking-wide text-vip-muted">VIP · Virtual Interview Patient</div>
          <h1 className="mt-1 text-4xl font-extrabold tracking-tight">
            Avatar <span className="text-vip-accent">lab</span>
          </h1>
          <p className="mt-2 text-sm text-vip-muted">
            Developer test controls for camera framing, patient expressions, and lip-sync.
          </p>
        </header>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(360px,1fr)]">
          <section className="relative h-[70vh] min-h-96 overflow-hidden rounded-vip border border-vip-border bg-linear-to-b from-vip-surface to-vip-surface-dark lg:h-[calc(100dvh-140px)]">
            <AvatarView
              config={config}
              onReady={(a) => {
                avatar.current = a;
                if (micStream.current) a.attachAudioStream(micStream.current);
                else if (audioEl.current && !audioEl.current.paused) a.attachAudioElement(audioEl.current);
                a.setMood(mood, intensity);
                say('Loaded Brunette');
              }}
            />
            <div className="pointer-events-none absolute inset-x-5 bottom-4 flex items-center gap-3">
              <span className="text-xl">🎙</span>
              <div className="flex h-9 flex-1 items-center gap-1.5">
                {Array.from({ length: 18 }).map((_, i) => {
                  const h = Math.max(0.12, Math.min(1, level * 1.4 * (0.55 + 0.45 * Math.abs(Math.sin(i * 1.7)))));
                  return <span key={i} className="flex-1 rounded-xs bg-vip-primary" style={{ height: `${h * 100}%` }} />;
                })}
              </div>
              <span className="text-sm text-vip-muted">Live voice</span>
            </div>
          </section>

          <aside className="flex flex-col gap-3 lg:max-h-[calc(100dvh-140px)] lg:overflow-y-auto lg:pr-1">
            <div className="flex flex-col gap-2.5 rounded-vip bg-linear-to-b from-vip-surface to-vip-surface-dark p-4">
              <div className="text-xs tracking-wide text-vip-muted">Camera view</div>
              <div className="flex flex-wrap gap-1.5">
                {VIEWS.map((v) => (
                  <button key={v} className={BUTTON} aria-pressed={v === view} onClick={() => setView(v)}>
                    {v}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2.5 rounded-vip bg-linear-to-b from-vip-surface to-vip-surface-dark p-4">
              <div className="text-xs tracking-wide text-vip-muted">Mood</div>
              <div className="flex flex-wrap gap-1.5">
                {MOODS.map((m) => (
                  <button key={m} className={BUTTON} aria-pressed={m === mood} onClick={() => applyMood(m)}>
                    {m}
                  </button>
                ))}
              </div>
              <label className="flex flex-col gap-1.5 text-sm text-vip-muted">
                Intensity {intensity.toFixed(2)}
                <input
                  type="range"
                  className="accent-vip-accent"
                  min={0.25}
                  max={1}
                  step={0.25}
                  value={intensity}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setIntensity(v);
                    applyMood(mood, v);
                  }}
                />
              </label>
            </div>

            <div className="flex flex-col gap-2.5 rounded-vip bg-linear-to-b from-vip-surface to-vip-surface-dark p-4">
              <div className="text-xs tracking-wide text-vip-muted">Gestures</div>
              <div className="flex flex-wrap gap-1.5">
                {GESTURES.map((g) => (
                  <button className={BUTTON} key={g} onClick={() => gesture(g)}>
                    {g}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2.5 rounded-vip bg-linear-to-b from-vip-surface to-vip-surface-dark p-4">
              <div className="text-xs tracking-wide text-vip-muted">Lip-sync test</div>
              <div className="flex flex-wrap gap-1.5">
                <label className={BUTTON}>
                  Audio file…
                  <input className="sr-only" type="file" accept="audio/*" onChange={(e) => onFile(e.target.files?.[0])} />
                </label>
                {!micOn ? (
                  <button className={BUTTON} disabled={micPending} onClick={startMic}>Use my microphone</button>
                ) : (
                  <button className={BUTTON} onClick={stopMic}>
                    Stop microphone
                  </button>
                )}
              </div>
              {audioUrl && (
                <>
                  <label className="flex items-center gap-2 text-sm text-vip-muted">
                    Playback speed
                    <select
                      className="rounded-vip border border-vip-border bg-vip-surface-dark px-2 py-1 text-white"
                      value={audioRate}
                      onChange={(event) => setAudioRate(Number(event.target.value))}
                    >
                      <option value={0.7}>0.7×</option>
                      <option value={0.85}>0.85×</option>
                      <option value={1}>1×</option>
                    </select>
                  </label>
                  <audio
                    className="w-full"
                    ref={audioEl}
                    src={audioUrl}
                    controls
                    onPlay={(event) => {
                      stopMic();
                      avatar.current?.attachAudioElement(event.currentTarget);
                    }}
                  />
                </>
              )}
              <p className="text-xs text-vip-muted [&_code]:text-vip-accent">
                Real app: pass the Realtime API&apos;s remote <code>MediaStream</code> to <code>attachAudioStream()</code>.
              </p>
            </div>

            <div className="flex flex-col gap-2.5 rounded-vip bg-linear-to-b from-vip-surface to-vip-surface-dark p-4">
              <div className="text-xs tracking-wide text-vip-muted">Event bus simulator</div>
              <textarea aria-label="Emotion event JSON" className="resize-y rounded-vip border border-vip-border bg-black/25 p-2.5 font-mono text-xs" value={eventJson} onChange={(e) => setEventJson(e.target.value)} rows={6} />
              <button className="self-start rounded-vip bg-vip-primary px-3 py-2 text-sm font-semibold" onClick={sendEvent}>
                Send emotion event
              </button>
            </div>

            <div className="max-h-40 shrink-0 overflow-y-auto rounded-vip bg-vip-surface p-4 font-mono text-xs text-vip-muted">
              <div className="text-xs tracking-wide text-vip-muted">Log</div>
              {log.map((l, i) => (
                <div key={i}>{l}</div>
              ))}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
