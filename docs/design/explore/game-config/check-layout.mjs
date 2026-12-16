// Programmatic layout + behavior checks for the game-config exploration.
// The reviewing model has no vision, so this substitutes for eyeballing PNGs.
//
// Run (resolves playwright from app/node_modules, no copy needed):
//   node docs/design/explore/game-config/check-layout.mjs
//
// Checks:
//   1. no horizontal overflow at 390x844
//   2. every visible interactive target >= 48px tall (D-6)
//   3. no text clipping in ellipsis/overflow-hidden containers (names, buttons)
//   4. WCAG contrast on meaningful text (>=4.5 normal, >=3.0 large)
//   5. leader star fill == --star (#ffd43b)
//   6. behavior: composer expand/collapse + add (01), sheet open/close + add (02),
//      leader toggle moves the star (01/02/03), template chips switch the summary (03),
//      04 consolidated: Classic/Custom templates + leader toggle + "+" card AFTER
//      the roster + sheet mechanics (02's flow fused with 03's template card)
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../../../..");
const { chromium } = require(path.resolve(REPO, "app/node_modules/playwright"));
const DIR = HERE;

const VP = { width: 390, height: 844 };
let failures = 0;
function check(label, ok, detail) {
  if (ok) console.log(`PASS  ${label}`);
  else { failures++; console.log(`FAIL  ${label}${detail ? " — " + detail : ""}`); }
}

// ---- color helpers (WCAG) ----
function parseColor(str) {
  const m = String(str).match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/);
  if (!m) return null;
  return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
}
function lum({ r, g, b }) {
  const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contrast(fg, bg) {
  const l1 = lum(fg), l2 = lum(bg);
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

const browser = await chromium.launch();

const CASES = [
  { file: "01-inline-composer.html", hash: "", label: "01 base" },
  { file: "01-inline-composer.html", hash: "#compose", label: "01 compose" },
  { file: "02-sheet-composer.html", hash: "", label: "02 base" },
  { file: "02-sheet-composer.html", hash: "#open", label: "02 open" },
  { file: "03-template-ready.html", hash: "", label: "03 classic" },
  { file: "03-template-ready.html", hash: "#penalty", label: "03 penalty" },
  { file: "03-template-ready.html", hash: "#custom", label: "03 custom" },
  { file: "04-consolidated.html", hash: "", label: "04 base" },
  { file: "04-consolidated.html", hash: "#custom", label: "04 custom" },
  { file: "04-consolidated.html", hash: "#open", label: "04 open" },
];

for (const c of CASES) {
  const page = await browser.newPage({ viewport: VP });
  await page.goto(`file://${DIR}/${c.file}${c.hash}`);
  await page.waitForTimeout(120);
  const L = c.label;

  // 1. Horizontal overflow.
  const of = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth, inner: window.innerWidth,
  }));
  check(`${L}: no horizontal overflow`, of.scroll <= of.inner, `scrollWidth ${of.scroll} > ${of.inner}`);

  // 2. Tap targets >= 48 (visible interactive only).
  const taps = await page.evaluate(() => {
    const els = [...document.querySelectorAll("button, input, .swatch")];
    return els.filter((el) => el.getClientRects().length > 0).map((el) => ({
      tag: el.tagName.toLowerCase(), cls: el.className.toString().split(" ")[0],
      h: Math.round(el.getBoundingClientRect().height),
    }));
  });
  const small = taps.filter((t) => t.h < 48);
  check(`${L}: all interactive targets >= 48px`, small.length === 0,
    small.map((s) => `${s.tag}.${s.cls}=${s.h}px`).join(", "));

  // 3. Text clipping in ellipsis/overflow-hidden containers.
  const clips = await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll(".pname, .qbtn, .seg-btn, .tpl, .chip, .btn, .sum-v, .field-label, .add-prompt, .hint")) {
      if (el.getClientRects().length === 0) continue;
      const cs = getComputedStyle(el);
      const overflowX = cs.overflowX === "hidden" || cs.textOverflow === "ellipsis";
      if (overflowX && el.scrollWidth > el.clientWidth + 1) {
        out.push(`${el.className.toString().split(" ")[0]}:"${el.textContent.trim().slice(0, 14)}" needs ${el.scrollWidth} has ${el.clientWidth}`);
      }
    }
    return out;
  });
  check(`${L}: no clipped text`, clips.length === 0, clips.join("; "));

  // 4. Contrast on meaningful visible text.
  const contrastFails = await page.evaluate(() => {
    const parse = (s) => { const m = String(s).match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/); return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] } : null; };
    const lum = (c) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
    const effBg = (el) => {
      let n = el;
      while (n && n !== document.documentElement) {
        const bg = parse(getComputedStyle(n).backgroundColor);
        if (bg && bg.a > 0.5) return bg;
        n = n.parentElement;
      }
      return { r: 0xee, g: 0xf6, b: 0xfc, a: 1 }; // --color-bg
    };
    const fails = [];
    const sels = ".field-label, .sublabel, .hint, .chip, .seg-btn, .tpl, .pname, .pscore, .qbtn, .sum-k, .sum-v, .btn, .back, .add-prompt, .empty, .sheet-title, #start";
    for (const el of document.querySelectorAll(sels)) {
      if (el.getClientRects().length === 0) continue;
      const text = (el.childNodes[0] && el.childNodes[0].nodeType === 3 ? el.childNodes[0].textContent : el.textContent).trim();
      if (!text) continue;
      const cs = getComputedStyle(el);
      const fg = parse(cs.color); if (!fg) continue;
      const bg = effBg(el);
      const ratio = (() => { const l1 = lum(fg), l2 = lum(bg); const [h, l] = l1 >= l2 ? [l1, l2] : [l2, l1]; return (h + 0.05) / (l + 0.05); })();
      const px = parseFloat(cs.fontSize); const bold = parseInt(cs.fontWeight, 10) >= 700;
      const large = px >= 24 || (px >= 18.66 && bold);
      const min = large ? 3.0 : 4.5;
      if (ratio < min) fails.push(`"${text.slice(0, 14)}" ${ratio.toFixed(2)}:1 (need ${min}) [${px}px${bold ? " bold" : ""}]`);
    }
    return fails;
  });
  check(`${L}: text contrast passes`, contrastFails.length === 0, contrastFails.join("; "));

  // 5. Star fill token (if a star is present).
  const starFill = await page.evaluate(() => {
    const p = document.querySelector(".star-badge path");
    return p ? getComputedStyle(p).fill : "none";
  });
  if (starFill !== "none") {
    check(`${L}: leader star fill == #ffd43b`, starFill === "rgb(255, 212, 59)", starFill);
  }

  await page.close();
}

