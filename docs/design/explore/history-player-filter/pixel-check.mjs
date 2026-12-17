// Pixel-coverage pass for the history-player-filter shots — the reviewing
// model has no vision this session, so instead of eyeballing the PNGs we
// decode them (minimal built-in-zlib PNG decoder) and sample the pixels that
// matter: state fills (accent chip), crayon identity colors, the scrim blend,
// and sheet/card surfaces. Complements check-layout.mjs (geometry/behavior).
//
// Run: node docs/design/explore/history-player-filter/pixel-check.mjs
import zlib from "node:zlib";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../../../..");
const { chromium } = require(path.resolve(REPO, "app/node_modules/playwright"));
const DIR = HERE;

let failures = 0;
function check(label, ok, detail) {
  if (ok) console.log(`PASS  ${label}`);
  else { failures++; console.log(`FAIL  ${label}${detail ? " — " + detail : ""}`); }
}

// ---- Minimal PNG decoder (8-bit, non-interlaced, RGB/RGBA) ----
function decodePNG(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error("not a PNG");
  let pos = 8, width = 0, height = 0, colorType = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("ascii", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      if (data[8] !== 8) throw new Error("bit depth != 8");
      colorType = data[9];
      if (data[12] !== 0) throw new Error("interlaced");
    } else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    pos += 12 + len;
  }
  if (colorType !== 2 && colorType !== 6) throw new Error("color type " + colorType);
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const out = Buffer.alloc(height * stride);
  let rp = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[rp++];
    const row = raw.subarray(rp, rp + stride); rp += stride;
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0;
      const b = prev ? prev[x] : 0;
      const c = prev && x >= bpp ? prev[x - bpp] : 0;
      let v = row[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += Math.floor((a + b) / 2);
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[x] = v & 0xff;
    }
  }
  return {
    width, height,
    px(x, y) { const i = y * width * bpp + x * bpp; return [out[i], out[i + 1], out[i + 2]]; },
  };
}

const ACCENT = [24, 100, 171];   // --color-accent #1864ab
const RED = [224, 49, 49];       // --crayon-red
const GREEN = [47, 122, 51];     // --crayon-green
const PURPLE = [156, 54, 181];   // --crayon-purple
const WHITE = [255, 255, 255];

// Fraction of grid-sampled pixels inside rect (inset px) near color (tol/channel).
function fractionNear(img, rect, inset, color, tol, step = 3) {
  let hit = 0, tot = 0;
  for (let y = Math.ceil(rect.top + inset); y < rect.bottom - inset; y += step)
    for (let x = Math.ceil(rect.left + inset); x < rect.right - inset; x += step) {
      const [r, g, b] = img.px(x | 0, y | 0); tot++;
      if (Math.abs(r - color[0]) <= tol && Math.abs(g - color[1]) <= tol && Math.abs(b - color[2]) <= tol) hit++;
    }
  return tot ? hit / tot : 0;
}
function bandMeanLum(img, y0, y1) {
  let s = 0, n = 0;
  for (let y = y0; y < y1; y += 2)
    for (let x = 10; x < 380; x += 4) {
      const [r, g, b] = img.px(x, y);
      s += 0.2126 * r + 0.7152 * g + 0.0722 * b; n++;
    }
  return s / n;
}
// Fraction of band pixels in the scrim-blend range (ink 35% over white/card or bg).
function fractionScrimLike(img, y0, y1) {
  let hit = 0, tot = 0;
  for (let y = y0; y < y1; y += 2)
    for (let x = 10; x < 380; x += 4) {
      const [r, g, b] = img.px(x, y); tot++;
      if (r >= 158 && r <= 196 && g >= 165 && g <= 200 && b >= 170 && b <= 205) hit++;
    }
  return tot ? hit / tot : 0;
}

const browser = await chromium.launch();
async function shoot(file, q) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(`file://${DIR}/${file}${q}`);
  await page.waitForTimeout(q === "#open" ? 600 : 200);
  const rects = await page.evaluate(() => {
    const r = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { top: b.top, left: b.left, bottom: b.bottom, right: b.right };
    };
    return {
      aliceBlob: r('.chip[data-player="alice"] .blob'),
      caraBlob: r('.chip[data-player="cara"] .blob'),
      aliceChip: r('.chip[data-player="alice"]'),
      bobChip: r('.chip[data-player="bob"]'),
      badge: r("#badge"),
      sheet: r("#sheet"),
      aliceAvatar: r('.sum-item[data-player="alice"] .sum-avatar'),
      devAvatar: r('.sum-item[data-player="dev"] .sum-avatar'),
      firstCard: r("#events li"),
      summaryHidden: document.getElementById("summary")?.hidden ?? null,
      stripHidden: document.getElementById("fstrip")?.hidden ?? null,
      stripAliceChip: r('#fstrip .fchip[data-player="alice"]'),
      stripBobChip: r('#fstrip .fchip[data-player="bob"]'),
      stripAliceBlob: r('#fstrip .fchip[data-player="alice"] .blob'),
      stripClear: r("#strip-clear"),
    };
  });
  const buf = await page.screenshot();
  await page.close();
  const img = decodePNG(buf);
  if (img.width !== 390 || img.height !== 844) throw new Error(`${file}${q}: unexpected size ${img.width}x${img.height}`);
  return { img, rects };
}

