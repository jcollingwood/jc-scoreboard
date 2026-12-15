// Programmatic layout checks for the card-fill exploration prototypes.
//
// Run from app/ (ESM resolves `playwright` from the script's location):
//   cd app && cp ../docs/design/explore/card-fill/check-layout.mjs ./check-layout.tmp.mjs && node ./check-layout.tmp.mjs
//
// Checks per variant × orientation:
//   1. no horizontal overflow
//   2. every player name fully visible (scrollWidth <= clientWidth) — the
//      truncation bug this exploration exists to fix
//   3. the grid grows to (near) the viewport bottom — "fill the space"
//   4. every card is a >=44px tap target (D-6 floor)
//   5. (01 only) row cap: with #solo/#duo, rows stay <=200px and top-align
import { chromium } from "playwright";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.resolve(HERE, "../docs/design/explore/card-fill");

const FILES = [
  "01-corner-sticker.html",
  "02-score-row-marks.html",
  "03-accent-only.html",
];
const VIEWPORTS = [
  { name: "portrait", width: 390, height: 844 },
  { name: "landscape", width: 844, height: 390 },
];

let failures = 0;
function check(label, ok, detail) {
  if (ok) {
    console.log(`PASS  ${label}`);
  } else {
    failures++;
    console.log(`FAIL  ${label}${detail ? ` — ${detail}` : ""}`);
  }
}

const browser = await chromium.launch();
for (const file of FILES) {
  for (const vp of VIEWPORTS) {
    const page = await browser.newPage({
      viewport: { width: vp.width, height: vp.height },
    });
    await page.goto(`file://${DIR}/${file}`);
    await page.waitForTimeout(150);
    const label = `${file} @ ${vp.name}`;

    // 1. Horizontal overflow.
    const overflow = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      inner: window.innerWidth,
    }));
    check(
      `${label}: no horizontal overflow`,
      overflow.scroll <= overflow.inner,
      `scrollWidth ${overflow.scroll} > innerWidth ${overflow.inner}`,
    );

    // 2. Names fully visible (no ellipsis truncation).
    const names = await page.evaluate(() =>
      [...document.querySelectorAll(".pname")].map((el) => ({
        text: el.textContent,
        clipped: el.scrollWidth > el.clientWidth + 1,
        width: el.clientWidth,
        scroll: el.scrollWidth,
      })),
    );
    for (const n of names) {
      check(
        `${label}: name "${n.text}" fully visible`,
        !n.clipped,
        `needs ${n.scroll}px, has ${n.width}px`,
      );
    }

    // 3. Grid fills the viewport (within bottom padding tolerance).
    const gridBox = await page.locator(".grid").boundingBox();
    check(
      `${label}: grid reaches viewport bottom`,
      gridBox != null && gridBox.y + gridBox.height >= vp.height - 48,
      gridBox
        ? `grid bottom ${Math.round(gridBox.y + gridBox.height)} < ${vp.height - 48}`
        : "no .grid box",
    );

    // 4. Tap-target floor on cards (D-6: 48px preferred, 44px hard floor).
    const cardHeights = await page.evaluate(() =>
      [...document.querySelectorAll(".pcard")].map(
        (el) => el.getBoundingClientRect().height,
      ),
    );
    check(
      `${label}: all cards >= 44px tall`,
      cardHeights.length > 0 && cardHeights.every((h) => h >= 44),
      `heights: ${cardHeights.map((h) => Math.round(h)).join(", ")}`,
    );

    await page.close();
  }
}
// 5. Row-cap behavior (selected variant 01): few players must not produce
// giant rows — cap is minmax(96px, 200px), leftover top-aligned.
for (const vp of VIEWPORTS) {
  for (const hash of ["#solo", "#duo"]) {
    const page = await browser.newPage({
      viewport: { width: vp.width, height: vp.height },
    });
    await page.goto(`file://${DIR}/01-corner-sticker.html${hash}`);
    await page.waitForTimeout(150);
    const label = `01 corner-sticker ${hash.slice(1)} @ ${vp.name}`;
    const { rows, gridTop } = await page.evaluate(() => {
      const grid = document.querySelector(".grid");
      return {
        rows: [...grid.querySelectorAll(".pcard")].map((el) => {
          const r = el.getBoundingClientRect();
          // offsetHeight: layout height, unaffected by the sticker rotation
          // that inflates getBoundingClientRect.
          return { top: r.top, height: el.offsetHeight };
        }),
        gridTop: grid.getBoundingClientRect().top,
      };
    });
    check(
      `${label}: rows capped at 200px`,
      rows.length > 0 && rows.every((r) => r.height <= 201),
      `heights: ${rows.map((r) => Math.round(r.height)).join(", ")}`,
    );
    check(
      `${label}: rows top-aligned`,
      rows.length > 0 && rows[0].top - gridTop <= 24,
      `first row starts ${Math.round(rows[0]?.top - gridTop)}px below grid top`,
    );
    await page.close();
  }
}

// 6. Cap-comparison hooks must behave: #duo-full uncaps (rows grow past 250),
// #duo-mid caps at 250 (rows land between the 200px default cap and uncapped).
for (const [hash, lo, hi, what] of [
  ["#duo-full", 250, Infinity, "rows fill past the cap"],
  ["#duo-mid", 201, 251, "rows capped at 250px"],
]) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(`file://${DIR}/01-corner-sticker.html${hash}`);
  await page.waitForTimeout(150);
  const heights = await page.evaluate(() =>
    [...document.querySelectorAll(".pcard")].map((el) => el.offsetHeight),
  );
  check(
    `01 corner-sticker ${hash.slice(1)} @ portrait: ${what}`,
    heights.length === 2 &&
      heights.every((h) => h > lo && h <= hi),
    `heights: ${heights.map((h) => Math.round(h)).join(", ")}`,
  );
  await page.close();
}

await browser.close();

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);