// ---------- Behavior tests ----------
async function newPage(file, hash = "") {
  const page = await browser.newPage({ viewport: VP });
  await page.goto(`file://${DIR}/${file}${hash}`);
  await page.waitForTimeout(120);
  return page;
}
const starOwner = (page) => page.evaluate(() => {
  const rows = [...document.querySelectorAll(".prow")];
  const i = rows.findIndex((r) => r.querySelector(".star-badge"));
  return i === -1 ? null : rows[i].querySelector(".pname").textContent;
});

// 01: leader toggle moves the star (highest->Alice, lowest->Dev, off->none).
{
  const page = await newPage("01-inline-composer.html");
  check("01: default star on Alice (highest)", (await starOwner(page)) === "Alice");
  await page.click('.seg-btn[data-rule="low"]');
  check("01: 'Lowest' moves star to Dev", (await starOwner(page)) === "Dev");
  await page.click('.seg-btn[data-rule="off"]');
  check("01: 'Off' removes the star", (await starOwner(page)) === null);
  await page.close();
}

// 01: composer expand (#compose) + add-player wiring.
{
  const page = await newPage("01-inline-composer.html", "#compose");
  const expanded = await page.evaluate(() => ({
    composerVisible: !document.getElementById("composer").hidden,
    collapsed: document.getElementById("add-card").classList.contains("collapsed"),
    selColor: document.querySelector(".swatch.sel")?.dataset.color,
  }));
  check("01 #compose: composer expands in place", expanded.composerVisible && !expanded.collapsed);
  check("01 #compose: default swatch = first unused (all 4 used -> red)", expanded.selColor === "red", String(expanded.selColor));
  await page.fill("#player-name", "Eli");
  await page.click("#composer-add");
  const added = await page.evaluate(() => {
    const rows = [...document.querySelectorAll(".pname")].map((n) => n.textContent);
    return { count: rows.length, last: rows[rows.length - 1], stillOpen: !document.getElementById("composer").hidden };
  });
  check("01: Add appends a player row", added.count === 5 && added.last === "Eli", JSON.stringify(added));
  check("01: composer stays open after Add", added.stillOpen);
  await page.click("#composer-done");
  const closed = await page.evaluate(() => document.getElementById("composer").hidden);
  check("01: Done collapses the composer", closed === true);
  await page.close();
}

