"use client";

import { useRef } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/utils";
import { ClinicalAvatarStage } from "@/modules/session";
import { LidarDotMatrix } from "@/components/ui/LidarDotMatrix";
import { ViewfinderFrame } from "@/components/ui/ViewfinderFrame";
import type { VoiceEmotion } from "@/modules/voice";
import type { EmotionState } from "@/types/patient";
import { ZERO_LIP_SYNC_BANDS, type AvatarCameraView, type LipSyncBands } from "./types";
import type { AvatarViewportProps } from "./viewport-types";

const EMOTION_LABELS: Record<EmotionState, string> = {
  neutral: "Calm",
  anxious: "Anxious",
  in_pain: "In Pain",
  defensive: "Guarded",
  cooperative: "Cooperative",
  confused: "Confused",
  relieved: "Relieved",
  distressed: "Distressed",
};

const EMOTION_TO_VOICE: Record<EmotionState, VoiceEmotion> = {
  neutral: "calm",
  cooperative: "calm",
  relieved: "calm",
  anxious: "anxious",
  confused: "anxious",
  distressed: "anxious",
  in_pain: "in_pain",
  defensive: "defensive",
};

const ROOM_SCALE: Record<AvatarCameraView, number> = {
  full: 1,
  mid: 1.12,
  upper: 1.24,
  head: 1.45,
};

