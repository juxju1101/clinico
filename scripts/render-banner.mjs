/**
 * Clinico — hero banner generator.
 *
 * Renders the README / GitHub Social Preview banner from a single, self-contained
 * SVG template (no app code, no React, no design deps):
 *
 *   assets/banner-dark.png   1280x640 @2x  (primary)
 *   assets/banner-light.png  1280x640 @2x  (warm alabaster variant)
 *   assets/banner.svg        1280x640      (vector source of truth)
 *
 * Usage: node scripts/render-banner.mjs
 * Requires: google-chrome (headless) on PATH or CHROME_BIN set.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const rootDir = path.resolve(import.meta.dirname, "..");
const assetsDir = path.join(rootDir, "assets");

const W = 1280;
const H = 640;
const SCALE = 2;

/* ------------------------------------------------------------------ *
 * Deterministic noise
 * ------------------------------------------------------------------ */

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const gauss = (x, mu, sigma) => Math.exp(-((x - mu) ** 2) / (2 * sigma * sigma));
const clamp = (n, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));
const n2 = (n) => Math.round(n * 100) / 100;

function mixHex(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  const p = pa.map((v, i) => Math.round(v + (pb[i] - v) * clamp(t)));
  return `#${p.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/* ------------------------------------------------------------------ *
 * Signature LiDAR dot-matrix topography
 * ------------------------------------------------------------------ */

const MESH = {
  x0: 380,
  x1: 1370,
  y0: 18,
  y1: 662,
  cols: 172,
  rows: 96,
};

/** Horizontal elevation profile: primary sky-blue ridge + lime-sage secondary ridge. */
function elevation(u) {
  return Math.max(
    1.0 * gauss(u, 0.56, 0.07),
    0.9 * gauss(u, 0.8, 0.055),
    0.3 * gauss(u, 0.33, 0.09),
  );
}

function buildMesh(variant) {
  const rand = mulberry32(20261128);
  const cand = [];
  const { x0, x1, y0, y1, cols, rows } = MESH;

  for (let c = 0; c < cols; c += 1) {
    const u = c / (cols - 1);
    const elev = elevation(u);
    if (elev < 0.02) continue;

    // Cloud envelope: the point field swells vertically where the ridge rises.
    const center = 0.5 - 0.19 * elev;
    const sigma = 0.115 + 0.24 * elev;
    // Colour ramp: sky-blue on the primary ridge, lime-sage on the secondary.
    const color = mixHex(variant.ridgeA, variant.ridgeB, clamp((u - 0.57) / 0.21));
    // Hex-packed rows: odd columns drop half a cell so the field never reads as stripes.
    const stagger = (c % 2) * 0.5 * ((MESH.y1 - MESH.y0) / (rows - 1));

    for (let r = 0; r < rows; r += 1) {
      const v = r / (rows - 1) + 0.018 * Math.sin(u * 33.7 + 1.1);
      const envelope = Math.exp(-((v - center) ** 2) / (2 * sigma * sigma));
      const intensity = elev * envelope;
      if (intensity * (1 + 0.13 * Math.sin(v * 26 + u * 11)) < 0.032) continue;

      // Organic jitter + a slow vertical warp so columns never read as stripes.
      const warp = 9 * Math.sin(u * 7.1 + 1.2) + 5 * Math.sin(u * 17.3);
      const ripple = 1 + 0.13 * Math.sin(v * 26 + u * 11);
      const jx = (rand() - 0.5) * 6.4;
      const jy = (rand() - 0.5) * 7.2 + warp;
      // Sparse out the fringe so the point cloud stays organic, never banded.
      if (rand() < 0.22 * (1 - intensity)) continue;
      const x = x0 + u * (x1 - x0) + jx;
      const y = y0 + v * (y1 - y0) + jy + stagger;
      // Dissolve into the page edges so the field never gets cropped mid-dot.
      const edge =
        clamp((W - 14 - x) / 62) * clamp((x - 4) / 90) * clamp((y - 4) / 46) * clamp((H - 4 - y) / 46);
      const o = variant.meshOpacity * (0.1 + 0.9 * intensity ** 1.35) * ripple * edge;
      if (o < 0.02) continue;
      cand.push({
        x,
        y,
        r: 0.85 + 1.85 * intensity + rand() * 0.3,
        o,
        fill: color,
      });
    }
  }

  // Painter's order: dense/bright peaks first, ambient dust last.
  cand.sort((a, b) => b.o - a.o);

  return cand
    .map(
      (d) =>
        `<circle cx="${n2(d.x)}" cy="${n2(d.y)}" r="${n2(d.r)}" fill="${d.fill}" opacity="${n2(
          d.o,
        )}"/>`,
    )
    .join("");
}

