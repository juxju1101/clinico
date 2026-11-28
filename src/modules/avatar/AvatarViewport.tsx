"use client";

import { useEffect, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/utils";
import type { EmotionState } from "@/types/patient";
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

/**
 * Modular viewport for 2D/3D patient avatar rendering,
 * lip-sync animation, and live emotion/status display.
 */
export function AvatarViewport({
  emotion,
  isSpeaking = false,
  isListening = false,
  isThinking = false,
  lipSync,
  renderer = "2d",
  preset = "default",
  patientName,
  patientMeta,
  audioEnabled,
  onToggleAudio,
  topActions,
  size = "md",
  className,
}: AvatarViewportProps) {
  const [autoAmplitude, setAutoAmplitude] = useState(0.2);

  useEffect(() => {
    if (!isSpeaking || typeof lipSync?.amplitude === "number") return;
    const interval = setInterval(() => {
      setAutoAmplitude(0.25 + Math.random() * 0.75);
    }, 110);
    return () => clearInterval(interval);
  }, [isSpeaking, lipSync?.amplitude]);

  const effectiveAmplitude =
    typeof lipSync?.amplitude === "number" ? lipSync.amplitude : autoAmplitude;

  const statusText = isListening
    ? "Listening to you…"
    : isThinking
      ? "Thinking…"
      : isSpeaking
        ? "Speaking…"
        : "Ready";

  const browOffset =
    emotion === "anxious" || emotion === "in_pain" || emotion === "distressed"
      ? -2
      : emotion === "defensive"
        ? 1.5
        : 0;

  const mouthHeight = isSpeaking ? 3 + effectiveAmplitude * 9 : 2.5;
  const mouthCurve =
    emotion === "relieved" || emotion === "cooperative"
      ? 2.5
      : emotion === "in_pain" || emotion === "anxious" || emotion === "defensive"
        ? -2
        : 0;

  return (
    <section
      aria-label="Patient avatar"
      data-renderer={renderer}
      data-preset={preset}
      className={cn(
        "relative flex flex-col items-center justify-between overflow-hidden rounded-2xl border border-border bg-surface px-4 pb-3.5 pt-4 text-foreground shadow-subtle",
        className
      )}
    >
      {/* Subtle Decorative Aura */}
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 h-44 transition-opacity duration-500",
          isSpeaking || isListening ? "opacity-100" : "opacity-50"
        )}
        style={{
          background: isListening
            ? "radial-gradient(circle at 50% 42%, rgba(77, 169, 255, 0.16), transparent 68%)"
            : "radial-gradient(circle at 50% 42%, rgba(0, 214, 201, 0.15), transparent 68%)",
        }}
      />

      {/* Top Overlay: Emotion Tag & Optional Actions / Audio Toggle */}
      <div className="relative z-10 flex w-full items-center justify-between gap-2">
        <span
          className={cn(
            "rounded-full border border-secondary/40 bg-secondary/10 font-mono font-medium uppercase tracking-wider text-foreground dark:text-secondary",
            size === "lg" ? "px-3.5 py-1 text-xs" : "px-2.5 py-0.5 text-[10px]"
          )}
        >
          {EMOTION_LABELS[emotion]}
        </span>

        <div className="flex items-center gap-1.5">
          {topActions}

          {onToggleAudio && (
            <button
              type="button"
              onClick={onToggleAudio}
              aria-label={
                audioEnabled ? "Mute patient voice" : "Unmute patient voice"
              }
              className={cn(
                "inline-flex items-center justify-center rounded-full border border-border bg-background/80 text-muted transition-colors hover:border-primary hover:text-primary",
                size === "lg" ? "h-9 w-9" : "h-7 w-7"
              )}
            >
              {audioEnabled ? (
                <Volume2
                  className={cn("text-primary", size === "lg" ? "h-4 w-4" : "h-3.5 w-3.5")}
                />
              ) : (
                <VolumeX className={size === "lg" ? "h-4 w-4" : "h-3.5 w-3.5"} />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Hero Avatar Portrait */}
      <div className="relative z-10 my-2 flex items-center justify-center">
        <div
          aria-hidden="true"
          className={cn(
            "absolute rounded-full border transition-all duration-300",
            size === "lg" ? "h-60 w-60 lg:h-72 lg:w-72" : "h-36 w-36",
            isSpeaking
              ? "scale-105 border-primary shadow-[0_0_24px_rgba(0,214,201,0.22)]"
              : isListening
                ? "scale-105 border-secondary shadow-[0_0_24px_rgba(77,169,255,0.22)]"
                : "scale-100 border-border"
          )}
        />

        <div
          className={cn(
            "relative flex items-center justify-center overflow-hidden rounded-full border border-border-strong bg-surface-muted dark:bg-background",
            size === "lg" ? "h-52 w-52 lg:h-64 lg:w-64" : "h-32 w-32"
          )}
        >
          <svg
            viewBox="0 0 120 120"
            className="h-full w-full"
            role="img"
            aria-label={
              patientName ? `${patientName} avatar` : "Patient avatar"
            }
          >
            <rect
              width="120"
              height="120"
              className="fill-[#f4f7fb] dark:fill-[#06152f]"
            />

            <path
              d="M24 120 C24 94, 42 84, 60 84 C78 84, 96 94, 96 120 Z"
              className="fill-[#0b2450] stroke-[#06152f]/20 dark:stroke-[#94a3b8]/30"
              strokeWidth="1.5"
            />
            <path
              d="M48 86 L60 97 L72 86"
              fill="none"
              stroke={isListening ? "#4da9ff" : "#00d6c9"}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            <rect
              x="52"
              y="70"
              width="16"
              height="16"
              rx="6"
              className="fill-[#143773]"
            />

            <rect
              x="37"
              y="26"
              width="46"
              height="52"
              rx="22"
              className="fill-[#0b2450] stroke-[#06152f]/30 dark:fill-[#19418a] dark:stroke-[#f4f7fb]/25"
              strokeWidth="1.5"
            />

            <path
              d="M37 46 C37 29, 48 22, 60 22 C72 22, 83 29, 83 46 C77 36, 68 33, 60 33 C52 33, 43 36, 37 46 Z"
              className="fill-[#06152f] dark:fill-[#081c3f]"
            />

            <path
              d={`M45 ${45 + browOffset} Q50 ${43 + browOffset} 54 ${45 + browOffset}`}
              fill="none"
              stroke="#94a3b8"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <path
              d={`M66 ${45 + browOffset} Q70 ${43 + browOffset} 75 ${45 + browOffset}`}
              fill="none"
              stroke="#94a3b8"
              strokeWidth="1.8"
              strokeLinecap="round"
            />

            <circle cx="50" cy="51" r="2.4" fill="#f4f7fb" />
            <circle cx="70" cy="51" r="2.4" fill="#f4f7fb" />

            {isSpeaking ? (
              <rect
                x="52"
                y={64 - mouthHeight / 2}
                width="16"
                height={mouthHeight}
                rx={mouthHeight / 2}
                fill="#00d6c9"
                className="transition-all duration-75"
              />
            ) : (
              <path
                d={`M52 64 Q60 ${64 + mouthCurve} 68 64`}
                fill="none"
                stroke="#f4f7fb"
                strokeWidth="2"
                strokeLinecap="round"
                opacity="0.9"
              />
            )}
          </svg>
        </div>
      </div>

      {/* Identity & Live Status */}
      <div className="relative z-10 flex w-full flex-col items-center text-center">
        {patientName && (
          <h1
            className={cn(
              "font-semibold tracking-tight text-foreground",
              size === "lg" ? "text-xl lg:text-2xl" : "text-base"
            )}
          >
            {patientName}
          </h1>
        )}
        {patientMeta && (
          <p
            className={cn(
              "text-muted",
              size === "lg" ? "mt-0.5 text-sm" : "text-xs"
            )}
          >
            {patientMeta}
          </p>
        )}

        <div
          className={cn(
            "mt-3 inline-flex items-center gap-2 rounded-full border border-border bg-background/85 text-foreground",
            size === "lg" ? "px-4 py-1.5 text-xs" : "px-3 py-1 text-[11px]"
          )}
        >
          <span
            className={cn(
              "h-1.5 w-1.5 rounded-full",
              isSpeaking
                ? "animate-pulse bg-primary"
                : isListening
                  ? "animate-pulse bg-secondary"
                  : isThinking
                    ? "animate-pulse bg-muted"
                    : "bg-primary"
            )}
          />
          <span>{statusText}</span>
        </div>
      </div>
    </section>
  );
}
