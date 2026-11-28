import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const rootDir = path.resolve(import.meta.dirname, "..");

const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <rect width="64" height="64" rx="14" fill="#0B0E11" />
  <g transform="translate(32 32) scale(0.72) translate(-32 -32)">
    <path fill="#C2F038" d="M 46.73 11.81 A 6 6 0 0 1 38.7 20.72 A 14.5 14.5 0 1 0 38.7 42.28 A 6 6 0 0 1 46.73 51.19 A 26.5 26.5 0 0 1 19.07 56.07 Q 13.2 59.4 9.2 60.0 Q 7.1 60.2 7.4 58.0 Q 7.9 53.2 7.56 47.08 A 26.5 26.5 0 0 1 46.73 11.81 Z" />
    <circle cx="55.5" cy="18" r="5.2" fill="#C2F038" />
  </g>
</svg>
`;

const svgBuffer = Buffer.from(ICON_SVG, "utf8");

fs.writeFileSync(path.join(rootDir, "src/app/icon.svg"), svgBuffer);
fs.writeFileSync(path.join(rootDir, "public/icon.svg"), svgBuffer);
fs.writeFileSync(path.join(rootDir, "public/favicon.svg"), svgBuffer);

const sourceLogoPath = path.join(rootDir, "assets/logo.svg");
if (fs.existsSync(sourceLogoPath)) {
  fs.copyFileSync(sourceLogoPath, path.join(rootDir, "logo.svg"));
}

async function renderPng(size) {
  return sharp(svgBuffer, { density: 768 })
    .resize(size, size)
    .png()
    .toBuffer();
}

function buildIco(frames) {
  const count = frames.length;
  const headerSize = 6;
  const entrySize = 16;
  const directorySize = headerSize + entrySize * count;

  const totalDataSize = frames.reduce((sum, frame) => sum + frame.data.length, 0);
  const icoBuffer = Buffer.alloc(directorySize + totalDataSize);

  // ICONDIR header: reserved (0), type (1 = ICO), count
  icoBuffer.writeUInt16LE(0, 0);
  icoBuffer.writeUInt16LE(1, 2);
  icoBuffer.writeUInt16LE(count, 4);

  let dataOffset = directorySize;

  for (let i = 0; i < count; i += 1) {
    const { size, data } = frames[i];
    const entryOffset = headerSize + i * entrySize;
    const dimByte = size === 256 ? 0 : size;

    icoBuffer.writeUInt8(dimByte, entryOffset + 0); // bWidth
    icoBuffer.writeUInt8(dimByte, entryOffset + 1); // bHeight
    icoBuffer.writeUInt8(0, entryOffset + 2); // bColorCount
    icoBuffer.writeUInt8(0, entryOffset + 3); // bReserved
    icoBuffer.writeUInt16LE(1, entryOffset + 4); // wPlanes
    icoBuffer.writeUInt16LE(32, entryOffset + 6); // wBitCount
    icoBuffer.writeUInt32LE(data.length, entryOffset + 8); // dwBytesInRes
    icoBuffer.writeUInt32LE(dataOffset, entryOffset + 12); // dwImageOffset

    data.copy(icoBuffer, dataOffset);
    dataOffset += data.length;
  }

  return icoBuffer;
}

const [png16, png32, png48, png180, png512] = await Promise.all([
  renderPng(16),
  renderPng(32),
  renderPng(48),
  renderPng(180),
  renderPng(512),
]);

const icoBuffer = buildIco([
  { size: 16, data: png16 },
  { size: 32, data: png32 },
  { size: 48, data: png48 },
]);

fs.writeFileSync(path.join(rootDir, "src/app/apple-icon.png"), png180);
fs.writeFileSync(path.join(rootDir, "public/apple-touch-icon.png"), png180);
fs.writeFileSync(path.join(rootDir, "public/icon-512.png"), png512);
fs.writeFileSync(path.join(rootDir, "src/app/favicon.ico"), icoBuffer);
fs.writeFileSync(path.join(rootDir, "public/favicon.ico"), icoBuffer);
fs.writeFileSync(path.join(rootDir, "favicon.ico"), icoBuffer);

console.log("Generated brand assets:", {
  "src/app/icon.svg": svgBuffer.length,
  "public/icon.svg": svgBuffer.length,
  "public/favicon.svg": svgBuffer.length,
  "src/app/apple-icon.png": png180.length,
  "public/apple-touch-icon.png": png180.length,
  "public/icon-512.png": png512.length,
  "src/app/favicon.ico": icoBuffer.length,
  "public/favicon.ico": icoBuffer.length,
  "favicon.ico": icoBuffer.length,
});