/* ------------------------------------------------------------------ *
 * Copy
 * ------------------------------------------------------------------ */

const COPY = {
  brand: "Clinico",
  headline: ["Every patient,", "assessed in real time."],
  headlineAccent: "real time.",
  tagline: "Real-time clinical anamnesis and diagnostic simulation.",
  specs: [
    ["VOICE", "Gemini Live"],
    ["STAGE", "3D Avatar"],
    ["TELEMETRY", "Fog-of-War"],
  ],
  pins: [
    { label: "ANAMNESIS", value: "6 Domains", x: 690, y: 92, target: [944, 246] },
    { label: "DIAGNOSTIC SCORE", value: "85%", x: 758, y: 474, target: [1148, 368] },
  ],
};

// Clinico speech-bubble "C" + dot (assets/logo-mark.svg geometry).
const MARK_PATH =
  "M 46.73 11.81 A 6 6 0 0 1 38.7 20.72 A 14.5 14.5 0 1 0 38.7 42.28 A 6 6 0 0 1 46.73 51.19 A 26.5 26.5 0 0 1 19.07 56.07 Q 13.2 59.4 9.2 60.0 Q 7.1 60.2 7.4 58.0 Q 7.9 53.2 7.56 47.08 A 26.5 26.5 0 0 1 46.73 11.81 Z";

const FONT = {
  sans: "Inter, system-ui, sans-serif",
  medium: "'Inter Medium', Inter, system-ui, sans-serif",
  semibold: "'Inter SemiBold', Inter, system-ui, sans-serif",
  display: "'Inter Display SemiBold', 'Inter SemiBold', Inter, sans-serif",
  mono: "'JetBrains Mono', ui-monospace, monospace",
};

/* ------------------------------------------------------------------ *
 * Variants
 * ------------------------------------------------------------------ */

const VARIANTS = [
  {
    name: "dark",
    bg: "#0B0E11",
    ink: "#F3F5F7",
    inkSoft: "rgba(243,245,247,0.62)",
    inkFaint: "rgba(243,245,247,0.42)",
    hairline: "rgba(255,255,255,0.08)",
    hairlineStrong: "rgba(255,255,255,0.14)",
    accent: "#69D1FA",
    ridgeA: "#69D1FA",
    ridgeB: "#9BE25A",
    meshOpacity: 1,
    glow: 0.5,
    panel: "rgba(11,14,17,0.74)",
  },
  {
    name: "light",
    bg: "#F2F3EF",
    ink: "#0B0E11",
    inkSoft: "rgba(11,14,17,0.62)",
    inkFaint: "rgba(11,14,17,0.4)",
    hairline: "rgba(11,14,17,0.1)",
    hairlineStrong: "rgba(11,14,17,0.16)",
    accent: "#2189B8",
    ridgeA: "#1F8FC0",
    ridgeB: "#5E9630",
    meshOpacity: 1,
    glow: 0.28,
    panel: "rgba(242,243,239,0.8)",
  },
];

/* ------------------------------------------------------------------ *
 * Template
 * ------------------------------------------------------------------ */

