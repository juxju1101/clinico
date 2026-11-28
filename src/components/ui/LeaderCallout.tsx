"use client";

import { cn } from "@/lib/utils";

export type LeaderDirection =
  | "down-right"
  | "down-left"
  | "up-right"
  | "up-left";

export interface LeaderCalloutProps {
  label: string;
  value: string;
  subvalue?: string;
  active?: boolean;
  direction?: LeaderDirection;
  compact?: boolean;
  onClick?: () => void;
  className?: string;
}

interface LeaderVectorSpec {
  positionClass: string;
  points: string;
  dotCx: number;
  dotCy: number;
}

function getLeaderVector(
  direction: LeaderDirection,
  compact: boolean
): LeaderVectorSpec {
  const w = compact ? 14 : 22;
  const h = compact ? 12 : 18;
  const midY = compact ? 6 : 9;

  switch (direction) {
    case "down-right":
      return {
        positionClass: "left-3 top-full",
        points: `0,0 0,${midY} ${w},${h}`,
        dotCx: w,
        dotCy: h,
      };
    case "down-left":
      return {
        positionClass: "right-3 top-full",
        points: `${w},0 ${w},${midY} 0,${h}`,
        dotCx: 0,
        dotCy: h,
      };
    case "up-right":
      return {
        positionClass: "left-3 bottom-full",
        points: `0,${h} 0,${midY} ${w},0`,
        dotCx: w,
        dotCy: 0,
      };
    case "up-left":
      return {
        positionClass: "right-3 bottom-full",
        points: `${w},${h} ${w},${midY} 0,0`,
        dotCx: 0,
        dotCy: 0,
      };
  }
}

/**
 * Technical 0px leader-line HUD callout for live avatar telemetry and findings.
 */
export function LeaderCallout({
  label,
  value,
  subvalue,
  active = false,
  direction = "down-right",
  compact = false,
  onClick,
  className,
}: LeaderCalloutProps) {
  const svgW = compact ? 14 : 22;
  const svgH = compact ? 12 : 18;
  const vector = getLeaderVector(direction, compact);

  const boxClassName = cn(
    "relative inline-flex max-w-full flex-col rounded-none border bg-[var(--bg-canvas)]/90 text-left backdrop-blur-[2px] transition-colors",
    compact ? "px-2 py-1" : "px-2.5 py-1.5",
    active ? "border-[var(--accent-primary)]/50" : "border-[var(--border-input)]",
    onClick
      ? cn(
          "pointer-events-auto cursor-pointer",
          active
            ? "hover:border-[var(--accent-primary)]/80"
            : "hover:border-[var(--border-bracket)]"
        )
      : "pointer-events-none"
  );

  const content = (
    <>
      <div className="flex min-w-0 items-center gap-1.5">
        <span
          className={cn(
            "h-[4px] w-[4px] shrink-0 rounded-full",
            active ? "bg-[var(--accent-primary)]" : "bg-[var(--dot-subtle)]"
          )}
        />
        <span
          className={cn(
            "truncate font-mono uppercase tracking-[0.14em] text-[var(--text-muted)]",
            compact ? "text-[8px]" : "text-[9px]"
          )}
        >
          {label}
        </span>
      </div>
      <div className="mt-0.5 flex min-w-0 items-baseline gap-1.5">
        <span
          className={cn(
            "truncate font-mono font-normal tabular-nums text-[var(--text-primary)]",
            compact ? "text-[10px]" : "text-[11px]"
          )}
        >
          {value}
        </span>
        {subvalue && (
          <span
            className={cn(
              "shrink-0 font-mono tabular-nums text-[var(--text-muted)]",
              compact ? "text-[9px]" : "text-[10px]"
            )}
          >
            {subvalue}
          </span>
        )}
      </div>
    </>
  );

  return (
    <div
      className={cn(
        "pointer-events-none relative inline-block max-w-full",
        className
      )}
    >
      {onClick ? (
        <button type="button" onClick={onClick} className={boxClassName}>
          {content}
        </button>
      ) : (
        <div className={boxClassName}>{content}</div>
      )}

      <svg
        aria-hidden="true"
        width={svgW}
        height={svgH}
        viewBox={`0 0 ${svgW} ${svgH}`}
        overflow="visible"
        className={cn("pointer-events-none absolute", vector.positionClass)}
      >
        <polyline
          fill="none"
          points={vector.points}
          stroke={active ? "var(--accent-primary)" : "var(--border-input)"}
          strokeWidth={1}
        />
        <circle
          cx={vector.dotCx}
          cy={vector.dotCy}
          r={2}
          fill={active ? "var(--accent-primary)" : "var(--dot-subtle)"}
        />
      </svg>
    </div>
  );
}