// 02: sheet opens on #open, closes on Cancel, add appends.
{
  const page = await newPage("02-sheet-composer.html", "#open");
  const open = await page.evaluate(() => ({
    open: document.getElementById("sheet").classList.contains("open"),
    scrim: document.getElementById("scrim").classList.contains("show"),
    selColor: document.querySelector(".swatch.sel")?.dataset.color,
  }));
  check("02 #open: sheet + scrim visible", open.open && open.scrim);
  check("02 #open: default swatch = red (all used)", open.selColor === "red", String(open.selColor));
  await page.fill("#player-name", "Eli");
  await page.click("#sheet-add");
  await page.waitForTimeout(60);
  const after = await page.evaluate(() => ({
    count: document.querySelectorAll(".prow").length,
    last: [...document.querySelectorAll(".pname")].pop().textContent,
    sheetOpen: document.getElementById("sheet").classList.contains("open"),
  }));
  check("02: Add appends a player row + closes sheet", after.count === 5 && after.last === "Eli" && !after.sheetOpen, JSON.stringify(after));
  await page.close();
}

// 02: leader toggle moves the star.
{
  const page = await newPage("02-sheet-composer.html");
  await page.click('.seg-btn[data-rule="low"]');
  check("02: 'Lowest' moves star to Dev", (await starOwner(page)) === "Dev");
  await page.click('.seg-btn[data-rule="off"]');
  check("02: 'Off' removes the star", (await starOwner(page)) === null);
  await page.close();
}

// 03: template chips switch the scoring summary; leader seg works in Custom.
{
  const page = await newPage("03-template-ready.html");
  let s = await page.evaluate(() => ({
    summaryVisible: !document.getElementById("scoring-summary").hidden,
    manualHidden: document.getElementById("scoring-manual").hidden,
    chips: [...document.querySelectorAll("#sum-chips .mini-chip")].map((c) => c.textContent),
  }));
  check("03 classic: summary visible, manual hidden", s.summaryVisible && s.manualHidden);
  check("03 classic: chips = +1 +5 +10", s.chips.join(" ") === "+1 +5 +10", s.chips.join(" "));
  check("03 classic: star on Alice", (await starOwner(page)) === "Alice");

  await page.click('.tpl[data-tpl="penalty"]');
  s = await page.evaluate(() => [...document.querySelectorAll("#sum-chips .mini-chip")].map((c) => c.textContent));
  check("03 penalty: chips = +1 -5", s.join(" ") === "+1 -5", s.join(" "));

  await page.click('.tpl[data-tpl="custom"]');
  s = await page.evaluate(() => ({
    summaryHidden: document.getElementById("scoring-summary").hidden,
    manualVisible: !document.getElementById("scoring-manual").hidden,
    segVisible: document.querySelectorAll("#leader-seg .seg-btn").length,
  }));
  check("03 custom: manual controls revealed", s.summaryHidden && s.manualVisible && s.segVisible === 3);
  await page.click('.seg-btn[data-rule="low"]');
  check("03 custom: 'Lowest' moves star to Dev", (await starOwner(page)) === "Dev");
  await page.close();
}

// 03: hash states select the right template on load.
{
  for (const [hash, tpl] of [["#penalty", "penalty"], ["#custom", "custom"]]) {
    const page = await newPage("03-template-ready.html", hash);
    const sel = await page.evaluate(() => document.querySelector(".tpl.sel")?.dataset.tpl);
    check(`03 ${hash}: selects ${tpl} on load`, sel === tpl, String(sel));
    await page.close();
  }
}