function buildSvg(v) {
  const frame = { x: 20, y: 20, w: W - 40, h: H - 40 };
  const b = 26; // viewfinder bracket arm length

  const brackets = [
    // top-left
    `M ${frame.x} ${frame.y + b} V ${frame.y} H ${frame.x + b}`,
    // top-right
    `M ${frame.x + frame.w - b} ${frame.y} H ${frame.x + frame.w} V ${frame.y + b}`,
    // bottom-left
    `M ${frame.x} ${frame.y + frame.h - b} V ${frame.y + frame.h} H ${frame.x + b}`,
    // bottom-right
    `M ${frame.x + frame.w - b} ${frame.y + frame.h} H ${frame.x + frame.w} V ${
      frame.y + frame.h - b
    }`,
  ]
    .map(
      (d) =>
        `<path d="${d}" fill="none" stroke="${v.accent}" stroke-opacity="0.5" stroke-width="1.25" stroke-linecap="square"/>`,
    )
    .join("");

  /* ---------------- spec strip (measured manually at render time) ---------------- */
  const specY = 536;
  let specX = 76;
  const specParts = [];
  const sepXs = [];
  COPY.specs.forEach(([label, value], i) => {
    const labelW = label.length * 7.55; // JetBrains Mono 10.5px + 0.16em tracking
    const dotW = 16;
    const valueW = value.length * 6.95; // Inter Medium 12.5px
    specParts.push(
      `<text x="${n2(specX)}" y="${specY}" font-family="${FONT.mono}" font-size="10.5" letter-spacing="1.7" fill="${
        v.inkFaint
      }">${label}</text>` +
        `<text x="${n2(specX + labelW + dotW * 0.6)}" y="${specY}" font-family="${
          FONT.mono
        }" font-size="10.5" fill="${v.inkFaint}" opacity="0.7">·</text>` +
        `<text x="${n2(specX + labelW + dotW)}" y="${specY}" font-family="${
          FONT.medium
        }" font-size="12.5" letter-spacing="0.1" fill="${v.inkSoft}">${value}</text>`,
    );
    const groupW = labelW + dotW + valueW;
    if (i < COPY.specs.length - 1) {
      const sepX = specX + groupW + 34;
      sepXs.push(sepX);
      specX = sepX + 34;
    }
  });
  const separators = sepXs
    .map(
      (x) =>
        `<rect x="${n2(x)}" y="${specY - 12}" width="1" height="16" fill="${v.hairlineStrong}"/>`,
    )
    .join("");

  /* ---------------- HUD pins ---------------- */
  const pins = COPY.pins
    .map((p) => {
      const labelW = p.label.length * 7.9;
      const valueW = p.value.length * 7.4;
      const w = labelW + valueW + 54;
      const h = 34;
      const cx = p.target[0];
      const cy = p.target[1];
      return `
      <g>
        <path d="M ${p.x + w} ${p.y + h / 2} H ${(p.x + w + cx) / 2} L ${cx} ${cy}" fill="none"
          stroke="${v.accent}" stroke-opacity="0.35" stroke-width="1"/>
        <circle cx="${cx}" cy="${cy}" r="3.2" fill="${v.accent}" fill-opacity="0.95"/>
        <circle cx="${cx}" cy="${cy}" r="9" fill="none" stroke="${v.accent}" stroke-opacity="0.45" stroke-width="1"/>
        <rect x="${p.x}" y="${p.y}" width="${n2(w)}" height="${h}" rx="6"
          fill="${v.panel}" stroke="${v.accent}" stroke-opacity="0.28"/>
        <circle cx="${p.x + 16}" cy="${p.y + h / 2}" r="2.6" fill="${v.accent}"/>
        <text x="${p.x + 28}" y="${p.y + h / 2 + 3.6}" font-family="${FONT.mono}" font-size="10"
          letter-spacing="1.5" fill="${v.inkFaint}">${p.label}</text>
        <text x="${n2(p.x + 28 + labelW + 4)}" y="${p.y + h / 2 + 3.6}" font-family="${
          FONT.medium
        }" font-size="11.5" fill="${v.ink}">${p.value}</text>
      </g>`;
    })
    .join("");

  const mesh = buildMesh(v);

  const headline = `
    <text x="76" y="238" font-family="${FONT.display}" font-size="53" letter-spacing="-1.6" fill="${
      v.ink
    }">${COPY.headline[0]}</text>
    <text x="76" y="298" font-family="${FONT.display}" font-size="53" letter-spacing="-1.6" fill="${
      v.ink
    }">assessed in <tspan fill="${v.accent}">${COPY.headlineAccent}</tspan></text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Clinico — ${COPY.headline.join(" ")}">
  <defs>
    <radialGradient id="glowA" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${v.ridgeA}" stop-opacity="${v.glow}"/>
      <stop offset="100%" stop-color="${v.ridgeA}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glowB" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${v.ridgeB}" stop-opacity="${v.glow * 0.75}"/>
      <stop offset="100%" stop-color="${v.ridgeB}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="fade" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#fff" stop-opacity="1"/>
      <stop offset="40%" stop-color="#fff" stop-opacity="1"/>
      <stop offset="100%" stop-color="#fff" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="seam" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="${v.bg}" stop-opacity="1"/>
      <stop offset="45%" stop-color="${v.bg}" stop-opacity="0.85"/>
      <stop offset="75%" stop-color="${v.bg}" stop-opacity="0.4"/>
      <stop offset="100%" stop-color="${v.bg}" stop-opacity="0"/>
    </linearGradient>
    <mask id="meshMask">
      <ellipse cx="1002" cy="320" rx="432" ry="336" fill="url(#fade)"/>
    </mask>
  </defs>

  <rect width="${W}" height="${H}" fill="${v.bg}"/>

  <g>
    <ellipse cx="742" cy="286" rx="215" ry="180" fill="url(#glowA)"/>
    <ellipse cx="1082" cy="360" rx="170" ry="150" fill="url(#glowB)"/>
    <g mask="url(#meshMask)">${mesh}</g>
    <rect x="${MESH.x0}" y="0" width="420" height="${H}" fill="url(#seam)"/>
  </g>

  <rect x="${frame.x}" y="${frame.y}" width="${frame.w}" height="${frame.h}" fill="none"
    stroke="${v.hairline}" stroke-width="1"/>
  ${brackets}

  <g transform="translate(76 74) scale(0.46)" fill="${v.accent}">
    <path d="${MARK_PATH}"/>
    <circle cx="55.5" cy="18" r="5.2"/>
  </g>
  <text x="112" y="96" font-family="${FONT.semibold}" font-size="22" letter-spacing="-0.5"
    fill="${v.ink}">${COPY.brand}</text>

  ${headline}

  <text x="76" y="346" font-family="${FONT.sans}" font-size="17.5" letter-spacing="-0.1"
    fill="${v.inkSoft}">${COPY.tagline}</text>

  <rect x="76" y="496" width="640" height="1" fill="${v.hairline}"/>
  ${specParts.join("")}
  ${separators}

  ${pins}
</svg>
`;
}

