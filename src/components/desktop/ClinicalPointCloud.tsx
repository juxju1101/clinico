"use client";

import { useEffect, useRef } from "react";

export interface ClinicalPointCloudProps {
  topLabel: string;
  topValue: string;
  topDetail?: string;
  midLabel?: string;
  midValue?: string;
  midDetail?: string;
  bottomLabel: string;
  bottomValue: string;
  bottomUnit?: string;
  bottomDetail?: string;
}

interface GridPoint {
  wx: number;
  wz: number;
  row: number;
  col: number;
  edgeFade: number;
  highlighted: boolean;
  telemetryAccent: boolean;
}

interface ProjectedPoint {
  sx: number;
  sy: number;
  depth: number;
  edgeFade: number;
  highlighted: boolean;
  telemetryAccent: boolean;
}

const DARK_PALETTE = {
  fg: "243, 245, 247",
  primary: "105, 209, 250", // #69D1FA Signal Sky-Blue
  secondary: "123, 196, 127", // #7BC47F Botanical Sage Green
  hairline: "147, 156, 168", // #939CA8
} as const;

const LIGHT_PALETTE = {
  fg: "17, 21, 26", // #11151A
  primary: "12, 133, 110", // #0C856E
  secondary: "14, 107, 168", // #0E6BA8
  hairline: "95, 104, 117", // #5F6875
} as const;

const COLS = 54;
const ROWS = 30;

const GRID_POINTS: GridPoint[] = (() => {
  const points: GridPoint[] = [];

  for (let row = 0; row < ROWS; row++) {
    const v = row / (ROWS - 1);
    const wz = (v - 0.5) * 1.9;

    for (let col = 0; col < COLS; col++) {
      const u = col / (COLS - 1);
      const wx = (u - 0.5) * 2.5;

      const dx = (wx - 0.04) / 1.22;
      const dz = (wz - 0.04) / 0.96;
      const edgeFade = Math.max(0, 1 - (dx * dx + dz * dz) * 0.85);
      if (edgeFade <= 0.04) continue;

      const clusterDist =
        ((wx - 0.56) / 0.36) ** 2 + ((wz - 0.36) / 0.28) ** 2;
      const telemetryDist =
        ((wx + 0.6) / 0.34) ** 2 + ((wz - 0.22) / 0.28) ** 2;

      points.push({
        wx,
        wz,
        row,
        col,
        edgeFade,
        highlighted: clusterDist <= 1,
        telemetryAccent: telemetryDist <= 1,
      });
    }
  }

  return points;
})();