// 04: consolidated — Classic default, Custom manual controls, "+" card at the
// END of the roster, leader toggle inside Custom, sheet mechanics (02's flow).
{
  const page = await newPage("04-consolidated.html");
  let s = await page.evaluate(() => ({
    tplSel: document.querySelector(".tpl.sel")?.dataset.tpl,
    summaryVisible: !document.getElementById("scoring-summary").hidden,
    manualHidden: document.getElementById("scoring-manual").hidden,
    chips: [...document.querySelectorAll("#sum-chips .mini-chip")].map((c) => c.textContent),
  }));
  check("04 base: Classic selected by default", s.tplSel === "classic", String(s.tplSel));
  check("04 base: summary visible, manual controls hidden", s.summaryVisible && s.manualHidden);
  check("04 base: summary chips = +1 +5 +10", s.chips.join(" ") === "+1 +5 +10", s.chips.join(" "));
  check("04 base: star on Alice under Classic", (await starOwner(page)) === "Alice");

  const order = await page.evaluate(() => {
    const rows = [...document.querySelectorAll(".prow")];
    const add = document.getElementById("add-card");
    const start = document.getElementById("start");
    const last = rows[rows.length - 1];
    return {
      rowsBeforeAdd: rows.filter((r) => r.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).length,
      startAfterAdd: !!(add.compareDocumentPosition(start) & Node.DOCUMENT_POSITION_FOLLOWING),
      gap: Math.round(add.getBoundingClientRect().top - last.getBoundingClientRect().bottom),
    };
  });
  check("04 base: '+' card positioned AFTER the last roster row", order.rowsBeforeAdd === 4, `roster rows before '+': ${order.rowsBeforeAdd}`);
  check("04 base: '+' card before Start game", order.startAfterAdd);
  check("04 base: ≥12px clear space above '+' card", order.gap >= 12, `gap ${order.gap}px`);

  await page.click('.tpl[data-tpl="custom"]');
  s = await page.evaluate(() => ({
    summaryHidden: document.getElementById("scoring-summary").hidden,
    manualVisible: !document.getElementById("scoring-manual").hidden,
    segBtns: document.querySelectorAll("#leader-seg .seg-btn").length,
    chips: document.querySelectorAll("#scoring-manual .chip").length,
    hint: !!document.getElementById("leader-hint"),
  }));
  check("04 custom: manual controls revealed", s.summaryHidden && s.manualVisible && s.segBtns === 3 && s.chips === 3 && s.hint);
  check("04 custom: star still on Alice (Highest)", (await starOwner(page)) === "Alice");
  await page.click('.seg-btn[data-rule="low"]');
  check("04 custom: 'Lowest' moves star to Dev", (await starOwner(page)) === "Dev");
  await page.click('.seg-btn[data-rule="off"]');
  check("04 custom: 'Off' removes star", (await starOwner(page)) === null);
  await page.click('.seg-btn[data-rule="high"]');
  check("04 custom: 'Highest' back to Alice", (await starOwner(page)) === "Alice");

  const toggled = await page.evaluate(() => {
    const chip = document.querySelector("#scoring-manual .chip");
    const before = chip.classList.contains("sel");
    chip.click();
    const after = chip.classList.contains("sel");
    chip.click();
    return { before, after, restored: chip.classList.contains("sel") };
  });
  check("04 custom: quick-pick chips toggle", toggled.before && !toggled.after && toggled.restored);

  // Add-row: custom values (e.g. -5 or 20) join the chip set.
  const addrow = await page.evaluate(() => {
    const input = document.getElementById("pick-input");
    const btn = document.getElementById("pick-add");
    const ri = input.getBoundingClientRect(), rb = btn.getBoundingClientRect();
    return {
      present: !!input && !!btn,
      inputH: ri.height, btnH: rb.height,
      placeholder: input.placeholder,
    };
  });
  check("04 custom: add-row present, targets ≥48px", addrow.present && addrow.inputH >= 48 && addrow.btnH >= 48, JSON.stringify(addrow));

  await page.fill("#pick-input", "abc");
  await page.click("#pick-add");
  let cue = await page.evaluate(() => ({
    shown: !document.getElementById("pick-cue").hidden,
    chips: document.querySelectorAll("#pick-chips .chip").length,
  }));
  check("04 custom: invalid value → cue shown, no chip", cue.shown && cue.chips === 3, JSON.stringify(cue));

  await page.fill("#pick-input", "0");
  await page.click("#pick-add");
  cue = await page.evaluate(() => ({
    shown: !document.getElementById("pick-cue").hidden,
    chips: document.querySelectorAll("#pick-chips .chip").length,
  }));
  check("04 custom: '0' rejected, cue stays, no chip", cue.shown && cue.chips === 3, JSON.stringify(cue));

  await page.fill("#pick-input", "-5");
  await page.click("#pick-add");
  const neg = await page.evaluate(() => {
    const chips = [...document.querySelectorAll("#pick-chips .chip")];
    const last = chips[chips.length - 1];
    return {
      count: chips.length, label: last.textContent,
      sel: last.classList.contains("sel"), neg: last.classList.contains("neg"),
      bg: getComputedStyle(last).backgroundColor,
      cueHidden: document.getElementById("pick-cue").hidden,
      inputCleared: document.getElementById("pick-input").value === "",
    };
  });
  check("04 custom: '-5' adds selected danger chip", neg.count === 4 && neg.label === "-5" && neg.sel && neg.neg && neg.bg === "rgb(224, 49, 49)", JSON.stringify(neg));
  check("04 custom: valid add clears cue + input", neg.cueHidden && neg.inputCleared);

  await page.fill("#pick-input", "+5");
  await page.click("#pick-add");
  const dupCount = await page.evaluate(() => document.querySelectorAll("#pick-chips .chip").length);
  check("04 custom: duplicate value is a silent no-op", dupCount === 4, `chips: ${dupCount}`);

  await page.fill("#pick-input", "20");
  await page.click("#pick-add");
  const pos = await page.evaluate(() => {
    const chips = [...document.querySelectorAll("#pick-chips .chip")];
    const last = chips[chips.length - 1];
    return { count: chips.length, label: last.textContent, bg: getComputedStyle(last).backgroundColor };
  });
  check("04 custom: '20' adds accent chip", pos.count === 5 && pos.label === "+20" && pos.bg === "rgb(24, 100, 171)", JSON.stringify(pos));

  // Dynamically added chips are toggleable too (delegated handler).
  const addedToggle = await page.evaluate(() => {
    const chip = [...document.querySelectorAll("#pick-chips .chip")].find((c) => c.dataset.value === "20");
    const before = chip.classList.contains("sel");
    chip.click();
    const after = chip.classList.contains("sel");
    chip.click();
    return { before, after, restored: chip.classList.contains("sel") };
  });
  check("04 custom: added chip toggles", addedToggle.before && !addedToggle.after && addedToggle.restored);

  await page.click('.tpl[data-tpl="classic"]');
  s = await page.evaluate(() => ({
    summaryVisible: !document.getElementById("scoring-summary").hidden,
    manualHidden: document.getElementById("scoring-manual").hidden,
  }));
  check("04: switching back to Classic restores summary", s.summaryVisible && s.manualHidden);
  await page.close();
}

