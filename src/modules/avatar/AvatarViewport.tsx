"use client";

import { useRef } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/utils";
import { ClinicalAvatarStage } from "@/modules/session";
import { LeaderCallout } from "@/components/ui/LeaderCallout";
import { LidarDotMatrix } from "@/components/ui/LidarDotMatrix";
import { ViewfinderFrame } from "@/components/ui/ViewfinderFrame";
import type { VoiceEmotion } from "@/modules/voice";
import type { EmotionState } from "@/types/patient";
import { ZERO_LIP_SYNC_BANDS, type LipSyncBands } from "./types";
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
  onControllerReady,
}: AvatarViewportProps) {
  const fallbackBandsRef = useRef<LipSyncBands>({ ...ZERO_LIP_SYNC_BANDS });

  const statusText = isListening
    ? "LISTENING"
    : isThinking
      ? "PROCESSING"
      : isSpeaking
        ? "SPEAKING"
        : "STANDBY";

  const voiceEmotion = EMOTION_TO_VOICE[emotion] ?? "calm";
  const isLg = size === "lg";
  const findingsValue =
    typeof totalFactsCount === "number" && totalFactsCount > 0
      ? `${discoveredFactsCount ?? 0}/${totalFactsCount} ${totalFactsCount === 1 ? "fact" : "facts"}`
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
        "flex flex-col overflow-hidden bg-[#0B0E11] text-[#F3F5F7]",
        className
      )}
    >
      <section
        aria-label="Patient avatar"
        data-renderer={renderer}
        data-preset={preset}
        className={cn(
          "relative flex flex-1 flex-col overflow-hidden bg-[#0B0E11]",
          stageMinHeightClass ??
            (isLg ? "min-h-[320px] xl:min-h-[420px]" : "min-h-[240px]")
        )}
      >
        {/* Subtle LiDAR Spatial Dot-Matrix Backdrop */}
        <LidarDotMatrix variant="radial" className="z-0" />

        {/* 3D TalkingHead Clinical Avatar Stage */}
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
            onControllerReady={onControllerReady}
            className="h-full w-full"
          />
        </div>

        {/* Technical Leader-Line Telemetry Callouts */}
        <div className="pointer-events-none absolute left-3 top-3 z-10 max-w-[46%] xl:left-5 xl:top-5">
          <LeaderCallout
            label="Affect"
            value={EMOTION_LABELS[emotion]}
            direction="down-right"
            active={emotion !== "neutral"}
            compact={!isLg}
          />
        </div>

        <div className="pointer-events-none absolute right-3 top-3 z-10 flex max-w-[46%] justify-end xl:right-5 xl:top-5">
          <LeaderCallout
            label="Voice Stream"
            value={statusText}
            subvalue={audioEnabled === false ? "Muted" : undefined}
            direction="down-left"
            active={isSpeaking || isListening}
            compact={!isLg}
          />
        </div>

        <div className="pointer-events-none absolute bottom-3 left-3 z-10 max-w-[54%] xl:bottom-5 xl:left-5">
          <LeaderCallout
            label="Findings"
            value={findingsValue}
            direction="up-right"
            active={Boolean(hasNewFinding)}
            onClick={onOpenChart}
            compact={!isLg}
          />
        </div>

        {/* Bottom-Right Viewport Controls */}
        {(topActions || onToggleAudio) && (
          <div className="absolute bottom-3 right-3 z-10 flex items-center gap-1.5 xl:bottom-5 xl:right-5">
            {topActions}
            {onToggleAudio && (
              <button
                type="button"
                onClick={onToggleAudio}
                aria-label={
                  audioEnabled ? "Mute patient voice" : "Unmute patient voice"
                }
                className="inline-flex h-7 items-center gap-1.5 rounded-full border border-white/[0.14] bg-[#0B0E11]/88 px-2.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[#9BA3AE] transition-colors hover:border-white/[0.3] hover:text-[#F3F5F7]"
              >
                <span
                  className={cn(
                    "h-[5px] w-[5px] rounded-full",
                    audioEnabled ? "bg-[#C2F038]" : "bg-[#646D78]"
                  )}
                />
                <span>Audio</span>
                {audioEnabled ? (
                  <Volume2 className="h-3 w-3 text-[#F3F5F7]" />
                ) : (
                  <VolumeX className="h-3 w-3 text-[#646D78]" />
                )}
              </button>
            )}
          </div>
        )}
      </section>

      {/* Flat Bottom Spec-Bar */}
      <div className="grid grid-cols-2 border-t border-white/[0.08] bg-[#0B0E11] xl:grid-cols-4 [&>*:nth-child(-n+2)]:border-b xl:[&>*:nth-child(-n+2)]:border-b-0 [&>*:nth-child(odd)]:border-r xl:[&>*:not(:last-child)]:border-r [&>*]:border-white/[0.08]">
        <div className="min-w-0 px-3.5 py-2.5">
          <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-[#646D78]">
            Patient
          </div>
          <div
            title={patientName ?? undefined}
            className="mt-0.5 truncate text-xs font-normal text-[#F3F5F7]"
          >
            {patientName ?? "—"}
          </div>
        </div>

        <div className="min-w-0 px-3.5 py-2.5">
          <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-[#646D78]">
            Age / Sex
          </div>
          <div
            title={patientMeta ?? undefined}
            className="mt-0.5 truncate text-xs text-[#9BA3AE]"
          >
            {baseDemographics}
          </div>
        </div>

        <div className="min-w-0 px-3.5 py-2.5">
          <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-[#646D78]">
            Level
          </div>
          <div className="mt-0.5 font-mono text-xs tabular-nums text-[#F3F5F7]">
            Lv.{difficultyLevel ?? 5}
          </div>
        </div>

        <div className="min-w-0 px-3.5 py-2.5">
          <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-[#646D78]">
            Status
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.06em] text-[#F3F5F7]">
            <span
              className={cn(
                "h-[5px] w-[5px] shrink-0 rounded-full",
                isSpeaking || isListening ? "bg-[#C2F038]" : "bg-white/20"
              )}
            />
            <span className="truncate">{statusText}</span>
          </div>
        </div>
      </div>

      {proxySpeaker && (
        <div className="flex items-center justify-between gap-3 border-t border-white/[0.08] bg-[#11151A] px-3.5 py-2">
          <div className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.14em] text-[#646D78]">
            <span className="h-[5px] w-[5px] shrink-0 rounded-full bg-[#C2F038]" />
            <span>Proxy Speaker</span>
          </div>
          <span className="text-right text-xs font-normal text-[#F3F5F7]">
            {proxySpeaker}
          </span>
        </div>
      )}
    </ViewfinderFrame>
  );
}