// ---- 01 default: crayon blobs render, cards are white ----
{
  const { img, rects } = await shoot("01-inline-chips.html", "");
  const fRed = fractionNear(img, rects.aliceBlob, 5, RED, 14, 2);
  const fGreen = fractionNear(img, rects.caraBlob, 5, GREEN, 14, 2);
  check("01-default: Alice chip blob renders crayon-red", fRed > 0.45, `fraction ${fRed.toFixed(2)}`);
  check("01-default: Cara chip blob renders crayon-green", fGreen > 0.45, `fraction ${fGreen.toFixed(2)}`);
  const fWhite = fractionNear(img, rects.firstCard, 8, WHITE, 6, 3);
  check("01-default: history card surface is white", fWhite > 0.55, `fraction ${fWhite.toFixed(2)}`);
  const fAccent = fractionNear(img, rects.aliceChip, 5, ACCENT, 12, 3);
  check("01-default: unselected chip has no accent fill", fAccent < 0.05, `fraction ${fAccent.toFixed(2)}`);
}

// ---- 01 filtered: selected chip is accent-filled ----
{
  const { img, rects } = await shoot("01-inline-chips.html", "?f=alice,bob");
  const fAccent = fractionNear(img, rects.aliceChip, 5, ACCENT, 12, 3);
  check("01-filtered: selected chip renders accent fill", fAccent > 0.4, `fraction ${fAccent.toFixed(2)}`);
  const fBob = fractionNear(img, rects.bobChip, 5, ACCENT, 12, 3);
  check("01-filtered: Bob chip also selected (accent)", fBob > 0.4, `fraction ${fBob.toFixed(2)}`);
}

// ---- 02 default vs open: scrim darkens the band; sheet is a white sticker ----
{
  const base = await shoot("02-sheet-filter.html", "");
  const open = await shoot("02-sheet-filter.html", "#open");
  const lumBase = bandMeanLum(base.img, 140, 320);
  const lumOpen = bandMeanLum(open.img, 140, 320);
  check("02-open: scrim darkens the area above the sheet", lumOpen < lumBase - 25,
    `open ${lumOpen.toFixed(1)} vs base ${lumBase.toFixed(1)}`);
  const fScrim = fractionScrimLike(open.img, 140, 320);
  check("02-open: band shows scrim-blend pixels", fScrim > 0.3, `fraction ${fScrim.toFixed(2)}`);
  const fScrimBase = fractionScrimLike(base.img, 140, 320);
  check("02-default: no scrim pixels in the same band", fScrimBase < 0.1, `fraction ${fScrimBase.toFixed(2)}`);
  const fWhite = fractionNear(open.img, open.rects.sheet, 10, WHITE, 6, 3);
  check("02-open: sheet surface is white", fWhite > 0.5, `fraction ${fWhite.toFixed(2)}`);
}

// ---- 02 filtered: badge renders accent ----
{
  const { img, rects } = await shoot("02-sheet-filter.html", "?f=alice,cara");
  if (!rects.badge) throw new Error("badge missing");
  // Ring of sample points at radius ~6px around the badge center (inside the
  // 2px ink border, off the white numeral).
  const cx = (rects.badge.left + rects.badge.right) / 2;
  const cy = (rects.badge.top + rects.badge.bottom) / 2;
  let hit = 0;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const [r, g, b] = img.px(Math.round(cx + 6 * Math.cos(a)), Math.round(cy + 6 * Math.sin(a)));
    if (Math.abs(r - ACCENT[0]) <= 12 && Math.abs(g - ACCENT[1]) <= 12 && Math.abs(b - ACCENT[2]) <= 12) hit++;
  }
  check("02-filtered: active-count badge renders accent", hit >= 6, `${hit}/8 samples`);
}