/* ------------------------------------------------------------------ *
 * Render
 * ------------------------------------------------------------------ */

const CHROME =
  process.env.CHROME_BIN ||
  ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"].find(
    (bin) => spawnSync("which", [bin]).status === 0,
  );

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0 ? resolve(out) : reject(new Error(`${cmd} exited ${code}\n${out}`)),
    );
  });
}

async function renderPng(svg, variant, outFile) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "clinico-banner-"));
  const htmlFile = path.join(tmpDir, "banner.html");
  const html = `<!doctype html>
<html><head><meta charset="utf-8"><style>
  html,body{margin:0;padding:0;background:${variant.bg};overflow:hidden}
  svg{display:block;width:${W}px;height:${H}px}
</style></head><body>${svg}</body></html>`;
  fs.writeFileSync(htmlFile, html);

  await run(CHROME, [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--hide-scrollbars",
    "--allow-file-access-from-files",
    "--default-background-color=00000000",
    `--force-device-scale-factor=${SCALE}`,
    `--window-size=${W},${H}`,
    "--virtual-time-budget=1500",
    `--screenshot=${outFile}`,
    pathToFileURL(htmlFile).href,
  ]);

  fs.rmSync(tmpDir, { recursive: true, force: true });
}

/**
 * Squeeze the PNG under GitHub's ~1MB social-preview budget.
 * Palette quantization at 96 colours keeps the point cloud crisp; if `sharp`
 * isn't resolvable we simply keep Chrome's raw capture.
 */
async function optimizePng(file) {
  try {
    const { default: sharp } = await import("sharp");
    const png = await sharp(file)
      .png({ compressionLevel: 9, palette: true, quality: 96, effort: 10, dither: 1 })
      .toBuffer();
    if (png.length < fs.statSync(file).size) fs.writeFileSync(file, png);
  } catch {
    /* sharp unavailable — keep the uncompressed capture */
  }
}

async function main() {
  if (!CHROME) throw new Error("No headless Chrome found. Set CHROME_BIN.");
  fs.mkdirSync(assetsDir, { recursive: true });

  for (const variant of VARIANTS) {
    const svg = buildSvg(variant);
    const pngPath = path.join(assetsDir, `banner-${variant.name}.png`);
    await renderPng(svg, variant, pngPath);
    await optimizePng(pngPath);
    if (variant.name === "dark") {
      fs.writeFileSync(path.join(assetsDir, "banner.svg"), svg);
    }
    const { size } = fs.statSync(pngPath);
    console.log(`✓ assets/banner-${variant.name}.png  ${W * SCALE}x${H * SCALE}  ${(size / 1024).toFixed(1)}kB`);
  }

  console.log(`✓ assets/banner.svg  ${W}x${H} vector`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