export function AvatarViewport({
  emotion,
  isSpeaking = false,
  isListening = false,
  isThinking = false,
  renderer = "3d",
  preset = "default",
  patientName,
  patientMeta,
  audioEnabled,
  onToggleAudio,
  topActions,
  size = "md",
  stageMinHeightClass,
  className,
  discoveredFactsCount,
  totalFactsCount,
  hasNewFinding = false,
  onOpenChart,
  turnCount = 0,
  audioBandsRef,
  latestPatientText,
  difficultyLevel,
  difficultyIntensity,
  personaPresentation,
  avatarUrl,
  avatarMode = "avatar",
  cameraView = "upper",
  onCameraViewChange,
  onControllerReady,
}: AvatarViewportProps) {
  const fallbackBandsRef = useRef<LipSyncBands>({ ...ZERO_LIP_SYNC_BANDS });

  const statusText = isListening
    ? "Listening"
    : isThinking
      ? "Processing"
      : isSpeaking
        ? "Speaking"
        : "Standby";

  const voiceEmotion = EMOTION_TO_VOICE[emotion] ?? "calm";
  const isLg = size === "lg";
  const findingsValue =
    typeof totalFactsCount === "number" && totalFactsCount > 0
      ? `${discoveredFactsCount ?? 0}/${totalFactsCount}`
      : `${turnCount} ${turnCount === 1 ? "turn" : "turns"}`;

  const [baseDemographics, proxySpeaker] = (() => {
    if (!patientMeta) return ["—", null] as const;
    const marker = " · via ";
    const idx = patientMeta.indexOf(marker);
    if (idx === -1) return [patientMeta, null] as const;
    return [
      patientMeta.slice(0, idx).trim() || "—",
      `via ${patientMeta.slice(idx + marker.length).trim()}`,
    ] as const;
  })();

  return (
    <ViewfinderFrame
      className={cn(
        "flex flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]",
        className
      )}
    >
      {/* Crisp Single-Row Top Telemetry Header (Leaves 3D Avatar Unobstructed) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-3.5 py-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs">
          <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
            <span className="text-[var(--text-muted)]">AFFECT</span>
            <span aria-hidden="true" className="text-[var(--text-muted)]">
              ·
            </span>
            <span className="text-[var(--text-primary)]">
              {EMOTION_LABELS[emotion]}
            </span>
          </span>

          <span
            aria-hidden="true"
            className="text-[var(--border-bracket)]"
          >
            |
          </span>

          <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
            <span className="text-[var(--text-muted)]">VOICE</span>
            <span aria-hidden="true" className="text-[var(--text-muted)]">
              ·
            </span>
            <span
              className={
                isSpeaking || isListening
                  ? "text-[var(--accent-secondary)]"
                  : "text-[var(--text-primary)]"
              }
            >
              {audioEnabled === false ? "Muted" : statusText}
            </span>
          </span>

          <span
            aria-hidden="true"
            className="text-[var(--border-bracket)]"
          >
            |
          </span>

          {onOpenChart ? (
            <button
              type="button"
              onClick={onOpenChart}
              className={cn(
                "inline-flex items-center gap-1.5 font-mono text-xs transition-opacity hover:opacity-80",
                "text-[var(--accent-primary)]"
              )}
            >
              {hasNewFinding && (
                <span className="h-[5px] w-[5px] rounded-full bg-[var(--accent-primary)]" />
              )}
              <span>FINDINGS · {findingsValue}</span>
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[var(--accent-primary)]">
              <span>FINDINGS · {findingsValue}</span>
            </span>
          )}
        </div>

        {(topActions || onToggleAudio) && (
          <div className="flex shrink-0 items-center gap-1.5">
            {topActions}
            {onToggleAudio && (
              <button
                type="button"
                onClick={onToggleAudio}
                aria-label={
                  audioEnabled ? "Mute patient voice" : "Unmute patient voice"
                }
                className="inline-flex h-7 items-center gap-1.5 rounded-full border border-[var(--border-input)] bg-[var(--bg-canvas)] px-2.5 font-mono text-xs uppercase tracking-[0.08em] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-bracket)] hover:text-[var(--text-primary)]"
              >
                <span
                  className={cn(
                    "h-[5px] w-[5px] rounded-full",
                    audioEnabled
                      ? "bg-[var(--accent-primary)]"
                      : "bg-[var(--text-muted)]"
                  )}
                />
                <span>Audio</span>
                {audioEnabled ? (
                  <Volume2 className="h-3 w-3 text-[var(--text-primary)]" />
                ) : (
                  <VolumeX className="h-3 w-3 text-[var(--text-muted)]" />
                )}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Unobstructed 3D Avatar Viewport */}
      <section
        aria-label="Patient avatar"
        data-renderer={renderer}
        data-preset={preset}
        className={cn(
          "relative flex flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)]",
          stageMinHeightClass ??
            (isLg ? "min-h-[320px] xl:min-h-[420px]" : "min-h-[240px]")
        )}
      >
        {avatarMode === "avatar" ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 origin-[50%_20%] bg-[url('/assets/consultation-room.jpg')] bg-cover bg-bottom motion-safe:transition-transform motion-safe:duration-300"
            style={{ transform: `scale(${ROOM_SCALE[cameraView]})` }}
          />
        ) : (
          <LidarDotMatrix variant="radial" className="z-0" />
        )}

        <div className="absolute inset-0 z-[1]">
          <ClinicalAvatarStage
            audioBandsRef={audioBandsRef ?? fallbackBandsRef}
            latestPatientText={latestPatientText}
            isSpeaking={isSpeaking}
            emotion={voiceEmotion}
            difficultyLevel={difficultyLevel}
            difficultyIntensity={difficultyIntensity}
            personaPresentation={personaPresentation}
            avatarUrl={avatarUrl}
            avatarMode={avatarMode}
            cameraView={cameraView}
            onCameraViewChange={onCameraViewChange}
            onControllerReady={onControllerReady}
            className="h-full w-full"
          />
        </div>
      </section>

      {/* Clean 4-Column Spec-Bar */}
      <div className="grid grid-cols-2 border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] xl:grid-cols-4 [&>*:nth-child(-n+2)]:border-b xl:[&>*:nth-child(-n+2)]:border-b-0 [&>*:nth-child(odd)]:border-r xl:[&>*:not(:last-child)]:border-r [&>*]:border-[var(--border-hairline)]">
        <div className="min-w-0 px-3.5 py-2.5">
          <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
            Patient
          </div>
          <div
            title={patientName ?? undefined}
            className="mt-0.5 truncate text-[13px] font-normal text-[var(--text-primary)]"
          >
            {patientName ?? "—"}
          </div>
        </div>

        <div className="min-w-0 px-3.5 py-2.5">
          <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
            Age / Sex
          </div>
          <div
            title={patientMeta ?? undefined}
            className="mt-0.5 truncate text-[13px] text-[var(--text-secondary)]"
          >
            {baseDemographics}
          </div>
        </div>

        <div className="min-w-0 px-3.5 py-2.5">
          <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
            Level
          </div>
          <div className="mt-0.5 font-mono text-[13px] tabular-nums text-[var(--text-primary)]">
            Lv.{difficultyLevel ?? 5}
          </div>
        </div>

        <div className="min-w-0 px-3.5 py-2.5">
          <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
            Status
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.06em] text-[var(--text-primary)]">
            <span
              className={cn(
                "h-[5px] w-[5px] shrink-0 rounded-full",
                isSpeaking || isListening
                  ? "bg-[var(--accent-primary)]"
                  : "bg-[var(--dot-subtle)]"
              )}
            />
            <span className="truncate">{statusText}</span>
          </div>
        </div>
      </div>

      {proxySpeaker && (
        <div className="flex items-center justify-between gap-3 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-3.5 py-2">
          <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
            <span className="h-[5px] w-[5px] shrink-0 rounded-full bg-[var(--accent-secondary)]" />
            <span>Proxy Speaker</span>
          </div>
          <span className="text-right text-[13px] font-normal text-[var(--text-primary)]">
            {proxySpeaker}
          </span>
        </div>
      )}
    </ViewfinderFrame>
  );
}