// ---- 03: default hides the strip; filtered renders avatars + inserts strip ----
{
  const def = await shoot("03-focus-summary.html", "");
  check("03-default: summary hidden in DOM", def.rects.summaryHidden === true);

  const { img, rects } = await shoot("03-focus-summary.html", "?f=alice,dev");
  if (rects.summaryHidden !== false) throw new Error("summary should be visible");
  const fRed = fractionNear(img, rects.aliceAvatar, 6, RED, 14, 2);
  const fPurple = fractionNear(img, rects.devAvatar, 6, PURPLE, 14, 2);
  check("03-filtered: Alice summary avatar renders crayon-red", fRed > 0.45, `fraction ${fRed.toFixed(2)}`);
  check("03-filtered: Dev summary avatar renders crayon-purple", fPurple > 0.45, `fraction ${fPurple.toFixed(2)}`);
  const fAccent = fractionNear(img, rects.aliceChip, 5, ACCENT, 12, 3);
  check("03-filtered: selected chip renders accent fill", fAccent > 0.4, `fraction ${fAccent.toFixed(2)}`);
  // The strip inserts above the timeline: the first card must sit lower than
  // in the default render (visible layout consequence, not just DOM state).
  const shift = rects.firstCard.top - def.rects.firstCard.top;
  check("03-filtered: summary strip inserts above the timeline (cards shift down)", shift > 40, `shift ${shift}px`);
}

// ---- 04: default hides the strip; filtered renders the active-filter strip
// (accent chips + crayon blob + badge) and shifts the timeline down ----
{
  const def = await shoot("04-combined.html", "");
  check("04-default: active-filter strip hidden in DOM", def.rects.stripHidden === true);

  const { img, rects } = await shoot("04-combined.html", "?f=alice,bob");
  if (rects.stripHidden !== false) throw new Error("strip should be visible");
  if (!rects.stripAliceChip || !rects.stripBobChip || !rects.stripClear) throw new Error("strip chips/Clear missing");
  const fAlice = fractionNear(img, rects.stripAliceChip, 5, ACCENT, 12, 3);
  const fBob = fractionNear(img, rects.stripBobChip, 5, ACCENT, 12, 3);
  check("04-filtered: Alice strip chip renders accent fill", fAlice > 0.4, `fraction ${fAlice.toFixed(2)}`);
  check("04-filtered: Bob strip chip renders accent fill", fBob > 0.4, `fraction ${fBob.toFixed(2)}`);
  const fRed = fractionNear(img, rects.stripAliceBlob, 5, RED, 14, 2);
  check("04-filtered: Alice strip chip blob renders crayon-red", fRed > 0.45, `fraction ${fRed.toFixed(2)}`);
  if (!rects.badge) throw new Error("badge missing");
  const cx = (rects.badge.left + rects.badge.right) / 2;
  const cy = (rects.badge.top + rects.badge.bottom) / 2;
  let hit = 0;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const [r, g, b] = img.px(Math.round(cx + 6 * Math.cos(a)), Math.round(cy + 6 * Math.sin(a)));
    if (Math.abs(r - ACCENT[0]) <= 12 && Math.abs(g - ACCENT[1]) <= 12 && Math.abs(b - ACCENT[2]) <= 12) hit++;
  }
  check("04-filtered: active-count badge renders accent", hit >= 6, `${hit}/8 samples`);
  // The strip inserts chrome above the timeline: first card must sit lower
  // than in the default render (visible layout consequence).
  const shift = rects.firstCard.top - def.rects.firstCard.top;
  check("04-filtered: strip inserts above the timeline (cards shift down)", shift > 40, `shift ${shift}px`);
}

// ---- 04 open: same scrim mechanics as 02 (band darkens, sheet white) ----
{
  const base = await shoot("04-combined.html", "");
  const open = await shoot("04-combined.html", "#open");
  const lumBase = bandMeanLum(base.img, 140, 320);
  const lumOpen = bandMeanLum(open.img, 140, 320);
  check("04-open: scrim darkens the area above the sheet", lumOpen < lumBase - 25,
    `open ${lumOpen.toFixed(1)} vs base ${lumBase.toFixed(1)}`);
  const fScrim = fractionScrimLike(open.img, 140, 320);
  check("04-open: band shows scrim-blend pixels", fScrim > 0.3, `fraction ${fScrim.toFixed(2)}`);
  const fScrimBase = fractionScrimLike(base.img, 140, 320);
  check("04-default: no scrim pixels in the same band", fScrimBase < 0.1, `fraction ${fScrimBase.toFixed(2)}`);
  const fWhite = fractionNear(open.img, open.rects.sheet, 10, WHITE, 6, 3);
  check("04-open: sheet surface is white", fWhite > 0.5, `fraction ${fWhite.toFixed(2)}`);
}

await browser.close();
console.log(failures === 0 ? "\nALL PIXEL CHECKS PASSED" : `\n${failures} PIXEL CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);