// 04: #custom hash preselects Custom on load.
{
  const page = await newPage("04-consolidated.html", "#custom");
  const sel = await page.evaluate(() => document.querySelector(".tpl.sel")?.dataset.tpl);
  check("04 #custom: selects Custom on load", sel === "custom", String(sel));
  const manualVisible = await page.evaluate(() => !document.getElementById("scoring-manual").hidden);
  check("04 #custom: manual controls visible on load", manualVisible);
  await page.close();
}

// 04: #open renders the sheet open over the scrim; add appends above the '+' card.
{
  const page = await newPage("04-consolidated.html", "#open");
  const open = await page.evaluate(() => ({
    open: document.getElementById("sheet").classList.contains("open"),
    scrim: document.getElementById("scrim").classList.contains("show"),
    selColor: document.querySelector(".swatch.sel")?.dataset.color,
  }));
  check("04 #open: sheet + scrim visible", open.open && open.scrim);
  check("04 #open: default swatch = red (all 4 used)", open.selColor === "red", String(open.selColor));
  await page.fill("#player-name", "Eli");
  await page.click("#sheet-add");
  await page.waitForTimeout(60);
  const after = await page.evaluate(() => {
    const rows = [...document.querySelectorAll(".prow")];
    const add = document.getElementById("add-card");
    const last = rows[rows.length - 1];
    return {
      count: rows.length,
      last: last.querySelector(".pname").textContent,
      score: last.querySelector(".pscore").textContent,
      sheetOpen: document.getElementById("sheet").classList.contains("open"),
      addedBeforePlus: !!(last.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING),
    };
  });
  check("04: Add appends player (score 0) + closes sheet", after.count === 5 && after.last === "Eli" && after.score === "0" && !after.sheetOpen, JSON.stringify(after));
  check("04: new player still lands ABOVE the '+' card", after.addedBeforePlus);
  await page.close();
}

await browser.close();
console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);