"use client";

import { cn } from "@/lib/utils";
import type { AvatarViewportProps } from "./viewport-types";

const EMOTION_BADGE_STYLES: Record<AvatarViewportProps["emotion"], string> = {
  neutral: "bg-slate-800 text-slate-200 border-slate-700",
  anxious: "bg-amber-950/70 text-amber-200 border-amber-700/60",
  in_pain: "bg-rose-950/70 text-rose-200 border-rose-700/60",
  defensive: "bg-orange-950/70 text-orange-200 border-orange-700/60",
  cooperative: "bg-emerald-950/70 text-emerald-200 border-emerald-700/60",
  confused: "bg-indigo-950/70 text-indigo-200 border-indigo-700/60",
  relieved: "bg-teal-950/70 text-teal-200 border-teal-700/60",
  distressed: "bg-red-950/70 text-red-200 border-red-700/60",
};

/**
 * Modular viewport wrapper for 2D/3D patient avatar rendering,
 * lip-sync animation, and live emotion state display.
 */
export function AvatarViewport({
  emotion,
  isSpeaking = false,
  lipSync,
  renderer = "2d",
  preset = "default",
  className,
}: AvatarViewportProps) {
  const mouthScale = isSpeaking ? Math.max(0.2, lipSync?.amplitude ?? 0.5) : 0.1;

  return (
    <div
      data-renderer={renderer}
      data-preset={preset}
      className={cn(
        "relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-xl border border-slate-800 bg-slate-950 text-slate-200",
        className
      )}
    >
      <div className="flex flex-col items-center gap-3">
        <div
          aria-hidden="true"
          className="flex h-20 w-20 items-center justify-center rounded-full border border-slate-700 bg-slate-900"
        >
          <div
            className="w-8 rounded-full bg-sky-400 transition-all duration-100"
            style={{ height: `${Math.round(mouthScale * 24)}px` }}
          />
        </div>
        <span
          className={cn(
            "rounded-full border px-3 py-1 text-xs font-medium capitalize",
            EMOTION_BADGE_STYLES[emotion]
          )}
        >
          {emotion.replace("_", " ")}
        </span>
      </div>
    </div>
  );
}