function sampleHeight(wx: number, wz: number, t: number): number {
  const ridge =
    Math.exp(-(((wx - 0.08) ** 2) / 0.16 + ((wz + 0.14) ** 2) / 0.14)) * 0.3;
  const leftMound =
    Math.exp(-(((wx + 0.6) ** 2) / 0.11 + ((wz - 0.22) ** 2) / 0.1)) * 0.17;
  const clusterBump =
    Math.exp(-(((wx - 0.56) ** 2) / 0.06 + ((wz - 0.36) ** 2) / 0.05)) * 0.19;
  const wave1 =
    Math.sin(wx * 4.0 + t * 1.15) * Math.cos(wz * 3.6 - t * 0.85) * 0.046;
  const wave2 = Math.sin((wx + wz) * 4.9 - t * 1.45) * 0.022;
  return ridge + leftMound + clusterBump + wave1 + wave2;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function ClinicalPointCloud({
  topLabel,
  topValue,
  topDetail,
  midLabel,
  midValue,
  midDetail,
  bottomLabel,
  bottomValue,
  bottomUnit,
  bottomDetail,
}: ClinicalPointCloudProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const topCalloutRef = useRef<HTMLDivElement>(null);
  const midCalloutRef = useRef<HTMLDivElement>(null);
  const bottomCalloutRef = useRef<HTMLDivElement>(null);

  const pointerTargetRef = useRef({ x: 0, y: 0 });
  const pointerCurrentRef = useRef({ x: 0, y: 0 });
  const isDarkRef = useRef(true);

  useEffect(() => {
    const syncTheme = () => {
      isDarkRef.current = document.documentElement.classList.contains("dark");
    };
    syncTheme();

    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = container.clientWidth || 720;
    let height = container.clientHeight || 460;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = container.clientWidth || 720;
      height = container.clientHeight || 460;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.ceil(width * dpr);
      canvas.height = Math.ceil(height * dpr);
    };

    resize();

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    const projectedPool: ProjectedPoint[] = GRID_POINTS.map(() => ({
      sx: 0,
      sy: 0,
      depth: 0,
      edgeFade: 1,
      highlighted: false,
      telemetryAccent: false,
    }));

    const project3D = (
      wx: number,
      wy: number,
      wz: number,
      cosYaw: number,
      sinYaw: number,
      cosPitch: number,
      sinPitch: number,
      fov: number
    ) => {
      const rx = wx * cosYaw - wz * sinYaw;
      const rz = wx * sinYaw + wz * cosYaw;
      const ry = wy * cosPitch - rz * sinPitch;
      const depth = wy * sinPitch + rz * cosPitch + 2.55;
      const safeDepth = Math.max(0.6, depth);
      const scale = fov / safeDepth;
      return {
        sx: width * 0.48 + rx * scale,
        sy: height * 0.58 - ry * scale,
        depth: safeDepth,
      };
    };

    let rafId = 0;
    const startTime = performance.now();

    const renderFrame = (now: number) => {
      const palette = isDarkRef.current ? DARK_PALETTE : LIGHT_PALETTE;
      const t = reducedMotion ? 0 : (now - startTime) * 0.001;

      pointerCurrentRef.current.x +=
        (pointerTargetRef.current.x - pointerCurrentRef.current.x) * 0.06;
      pointerCurrentRef.current.y +=
        (pointerTargetRef.current.y - pointerCurrentRef.current.y) * 0.06;

      const yaw =
        -0.2 +
        Math.sin(t * 0.4) * 0.16 +
        pointerCurrentRef.current.x * 0.28;
      const pitch =
        0.52 +
        Math.cos(t * 0.32) * 0.045 -
        pointerCurrentRef.current.y * 0.14;

      const cosYaw = Math.cos(yaw);
      const sinYaw = Math.sin(yaw);
      const cosPitch = Math.cos(pitch);
      const sinPitch = Math.sin(pitch);
      const fov = Math.min(width * 1.05, height * 1.52) * 1.24;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Subtle 3D cross-section contour hairlines across the surface
      const sliceZs = [-0.14, 0.22];
      for (const sliceZ of sliceZs) {
        ctx.beginPath();
        let started = false;
        for (let step = 0; step <= 44; step++) {
          const wx = -1.1 + (step / 44) * 2.2;
          const fade = Math.max(0, 1 - (wx / 1.15) ** 2);
          if (fade <= 0.12) continue;
          const wy = sampleHeight(wx, sliceZ, t);
          const pt = project3D(
            wx,
            wy,
            sliceZ,
            cosYaw,
            sinYaw,
            cosPitch,
            sinPitch,
            fov
          );
          if (!started) {
            ctx.moveTo(pt.sx, pt.sy);
            started = true;
          } else {
            ctx.lineTo(pt.sx, pt.sy);
          }
        }
        ctx.strokeStyle = `rgba(${palette.hairline}, 0.35)`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Project all surface points
      for (let i = 0; i < GRID_POINTS.length; i++) {
        const gp = GRID_POINTS[i];
        const wy = sampleHeight(gp.wx, gp.wz, t);
        const p = project3D(
          gp.wx,
          wy,
          gp.wz,
          cosYaw,
          sinYaw,
          cosPitch,
          sinPitch,
          fov
        );
        const target = projectedPool[i];
        target.sx = p.sx;
        target.sy = p.sy;
        target.depth = p.depth;
        target.edgeFade = gp.edgeFade;
        target.highlighted = gp.highlighted;
        target.telemetryAccent = gp.telemetryAccent;
      }

      // Depth-sort back to front
      projectedPool.sort((a, b) => b.depth - a.depth);

      // Draw crisp point cloud (zero glow/blur)
      for (let i = 0; i < projectedPool.length; i++) {
        const p = projectedPool[i];
        const depthFactor = clamp((3.6 - p.depth) / 1.85, 0.28, 1.22);
        const radius =
          (p.highlighted ? 1.95 : p.telemetryAccent ? 1.65 : 1.3) * depthFactor;
        const alpha = p.highlighted
          ? clamp(0.55 + p.edgeFade * 0.45, 0.28, 1)
          : p.telemetryAccent
            ? clamp(0.42 + p.edgeFade * 0.42, 0.2, 0.85)
            : clamp(p.edgeFade * (0.18 + depthFactor * 0.34), 0.05, 0.58);

        ctx.beginPath();
        ctx.arc(p.sx, p.sy, radius, 0, Math.PI * 2);
        ctx.fillStyle = p.highlighted
          ? `rgba(${palette.primary}, ${alpha.toFixed(3)})`
          : p.telemetryAccent
            ? `rgba(${palette.secondary}, ${alpha.toFixed(3)})`
            : `rgba(${palette.fg}, ${alpha.toFixed(3)})`;
        ctx.fill();
      }

      // Project 3D structural wireframe prism on the central ridge
      const baseH = sampleHeight(0.08, -0.14, t);
      const slabCorners = [
        project3D(-0.1, baseH * 0.72, -0.28, cosYaw, sinYaw, cosPitch, sinPitch, fov),
        project3D(0.28, baseH * 0.72, -0.28, cosYaw, sinYaw, cosPitch, sinPitch, fov),
        project3D(0.28, baseH * 0.72, 0.02, cosYaw, sinYaw, cosPitch, sinPitch, fov),
        project3D(-0.1, baseH * 0.72, 0.02, cosYaw, sinYaw, cosPitch, sinPitch, fov),
      ];
      const topCorners = [
        project3D(0.28, baseH * 0.72 + 0.26, -0.28, cosYaw, sinYaw, cosPitch, sinPitch, fov),
        project3D(0.28, baseH * 0.72 + 0.21, 0.02, cosYaw, sinYaw, cosPitch, sinPitch, fov),
      ];

      ctx.strokeStyle = `rgba(${palette.secondary}, 0.5)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(slabCorners[0].sx, slabCorners[0].sy);
      ctx.lineTo(slabCorners[1].sx, slabCorners[1].sy);
      ctx.lineTo(slabCorners[2].sx, slabCorners[2].sy);
      ctx.lineTo(slabCorners[3].sx, slabCorners[3].sy);
      ctx.closePath();
      ctx.stroke();

      ctx.strokeStyle = `rgba(${palette.fg}, 0.38)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(slabCorners[1].sx, slabCorners[1].sy);
      ctx.lineTo(topCorners[0].sx, topCorners[0].sy);
      ctx.moveTo(slabCorners[2].sx, slabCorners[2].sy);
      ctx.lineTo(topCorners[1].sx, topCorners[1].sy);
      ctx.lineTo(topCorners[0].sx, topCorners[0].sy);
      ctx.stroke();

      // Project 3 live 3D anchors for the floating HUD callouts
      const upperAnchor = project3D(
        0.08,
        baseH * 0.85 + 0.05,
        -0.12,
        cosYaw,
        sinYaw,
        cosPitch,
        sinPitch,
        fov
      );

      const leftMoundH = sampleHeight(-0.6, 0.22, t);
      const midAnchor = project3D(
        -0.6,
        leftMoundH + 0.02,
        0.22,
        cosYaw,
        sinYaw,
        cosPitch,
        sinPitch,
        fov
      );

      const lowerAnchor = project3D(
        0.56,
        sampleHeight(0.56, 0.36, t),
        0.36,
        cosYaw,
        sinYaw,
        cosPitch,
        sinPitch,
        fov
      );

      // Upper anchor stem + dot
      const upperStemTopY = Math.max(22, upperAnchor.sy - 32);
      ctx.strokeStyle = `rgba(${palette.hairline}, 0.75)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(upperAnchor.sx, upperAnchor.sy);
      ctx.lineTo(upperAnchor.sx, upperStemTopY);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(upperAnchor.sx, upperAnchor.sy, 2.8, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${palette.fg}, 0.9)`;
      ctx.fill();

      // Mid-left anchor stem + dot (Secondary Sky Telemetry Accent)
      if (midLabel && midValue && midCalloutRef.current) {
        const midStemTopY = Math.max(24, midAnchor.sy - 34);
        ctx.strokeStyle = `rgba(${palette.secondary}, 0.78)`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(midAnchor.sx, midAnchor.sy);
        ctx.lineTo(midAnchor.sx, midStemTopY);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(midAnchor.sx, midAnchor.sy, 2.8, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${palette.secondary}, 0.95)`;
        ctx.fill();

        const cardW = midCalloutRef.current.offsetWidth || 165;
        const cardH = midCalloutRef.current.offsetHeight || 68;
        const x = clamp(midAnchor.sx - 20, 8, Math.max(8, width - cardW - 8));
        const y = clamp(midStemTopY - cardH, 8, Math.max(8, height - cardH - 8));
        midCalloutRef.current.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      }

      // Lower-right Primary Mint cluster stem + crisp target ring
      const lowerStemTopY = Math.max(36, lowerAnchor.sy - 36);
      ctx.strokeStyle = `rgba(${palette.primary}, 0.85)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(lowerAnchor.sx, lowerAnchor.sy);
      ctx.lineTo(lowerAnchor.sx, lowerStemTopY);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(lowerAnchor.sx, lowerAnchor.sy, 6.5, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${palette.primary}, 0.45)`;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(lowerAnchor.sx, lowerAnchor.sy, 3, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${palette.primary}, 1)`;
      ctx.fill();

      // Sync upper & lower floating HUD callouts
      if (topCalloutRef.current) {
        const cardW = topCalloutRef.current.offsetWidth || 175;
        const cardH = topCalloutRef.current.offsetHeight || 68;
        const x = clamp(upperAnchor.sx - 18, 8, Math.max(8, width - cardW - 8));
        const y = clamp(upperStemTopY - cardH, 8, Math.max(8, height - cardH - 8));
        topCalloutRef.current.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      }

      if (bottomCalloutRef.current) {
        const cardW = bottomCalloutRef.current.offsetWidth || 185;
        const cardH = bottomCalloutRef.current.offsetHeight || 68;
        const x = clamp(lowerAnchor.sx - 24, 8, Math.max(8, width - cardW - 8));
        const y = clamp(lowerStemTopY - cardH, 8, Math.max(8, height - cardH - 8));
        bottomCalloutRef.current.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      }

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
    };
  }, [midLabel, midValue]);

  return (
    <div
      ref={containerRef}
      onPointerMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
        pointerTargetRef.current = { x: nx, y: ny };
      }}
      onPointerLeave={() => {
        pointerTargetRef.current = { x: 0, y: 0 };
      }}
      className="relative h-[320px] w-full select-none overflow-hidden border-0 outline-none sm:h-[380px] lg:h-[420px] xl:h-[460px]"
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="block h-full w-full border-0 outline-none [mask-image:radial-gradient(ellipse_at_center,black_68%,transparent_100%)]"
      />

      {/* Upper floating HUD callout synced to 3D ridge anchor */}
      <div
        ref={topCalloutRef}
        className="pointer-events-none absolute left-0 top-0 will-change-transform"
        style={{ transform: "translate3d(240px, 40px, 0)" }}
      >
        <div className="rounded-none border border-[var(--border-input)] bg-[var(--bg-surface-elevated)]/95 px-3 py-2">
          <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
            {topLabel}
          </div>
          <div className="mt-0.5 font-mono text-sm font-medium tracking-tight tabular-nums text-[var(--text-primary)] sm:text-base">
            {topValue}
          </div>
          {topDetail && (
            <div className="mt-0.5 font-mono text-xs text-[var(--text-secondary)]">
              {topDetail}
            </div>
          )}
        </div>
      </div>

      {/* Mid-left floating HUD callout synced to 3D left flank anchor */}
      {midLabel && midValue && (
        <div
          ref={midCalloutRef}
          className="pointer-events-none absolute left-0 top-0 will-change-transform"
          style={{ transform: "translate3d(32px, 180px, 0)" }}
        >
          <div className="rounded-none border border-[var(--accent-secondary)]/40 bg-[var(--bg-surface-elevated)]/95 px-3 py-2">
            <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
              {midLabel}
            </div>
            <div className="mt-0.5 font-mono text-sm font-medium tracking-tight tabular-nums text-[var(--text-primary)] sm:text-base">
              {midValue}
            </div>
            {midDetail && (
              <div className="mt-0.5 font-mono text-xs text-[var(--accent-secondary)]">
                {midDetail}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Lower-right floating HUD callout synced to 3D Primary Mint cluster anchor */}
      <div
        ref={bottomCalloutRef}
        className="pointer-events-none absolute left-0 top-0 will-change-transform"
        style={{ transform: "translate3d(380px, 240px, 0)" }}
      >
        <div className="rounded-none border border-[var(--accent-primary)]/45 bg-[var(--bg-surface-elevated)]/95 px-3 py-2">
          <div className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
            {bottomLabel}
          </div>
          <div className="mt-0.5 flex items-baseline gap-1 font-mono text-sm font-medium tracking-tight tabular-nums text-[var(--text-primary)] sm:text-base">
            <span>{bottomValue}</span>
            {bottomUnit && (
              <span className="text-xs font-normal text-[var(--text-muted)]">
                {bottomUnit}
              </span>
            )}
          </div>
          {bottomDetail && (
            <div className="mt-0.5 font-mono text-xs text-[var(--accent-primary)]">
              {bottomDetail}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
