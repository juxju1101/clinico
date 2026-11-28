"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ClinicalBadge, SectionMicroLabel } from "@/components/avelios/AveliosPrimitives";
import { selectRealisticFace, SIMLI_COST_PER_MINUTE, SIMLI_PRESET_FACES } from "@/modules/avatar-v2/faces";
import { useSimliAvatar } from "@/modules/avatar-v2/useSimliAvatar";
import type { SessionCase } from "@/modules/patient-agent/case-library";
import { selectAvatar } from "@/modules/patient-agent/presentation";
import type { Sex } from "@/modules/patient-case/types";
import { ClinicalAvatarStage, resolveSpeakerPresentation, useClinicalSession } from "@/modules/session";
import { PatientEnginePanel } from "../session-harness/PatientEnginePanel";

/**
 * avatar-v2 sandbox. One live voice session drives:
 * - the existing stylized TalkingHead avatar (left),
 * - the realistic photo-based TalkingHead models (right; same lip-sync,
 *   emotions and gestures, free and local),
 * - optionally a cloud photorealistic face (Simli, metered free minutes).
 */
export default function AvatarV2Page() {
  const [engineCase, setEngineCase] = useState<SessionCase | null>(null);
  const [faceOverride, setFaceOverride] = useState("auto");
  const [text, setText] = useState("");
  const session = useClinicalSession({ enableSpacebarPtt: true, initialCameraView: "upper" });

  // The face represents the actual speaker (speakerMeta), e.g. the parent in a caregiver interview.
  const speaker = resolveSpeakerPresentation(session.activePayload ?? engineCase?.payload ?? null);
  const autoFace = selectRealisticFace({ sex: speaker.sex, age: speaker.age });
  const faceId = faceOverride !== "auto" ? faceOverride : autoFace.supported ? autoFace.face.id : null;
  const {
    videoRef: simliVideoRef,
    audioRef: simliAudioRef,
    status: simliStatus,
    error: simliError,
    isTalking: simliTalking,
    metrics,
    connect: simliConnect,
    disconnect: simliDisconnect,
  } = useSimliAvatar({ faceId, localSpeaking: session.isSpeaking });

  // A different speaker must never keep the previous face: stop the stream when the face changes.
  const connectedFaceRef = useRef<string | null>(null);
  useEffect(() => {
    if (simliStatus === "live" && connectedFaceRef.current && connectedFaceRef.current !== faceId) {
      void simliDisconnect();
    }
  }, [faceId, simliStatus, simliDisconnect]);

  const perf = usePagePerformance();

  // Left pane: the stylized asset for the same speaker (null = audio-only), for comparison.
  const speakerMeta = (session.activePayload ?? engineCase?.payload ?? null)?.speakerMeta;
  const stylized =
    speakerMeta && speakerMeta.age !== undefined
      ? selectAvatar({ sex: (speakerMeta.sex ?? "unspecified") as Sex, age: speakerMeta.age }, "stylized")
      : null;

  const handleCase = async (next: SessionCase) => {
    setEngineCase(next);
    await session.swapPatient(next.payload);
  };

  const payload = engineCase?.payload;
  const finalTurns = session.transcript.filter((t) => t.isFinal);
  const minutes = metrics.liveSeconds / 60;

  return (
    <div data-theme="dark" className="avelios-theme min-h-screen w-full p-4" style={{ backgroundColor: "var(--av-bg)", color: "var(--av-text)" }}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">Avatar v2: photorealistic patient (experiment)</h1>
          <p className="text-xs" style={{ color: "var(--av-text-muted)" }}>
            {payload ? `${payload.patientMeta?.name} · speaker: ${payload.speakerMeta.relationship}, ${payload.speakerMeta.age} ${payload.speakerMeta.sex ?? ""}` : "Load a case to begin"} ·{" "}
            phase {session.phase} · emotion {session.emotion}
          </p>
        </div>
        <div className="flex gap-2">
          {!session.isConnected ? (
            <button type="button" disabled={!payload || session.isConnecting} onClick={() => payload && void session.startSession(payload)} className="rounded-md px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50" style={{ backgroundColor: "var(--av-blue)" }}>
              {session.isConnecting ? "Connecting voice..." : "Start voice session"}
            </button>
          ) : (
            <button type="button" onClick={() => void session.endSession()} className="rounded-md px-3 py-1.5 text-xs font-semibold text-white" style={{ backgroundColor: "var(--av-danger)" }}>
              End
            </button>
          )}
          <button type="button" disabled={!session.isConnected} onClick={session.toggleMuted} className="rounded-md border px-3 py-1.5 text-xs disabled:opacity-50" style={{ borderColor: "var(--av-border)" }}>
            {session.isMuted ? "Mic muted (hold Space)" : "Mic live"}
          </button>
          <button type="button" onClick={() => void session.resetSession()} className="rounded-md border px-3 py-1.5 text-xs" style={{ borderColor: "var(--av-border)" }}>
            Reset
          </button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[300px_1fr_1fr]">
        <div className="space-y-3">
          <PatientEnginePanel activeCase={engineCase} disabled={session.isSwapping} onCase={handleCase} avatarStyle="realistic" />
          {session.error && <p className="rounded border px-2 py-1.5 text-xs" style={{ borderColor: "var(--av-danger-border)", color: "var(--av-danger)" }}>{session.error}</p>}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (text.trim()) void session.sendMessage(text);
              setText("");
            }}
          >
            <input value={text} onChange={(e) => setText(e.target.value)} disabled={!session.isConnected} placeholder="Type a question (or speak)" className="h-8 w-full rounded-md border px-2 text-xs disabled:opacity-50" style={{ backgroundColor: "var(--av-bg)", borderColor: "var(--av-border)" }} />
          </form>
          <div className="max-h-64 space-y-1 overflow-y-auto text-xs">
            {finalTurns.map((t) => (
              <p key={t.id}>
                <b>{t.speaker === "student" ? "Clinician" : "Patient"}:</b> {t.text}
              </p>
            ))}
          </div>
        </div>

        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <SectionMicroLabel>Current: stylized (Ready Player Me)</SectionMicroLabel>
            <ClinicalBadge tone={stylized?.supported === false ? "warning" : "mint"}>{stylized?.supported === false ? "audio_only" : "avatar"}</ClinicalBadge>
          </div>
          <div className="relative h-[480px] overflow-hidden rounded-lg border" style={{ borderColor: "var(--av-border)" }}>
            <ClinicalAvatarStage
              {...session.avatarStageProps}
              // Comparison copy: its own asset, and it does not take over the session's avatar controller.
              {...(stylized ? { avatarUrl: stylized.supported ? stylized.avatarUrl : undefined, avatarMode: stylized.supported ? "avatar" : "audio_only" } : {})}
              onControllerReady={undefined}
            />
          </div>
        </section>

        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <SectionMicroLabel>New: realistic 3D (photo-based)</SectionMicroLabel>
            <ClinicalBadge tone={speaker.avatarMode === "avatar" ? "mint" : "warning"}>{speaker.avatarMode}</ClinicalBadge>
          </div>
          <div className="relative h-[480px] overflow-hidden rounded-lg border" style={{ borderColor: "var(--av-border)" }}>
            <ClinicalAvatarStage {...session.avatarStageProps} />
          </div>
          <table className="w-full text-xs">
            <tbody>
              <Row label="Lip-sync / emotions / gestures" value="same TalkingHead engine as today" />
              <Row label="Added latency / cost" value="0 ms (local) / $0" />
              <Row label="Model size" value="female 13.8 MB, male 12.3 MB (stylized 4.7 MB)" />
              <Row label="Page frame rate / JS heap (both avatars)" value={`${perf.fps ?? "-"} fps / ${perf.heapMb ?? "n/a"} MB`} />
            </tbody>
          </table>
        </section>
      </div>

      <details className="mt-6">
        <summary className="cursor-pointer text-xs" style={{ color: "var(--av-text-muted)" }}>
          Optional: cloud photorealistic face (Simli, 50 free min/month, needs SIMLI_API_KEY)
        </summary>
        <section className="mt-3 max-w-xl space-y-2">
          <div className="flex items-center justify-between gap-2">
            <SectionMicroLabel>New: photorealistic (Simli)</SectionMicroLabel>
            <div className="flex items-center gap-1">
              <ClinicalBadge tone={simliStatus === "live" ? "mint" : simliStatus === "error" ? "danger" : "neutral"}>{simliStatus}</ClinicalBadge>
              {simliTalking && <ClinicalBadge tone="blue">talking</ClinicalBadge>}
            </div>
          </div>
          <div className="relative h-[480px] overflow-hidden rounded-lg border bg-black" style={{ borderColor: "var(--av-border)" }}>
            <video ref={simliVideoRef} autoPlay playsInline className="h-full w-full object-cover" />
            <audio ref={simliAudioRef} autoPlay />
            {simliStatus !== "live" && (
              <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-xs" style={{ color: "var(--av-text-muted)" }}>
                {simliStatus === "connecting" ? "Connecting the photorealistic face..." : faceId ? "Connect to stream the face. It uses your Simli free minutes." : autoFace.supported ? "" : `No photorealistic face for this speaker: ${autoFace.reason}. The TalkingHead fallback applies.`}
              </div>
            )}
            {simliStatus === "live" && (
              <div className="pointer-events-none absolute top-2 left-2">
                <ClinicalBadge tone="blue">Emotion: {session.emotion} (voice only)</ClinicalBadge>
              </div>
            )}
          </div>
          <div className="flex gap-1.5">
            <select aria-label="Face" value={faceOverride} onChange={(e) => setFaceOverride(e.target.value)} className="h-8 flex-1 rounded-md border px-2 text-xs" style={{ backgroundColor: "var(--av-bg)", borderColor: "var(--av-border)" }}>
              <option value="auto">Auto from speakerMeta{autoFace.supported ? ` (${autoFace.face.name})` : " (none fits)"}</option>
              {SIMLI_PRESET_FACES.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.sex}{f.source === "name-only" ? ", unverified" : ""}) - comparison only
                </option>
              ))}
            </select>
            {simliStatus === "live" || simliStatus === "connecting" ? (
              <button type="button" onClick={() => void simliDisconnect()} className="rounded-md border px-3 text-xs" style={{ borderColor: "var(--av-border)" }}>
                Disconnect
              </button>
            ) : (
              <button
                type="button"
                disabled={!faceId}
                onClick={() => {
                  connectedFaceRef.current = faceId;
                  void simliConnect();
                }}
                className="rounded-md px-3 text-xs font-semibold text-white disabled:opacity-50"
                style={{ backgroundColor: "var(--av-blue)" }}
              >
                Connect face
              </button>
            )}
          </div>
          {simliError && <p className="text-xs" style={{ color: "var(--av-danger)" }}>{simliError}</p>}

          <table className="w-full text-xs" data-testid="avatar-v2-metrics">
            <tbody>
              <Row label="Connect time (token to first frame)" value={ms(metrics.connectMs)} />
              <Row label="Added speech-to-face lag (last / mean)" value={`${ms(metrics.lastSpeechLagMs)} / ${ms(metrics.meanSpeechLagMs)} (${metrics.lagSamples} turns)`} />
              <Row label="Video" value={`${metrics.resolution ?? "-"} @ ${metrics.fps ?? "-"} fps`} />
              <Row label="Simli minutes (this session)" value={minutes.toFixed(2)} />
              <Row label="Est. cost (free plan / Hobby $0.01 per min)" value={`$0 (50 free min/month) / $${(minutes * SIMLI_COST_PER_MINUTE.hobby).toFixed(3)}`} />
            </tbody>
          </table>
        </section>
      </details>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <tr className="border-b" style={{ borderColor: "var(--av-border)" }}>
      <td className="py-1 pr-2" style={{ color: "var(--av-text-muted)" }}>{label}</td>
      <td className="py-1 font-mono">{value}</td>
    </tr>
  );
}

const ms = (v: number | null) => (v === null ? "-" : `${v} ms`);

/** Page render rate and JS heap (Chrome only), to compare the cost of both avatars. */
function usePagePerformance() {
  const [state, setState] = useState<{ fps: number | null; heapMb: number | null }>({ fps: null, heapMb: null });
  const frames = useRef(0);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      frames.current += 1;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const timer = setInterval(() => {
      const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
      setState({ fps: frames.current, heapMb: memory ? Math.round(memory.usedJSHeapSize / 1048576) : null });
      frames.current = 0;
    }, 1000);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(timer);
    };
  }, []);
  return useMemo(() => state, [state]);
}
