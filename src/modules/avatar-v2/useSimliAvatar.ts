"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LogLevel, SimliClient } from "simli-client";
import { voiceOutputTap } from "@/modules/voice/outputTap";

/**
 * avatar-v2 experiment: a photorealistic streaming face (Simli) driven by the
 * patient's existing voice output. No second speech generation and no LLM:
 * the Gemini Live / OpenAI Realtime audio is tapped (voiceOutputTap) and
 * streamed to Simli, which returns lip-synced video plus the same audio in
 * sync. While Simli is live, local playback is muted so the voice is heard once.
 * Interruptions need no extra call: when the voice pipeline stops playback
 * (barge-in), the tapped stream goes silent and the face stops talking.
 */

export type SimliStatus = "idle" | "connecting" | "live" | "error";

export interface SimliMetrics {
  /** Token request until the first video frame. */
  connectMs: number | null;
  /** Local speech onset -> Simli "speaking" event, last and mean (ms). */
  lastSpeechLagMs: number | null;
  meanSpeechLagMs: number | null;
  lagSamples: number;
  /** Measured video frames per second and the stream's resolution. */
  fps: number | null;
  resolution: string | null;
  /** Seconds the Simli session has been live (billed minutes). */
  liveSeconds: number;
}

const EMPTY_METRICS: SimliMetrics = {
  connectMs: null,
  lastSpeechLagMs: null,
  meanSpeechLagMs: null,
  lagSamples: 0,
  fps: null,
  resolution: null,
  liveSeconds: 0,
};

export function useSimliAvatar({ faceId, localSpeaking }: { faceId: string | null; localSpeaking: boolean }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const clientRef = useRef<SimliClient | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);
  const listenedTrackRef = useRef<string | null>(null);
  const attemptRef = useRef(0);
  const speechStartRef = useRef<number | null>(null);
  const lagsRef = useRef<number[]>([]);

  const [status, setStatus] = useState<SimliStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [isTalking, setIsTalking] = useState(false);
  const [metrics, setMetrics] = useState<SimliMetrics>(EMPTY_METRICS);

  const teardown = useCallback(async () => {
    unsubscribeRef.current?.();
    unsubscribeRef.current = null;
    listenedTrackRef.current = null;
    voiceOutputTap.setLocalMuted(false);
    const client = clientRef.current;
    clientRef.current = null;
    setIsTalking(false);
    if (client) await client.stop().catch(() => {});
  }, []);

  const disconnect = useCallback(async () => {
    attemptRef.current += 1;
    await teardown();
    setStatus("idle");
  }, [teardown]);

  const connect = useCallback(async () => {
    if (!faceId || !videoRef.current || !audioRef.current) return;
    const attempt = ++attemptRef.current;
    await teardown();
    setStatus("connecting");
    setError(null);
    lagsRef.current = [];
    setMetrics(EMPTY_METRICS);
    const t0 = performance.now();
    try {
      const res = await fetch("/api/avatar/simli-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ faceId }),
      });
      const data = (await res.json()) as { session_token?: string; error?: string };
      if (!res.ok || !data.session_token) throw new Error(data.error ?? `token request failed (${res.status})`);
      if (attempt !== attemptRef.current) return;

      const client = new SimliClient(data.session_token, videoRef.current, audioRef.current, null, LogLevel.ERROR);
      clientRef.current = client;
      client.on("speaking", () => {
        setIsTalking(true);
        const start = speechStartRef.current;
        if (start !== null) {
          speechStartRef.current = null;
          const lag = Math.round(performance.now() - start);
          if (lag >= 0 && lag < 5000) {
            lagsRef.current.push(lag);
            const mean = Math.round(lagsRef.current.reduce((a, b) => a + b, 0) / lagsRef.current.length);
            setMetrics((m) => ({ ...m, lastSpeechLagMs: lag, meanSpeechLagMs: mean, lagSamples: lagsRef.current.length }));
          }
        }
      });
      client.on("silent", () => setIsTalking(false));
      client.on("video_info", (info) => {
        try {
          const meta = JSON.parse(info).video_metadata as { width: number; height: number };
          setMetrics((m) => ({ ...m, resolution: `${meta.width}x${meta.height}` }));
        } catch {
          // informational only
        }
      });
      const fail = (message: string) => {
        if (attempt !== attemptRef.current) return;
        void teardown();
        setStatus("error");
        setError(message);
      };
      client.on("error", (detail) => fail(`Simli: ${detail}`));
      client.on("stop", () => fail("Simli ended the session (time or idle limit)"));

      await client.start();
      if (attempt !== attemptRef.current) {
        await client.stop().catch(() => {});
        return;
      }
      setMetrics((m) => ({ ...m, connectMs: Math.round(performance.now() - t0) }));
      setStatus("live");

      // Feed the patient's voice (current and future sessions, failover included).
      unsubscribeRef.current = voiceOutputTap.subscribe((stream) => {
        const track = stream?.getAudioTracks()[0];
        if (!track || listenedTrackRef.current === track.id || clientRef.current !== client) return;
        listenedTrackRef.current = track.id;
        client.listenToMediastreamTrack(track);
      });
      // Heard once, in sync with the face.
      voiceOutputTap.setLocalMuted(true);
    } catch (err) {
      if (attempt !== attemptRef.current) return;
      await teardown();
      setStatus("error");
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [faceId, teardown]);

  // Speech onset in the voice pipeline (analyser before the mute), for the lag metric.
  useEffect(() => {
    if (localSpeaking && status === "live") speechStartRef.current = performance.now();
  }, [localSpeaking, status]);

  // Billed time and measured frame rate while live.
  useEffect(() => {
    if (status !== "live") return;
    const video = videoRef.current;
    let frames = 0;
    let handle = 0;
    const onFrame = () => {
      frames += 1;
      if (video && "requestVideoFrameCallback" in video) handle = video.requestVideoFrameCallback(onFrame);
    };
    if (video && "requestVideoFrameCallback" in video) handle = video.requestVideoFrameCallback(onFrame);
    const timer = setInterval(() => {
      setMetrics((m) => ({ ...m, liveSeconds: m.liveSeconds + 1, fps: frames }));
      frames = 0;
    }, 1000);
    return () => {
      clearInterval(timer);
      if (video && "cancelVideoFrameCallback" in video) video.cancelVideoFrameCallback(handle);
    };
  }, [status]);

  // Never leave the speakers muted or a session running after unmount.
  useEffect(() => () => void teardown(), [teardown]);

  return { videoRef, audioRef, status, error, isTalking, metrics, connect, disconnect };
}
