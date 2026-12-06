// Hand-rolled PWA icon generator — zero dependencies (node:zlib only, per the
// approved-set policy: no image libraries). Draws a simple scoreboard motif
// (three ascending bars) on the app's dark background and writes plain RGB
// PNGs. Regenerate with: node scripts/generate-icons.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const outDir = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "icons");
mkdirSync(outDir, { recursive: true });

// --- minimal PNG encoder (RGB8, filter 0 per scanline) ---
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePng(size, colorAt) {
  // Raw scanlines: 1 filter byte + size*3 RGB bytes per row.
  const raw = Buffer.alloc(size * (1 + size * 3));
  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 3);
    raw[rowStart] = 0; // filter: None
    for (let x = 0; x < size; x++) {
      const [r, g, b] = colorAt(x, y, size);
      const p = rowStart + 1 + x * 3;
      raw[p] = r;
      raw[p + 1] = g;
      raw[p + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: truecolor RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// --- artwork: dark card with three ascending bars (scoreboard motif) ---
const BG = [26, 26, 46]; // #1a1a2e (matches theme-color)
const ACCENT = [233, 69, 96]; // #e94560
const LIGHT = [235, 235, 245];

function inBox(u, v, x0, x1, y0, y1) {
  return u >= x0 && u < x1 && v >= y0 && v < y1;
}

function colorAt(x, y, size) {
  const u = x / size;
  const v = y / size;
  // Baseline.
  if (inBox(u, v, 0.16, 0.84, 0.78, 0.82)) return LIGHT;
  // Ascending bars resting on the baseline.
  if (inBox(u, v, 0.22, 0.38, 0.55, 0.78)) return LIGHT;
  if (inBox(u, v, 0.42, 0.58, 0.4, 0.78)) return LIGHT;
  if (inBox(u, v, 0.62, 0.78, 0.22, 0.78)) return ACCENT;
  return BG;
}

for (const size of [192, 512]) {
  const file = join(outDir, `icon-${size}.png`);
  writeFileSync(file, encodePng(size, colorAt));
  console.log(`wrote ${file}`);
}