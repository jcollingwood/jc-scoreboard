// Programmatic layout + behavior checks for the history-player-filter
// exploration. The reviewing model has no vision, so this substitutes for
// eyeballing PNGs (same harness pattern as game-config/check-layout.mjs).
//
// Run (resolves playwright from app/node_modules, no copy needed):
//   node docs/design/explore/history-player-filter/check-layout.mjs
//
// Checks:
//   1. no horizontal overflow at 390x844
//   2. every visible interactive target >= 48px tall (D-6)
//   3. no text clipping in ellipsis/overflow-hidden containers
//   4. WCAG contrast on meaningful text (>=4.5 normal, >=3.0 large)
//   5. behavior: default = no selection = full timeline (14 events incl. an
//      undo + a correct); chip toggles filter; running totals match the mock
//      replay math (notes.md table); clear restores; 02 sheet draft/apply/
//      cancel semantics + badge; 03 summary strip appears with replay totals;
//      04 combined: active-filter strip appears only when committed (order,
//      tap-to-remove, Clear-all), sheet seeds draft from committed, draft
//      edits stay draft until Apply, scrim cancels, combined hooks, and the
//      timeline displays NEWEST-FIRST (descending seq — post-approval user
//      decision; running-total checks compare in chronological seq order).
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

const browser = await chromium.launch();

// ---------- Layout / a11y sweep ----------
const CASES = [
  { file: "01-inline-chips.html", q: "", label: "01 default" },
  { file: "01-inline-chips.html", q: "?f=alice,bob", label: "01 filtered" },
  { file: "02-sheet-filter.html", q: "", label: "02 default" },
  { file: "02-sheet-filter.html", q: "#open", label: "02 open" },
  { file: "02-sheet-filter.html", q: "?f=alice,cara", label: "02 filtered" },
  { file: "03-focus-summary.html", q: "", label: "03 default" },
  { file: "03-focus-summary.html", q: "?f=alice,dev", label: "03 filtered" },
  { file: "04-combined.html", q: "", label: "04 default" },
  { file: "04-combined.html", q: "#open", label: "04 open" },
  { file: "04-combined.html", q: "?f=alice,bob", label: "04 filtered" },
  { file: "04-combined.html", q: "?f=alice,bob,cara,dev", label: "04 all-4 wrap" },
];

for (const c of CASES) {
  const page = await browser.newPage({ viewport: VP });
  await page.goto(`file://${DIR}/${c.file}${c.q}`);
  await page.waitForTimeout(150);
  const L = c.label;

  // 1. Horizontal overflow.
  const of = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth, inner: window.innerWidth,
  }));
  check(`${L}: no horizontal overflow`, of.scroll <= of.inner, `scrollWidth ${of.scroll} > ${of.inner}`);

  // 2. Tap targets >= 48 (visible interactive only; badge/.soon are spans).
  const taps = await page.evaluate(() => {
    const els = [...document.querySelectorAll("button, input")];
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
    for (const el of document.querySelectorAll(".chip, .btn, .player-name, .sum-name, .filter-btn, .hint, .clear, .sheet-title, .sum-total")) {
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
    const sels = ".chip, .btn, .back, .player-name, .history-kind, .hint, .sum-name, .sum-total, .filter-btn, .badge, .clear, .soon, .sheet-title";
    for (const el of document.querySelectorAll(sels)) {
      if (el.getClientRects().length === 0) continue;
      const text = el.textContent.trim();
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

  await page.close();
}

// ---------- Behavior tests ----------
async function newPage(file, q = "") {
  const page = await browser.newPage({ viewport: VP });
  await page.goto(`file://${DIR}/${file}${q}`);
  await page.waitForTimeout(150);
  return page;
}
const timeline = (page) => page.evaluate(() =>
  [...document.querySelectorAll("#events li")].map((li) => ({
    player: li.dataset.player,
    seq: Number(li.dataset.seq),
    total: li.querySelector(".list-item-meta").textContent.replace("total ", ""),
    kind: li.querySelector(".history-kind").textContent.toLowerCase(),
  }))
);
const hint = (page) => page.evaluate(() => document.getElementById("hint").textContent);

// Expected mock math (notes.md table): alice 5→10→20→15; bob 5→10→20;
// cara 10→5→10→15; dev 5→0→5.
const EXPECT = {
  alice: ["5", "10", "20", "15"],
  bob: ["5", "10", "20"],
  cara: ["10", "5", "10", "15"],
  dev: ["5", "0", "5"],
};

// 01: default = no selection = full timeline.
{
  const page = await newPage("01-inline-chips.html");
  const tl = await timeline(page);
  check("01: default shows all 14 events", tl.length === 14, `got ${tl.length}`);
  check("01: default includes an undo and a correct",
    tl.some((e) => e.kind === "undo") && tl.some((e) => e.kind === "correct"));
  check("01: default hint = '4 players · 14 events'", (await hint(page)) === "4 players · 14 events", await hint(page));
  const clearHidden = await page.evaluate(() => document.getElementById("clear").hidden);
  check("01: default Clear is hidden", clearHidden);
  const noSel = await page.evaluate(() => [...document.querySelectorAll(".chip")].every((c) => !c.classList.contains("sel")));
  check("01: default has no selected chips", noSel);

  // Tap Alice → 4 events, running totals 5/10/20/15.
  await page.click('.chip[data-player="alice"]');
  let tl2 = await timeline(page);
  check("01: Alice filter → 4 events", tl2.length === 4, `got ${tl2.length}`);
  check("01: Alice running totals = 5,10,20,15",
    tl2.map((e) => e.total).join(",") === "5,10,20,15", tl2.map((e) => e.total).join(","));
  check("01: Alice filter hint = '1 player · 4 events'", (await hint(page)) === "1 player · 4 events", await hint(page));
  const chipState = await page.evaluate(() => {
    const c = document.querySelector('.chip[data-player="alice"]');
    return { sel: c.classList.contains("sel"), pressed: c.getAttribute("aria-pressed"), check: !!c.querySelector(".check") };
  });
  check("01: selected chip = .sel + aria-pressed + ✓", chipState.sel && chipState.pressed === "true" && chipState.check);
  const clearShown = await page.evaluate(() => !document.getElementById("clear").hidden);
  check("01: Clear appears while filtered", clearShown);

  // Add Bob → 7 events (alice 4 + bob 3), interleaved by seq.
  await page.click('.chip[data-player="bob"]');
  tl2 = await timeline(page);
  check("01: Alice+Bob → 7 events", tl2.length === 7, `got ${tl2.length}`);
  check("01: Alice+Bob seqs ascending", tl2.every((e, i) => i === 0 || tl2[i - 1].seq < e.seq));
  check("01: Alice+Bob hint = '2 players · 7 events'", (await hint(page)) === "2 players · 7 events", await hint(page));

  // Clear → back to full.
  await page.click("#clear");
  tl2 = await timeline(page);
  check("01: Clear restores 14 events + hides itself",
    tl2.length === 14 && await page.evaluate(() => document.getElementById("clear").hidden));
  await page.close();
}

// 01: ?f= hook preselects.
{
  const page = await newPage("01-inline-chips.html", "?f=alice,bob");
  const tl = await timeline(page);
  check("01 ?f=alice,bob: loads with 7 filtered events", tl.length === 7, `got ${tl.length}`);
  await page.close();
}

// 01: Cara and Dev filtered totals (undo/correct math stays honest).
for (const [id, exp] of [["cara", EXPECT.cara], ["dev", EXPECT.dev], ["bob", EXPECT.bob]]) {
  const page = await newPage("01-inline-chips.html", `?f=${id}`);
  const tl = await timeline(page);
  check(`01 ?f=${id}: totals = ${exp.join(",")}`, tl.map((e) => e.total).join(",") === exp.join(","), tl.map((e) => e.total).join(","));
  await page.close();
}

// 02: default → Filter pill opens sheet; draft → Apply commits; badge appears.
{
  const page = await newPage("02-sheet-filter.html");
  let s = await page.evaluate(() => ({
    badgeHidden: document.getElementById("badge").hidden,
    cards: document.querySelectorAll("#events li").length,
  }));
  check("02: default = 14 events, badge hidden", s.cards === 14 && s.badgeHidden, JSON.stringify(s));

  await page.click("#filter-btn");
  await page.waitForTimeout(300);
  s = await page.evaluate(() => ({
    open: document.getElementById("sheet").classList.contains("open"),
    scrim: document.getElementById("scrim").classList.contains("show"),
    expanded: document.getElementById("filter-btn").getAttribute("aria-expanded"),
    soonGroup: !!document.querySelector(".chip.soon"),
    groups: document.querySelectorAll(".sheet .group").length,
  }));
  check("02: sheet opens over scrim (aria-expanded=true)", s.open && s.scrim && s.expanded === "true");
  check("02: sheet has Players group + reserved Round group", s.groups === 2 && s.soonGroup);

  await page.click('#chips .chip[data-player="alice"]');
  await page.click('#chips .chip[data-player="cara"]');
  check("02: draft hint reflects selection ('2 players · 8 events')", (await hint(page)) === "2 players · 8 events", await hint(page));

  await page.click("#apply");
  await page.waitForTimeout(300);
  const tl = await timeline(page);
  s = await page.evaluate(() => ({
    open: document.getElementById("sheet").classList.contains("open"),
    badgeHidden: document.getElementById("badge").hidden,
    badge: document.getElementById("badge").textContent,
  }));
  check("02: Apply commits Alice+Cara (8 events, correct totals)",
    tl.length === 8 &&
    tl.filter((e) => e.player === "alice").map((e) => e.total).join(",") === "5,10,20,15" &&
    tl.filter((e) => e.player === "cara").map((e) => e.total).join(",") === "10,5,10,15",
    JSON.stringify(tl.map((e) => `${e.player}:${e.total}`)));
  check("02: Apply closes sheet + badge shows 2", !s.open && !s.badgeHidden && s.badge === "2", JSON.stringify(s));

  // Scrim tap cancels the draft (committed unchanged).
  await page.click("#filter-btn");
  await page.waitForTimeout(300);
  await page.click('#chips .chip[data-player="bob"]'); // draft-only change
  await page.click("#scrim", { position: { x: 195, y: 60 } }); // above the sheet
  await page.waitForTimeout(300);
  s = await page.evaluate(() => ({
    open: document.getElementById("sheet").classList.contains("open"),
    cards: document.querySelectorAll("#events li").length,
    badge: document.getElementById("badge").textContent,
  }));
  check("02: scrim tap cancels draft (timeline + badge unchanged)", !s.open && s.cards === 8 && s.badge === "2", JSON.stringify(s));

  // Re-open: draft resets from committed.
  await page.click("#filter-btn");
  await page.waitForTimeout(300);
  const draftSel = await page.evaluate(() => [...document.querySelectorAll("#chips .chip.sel")].map((c) => c.dataset.player).sort());
  check("02: re-open shows committed selection in draft", draftSel.join(",") === "alice,cara", draftSel.join(","));

  // In-sheet Clear resets the draft; Apply commits empty → badge hides.
  await page.click("#sheet-clear");
  check("02: sheet Clear resets draft hint to '4 players · 14 events'", (await hint(page)) === "4 players · 14 events", await hint(page));
  await page.click("#apply");
  await page.waitForTimeout(300);
  s = await page.evaluate(() => ({
    badgeHidden: document.getElementById("badge").hidden,
    cards: document.querySelectorAll("#events li").length,
  }));
  check("02: Apply with empty draft restores 14 events + hides badge", s.cards === 14 && s.badgeHidden, JSON.stringify(s));
  await page.close();
}

// 02: #open hook + ?f= preselect.
{
  const page = await newPage("02-sheet-filter.html", "#open");
  const open = await page.evaluate(() => ({
    open: document.getElementById("sheet").classList.contains("open"),
    scrim: document.getElementById("scrim").classList.contains("show"),
  }));
  check("02 #open: sheet + scrim visible on load", open.open && open.scrim);
  await page.close();

  const page2 = await newPage("02-sheet-filter.html", "?f=alice,cara");
  const s = await page2.evaluate(() => ({
    badge: document.getElementById("badge").textContent,
    hidden: document.getElementById("badge").hidden,
    cards: document.querySelectorAll("#events li").length,
  }));
  check("02 ?f=alice,cara: badge 2 + 8 events on load", !s.hidden && s.badge === "2" && s.cards === 8, JSON.stringify(s));
  await page2.close();
}

// 03: default hidden strip; selection reveals per-player totals.
{
  const page = await newPage("03-focus-summary.html");
  let s = await page.evaluate(() => ({
    summaryHidden: document.getElementById("summary").hidden,
    cards: document.querySelectorAll("#events li").length,
  }));
  check("03: default = 14 events, summary hidden", s.cards === 14 && s.summaryHidden, JSON.stringify(s));

  await page.click('.chip[data-player="alice"]');
  let items = await page.evaluate(() =>
    [...document.querySelectorAll(".sum-item")].map((i) => ({
      player: i.dataset.player,
      total: i.querySelector(".sum-total").textContent,
    }))
  );
  check("03: selecting Alice shows summary with her total (15)",
    !await page.evaluate(() => document.getElementById("summary").hidden) &&
    items.length === 1 && items[0].player === "alice" && items[0].total === "15",
    JSON.stringify(items));

  await page.click('.chip[data-player="dev"]');
  items = await page.evaluate(() =>
    [...document.querySelectorAll(".sum-item")].map((i) => ({
      player: i.dataset.player,
      total: i.querySelector(".sum-total").textContent,
    }))
  );
  check("03: Alice+Dev summary = 15 / 5 (replay totals)",
    items.map((i) => `${i.player}:${i.total}`).join(",") === "alice:15,dev:5", JSON.stringify(items));
  const tl = await timeline(page);
  check("03: Alice+Dev timeline = 7 events", tl.length === 7, `got ${tl.length}`);

  await page.click("#clear");
  s = await page.evaluate(() => ({
    summaryHidden: document.getElementById("summary").hidden,
    cards: document.querySelectorAll("#events li").length,
  }));
  check("03: Clear hides summary + restores 14 events", s.summaryHidden && s.cards === 14, JSON.stringify(s));
  await page.close();
}

// 03: ?f= hook.
{
  const page = await newPage("03-focus-summary.html", "?f=alice,dev");
  const items = await page.evaluate(() =>
    [...document.querySelectorAll(".sum-item")].map((i) => i.querySelector(".sum-total").textContent)
  );
  check("03 ?f=alice,dev: loads with strip 15 / 5", items.join(",") === "15,5", items.join(","));
  await page.close();
}

// 04: default = clean screen — no strip, badge hidden, full timeline.
{
  const page = await newPage("04-combined.html");
  const s = await page.evaluate(() => ({
    stripHidden: document.getElementById("fstrip").hidden,
    stripChips: document.querySelectorAll("#fstrip .fchip").length,
    badgeHidden: document.getElementById("badge").hidden,
    cards: document.querySelectorAll("#events li").length,
  }));
  check("04: default = 14 events, strip + badge hidden",
    s.cards === 14 && s.stripHidden && s.badgeHidden && s.stripChips === 0, JSON.stringify(s));
  const tlDef = await timeline(page);
  check("04 default: timeline renders newest-first (seq descending)",
    tlDef.length === 14 && tlDef.every((e, i) => i === 0 || tlDef[i - 1].seq > e.seq),
    tlDef.map((e) => e.seq).join(","));
  await page.close();
}

// 04: ?f=alice,bob → strip (2 chips in committed order) + badge 2 + 7 events;
// tapping a strip chip removes that player immediately; last removal hides it.
{
  const page = await newPage("04-combined.html", "?f=alice,bob");
  const s = await page.evaluate(() => ({
    stripHidden: document.getElementById("fstrip").hidden,
    stripAria: document.getElementById("fstrip").getAttribute("aria-label"),
    chips: [...document.querySelectorAll("#fstrip .fchip")].map((c) => c.dataset.player),
    aria: [...document.querySelectorAll("#fstrip .fchip")].map((c) => c.getAttribute("aria-label")),
    hasClear: !!document.getElementById("strip-clear"),
    badge: document.getElementById("badge").textContent,
    badgeHidden: document.getElementById("badge").hidden,
    hint: document.getElementById("strip-hint").textContent,
  }));
  check("04 ?f=alice,bob: strip shows 2 chips in committed order",
    !s.stripHidden && s.chips.join(",") === "alice,bob" && s.hasClear, JSON.stringify(s));
  check("04 ?f=alice,bob: strip labelled + chips have remove aria-labels",
    s.stripAria === "Active player filters" &&
    s.aria.join("|") === "Remove Alice from filter|Remove Bob from filter", JSON.stringify(s));
  check("04 ?f=alice,bob: badge shows 2", !s.badgeHidden && s.badge === "2", JSON.stringify(s));
  check("04 ?f=alice,bob: strip hint = '2 players · 7 events'", s.hint === "2 players · 7 events", s.hint);
  const tl = await timeline(page);
  check("04 ?f=alice,bob: timeline = 7 events", tl.length === 7, `got ${tl.length}`);
  check("04 ?f=alice,bob: timeline renders newest-first (seq descending)",
    tl.every((e, i) => i === 0 || tl[i - 1].seq > e.seq),
    tl.map((e) => e.seq).join(","));
  // Display is newest-first, so compare running totals in chronological
  // (seq-ascending) order — display order must not change the math.
  const bySeq = [...tl].sort((a, b) => a.seq - b.seq);
  check("04 ?f=alice,bob: running totals stay honest",
    bySeq.filter((e) => e.player === "alice").map((e) => e.total).join(",") === "5,10,20,15" &&
    bySeq.filter((e) => e.player === "bob").map((e) => e.total).join(",") === "5,10,20",
    bySeq.map((e) => `${e.player}:${e.total}`).join(" "));

  // Sticker-shadow rule: ≥12px clear space below the shadowed strip chips
  // before the timeline content.
  const gap = await page.evaluate(() => {
    const chip = document.querySelector("#fstrip .fchip").getBoundingClientRect();
    const card = document.querySelector("#events li").getBoundingClientRect();
    return card.top - chip.bottom;
  });
  check("04: ≥12px clear space below shadowed strip chips", gap >= 12, `gap ${gap}px`);

  // Tap Alice's strip chip → removed immediately (no confirmation): bob only.
  await page.click('#fstrip .fchip[data-player="alice"]');
  const s2 = await page.evaluate(() => ({
    chips: [...document.querySelectorAll("#fstrip .fchip")].map((c) => c.dataset.player),
    badge: document.getElementById("badge").textContent,
    cards: document.querySelectorAll("#events li").length,
    hint: document.getElementById("strip-hint").textContent,
  }));
  check("04: tapping Alice's chip removes her (bob remains: 3 events, badge 1)",
    s2.chips.join(",") === "bob" && s2.badge === "1" && s2.cards === 3 &&
    s2.hint === "1 player · 3 events", JSON.stringify(s2));
  const tl2 = await timeline(page);
  const bobTotals = [...tl2].sort((a, b) => a.seq - b.seq).map((e) => e.total);
  check("04: after removal Bob totals = 5,10,20 (chronological)",
    bobTotals.join(",") === "5,10,20", bobTotals.join(","));

  // Remove the last player → strip hides, badge hides, space reclaimed.
  await page.click('#fstrip .fchip[data-player="bob"]');
  const s3 = await page.evaluate(() => ({
    stripHidden: document.getElementById("fstrip").hidden,
    badgeHidden: document.getElementById("badge").hidden,
    cards: document.querySelectorAll("#events li").length,
  }));
  check("04: removing last player hides strip + badge, 14 events return",
    s3.stripHidden && s3.badgeHidden && s3.cards === 14, JSON.stringify(s3));
  await page.close();
}

// 04: strip Clear button removes ALL committed players at once.
{
  const page = await newPage("04-combined.html", "?f=alice,bob,cara");
  await page.click("#strip-clear");
  const s = await page.evaluate(() => ({
    stripHidden: document.getElementById("fstrip").hidden,
    badgeHidden: document.getElementById("badge").hidden,
    cards: document.querySelectorAll("#events li").length,
  }));
  check("04: Clear button removes all filters (strip hidden, badge hidden, 14 events)",
    s.stripHidden && s.badgeHidden && s.cards === 14, JSON.stringify(s));
  await page.close();
}

// 04: sheet seeds draft from committed; draft edits stay draft until Apply;
// scrim cancels.
{
  const page = await newPage("04-combined.html", "?f=alice,bob");
  await page.click("#filter-btn");
  await page.waitForTimeout(300);
  const draftSel = await page.evaluate(() =>
    [...document.querySelectorAll("#chips .chip.sel")].map((c) => c.dataset.player).sort());
  check("04: sheet opens seeded from committed (alice+bob)", draftSel.join(",") === "alice,bob", draftSel.join(","));
  check("04: sheet hint reflects draft ('2 players · 7 events')", (await hint(page)) === "2 players · 7 events", await hint(page));

  // Draft-only toggle: committed (timeline + badge + strip) must not move.
  await page.click('#chips .chip[data-player="cara"]');
  const mid = await page.evaluate(() => ({
    cards: document.querySelectorAll("#events li").length,
    badge: document.getElementById("badge").textContent,
    stripChips: [...document.querySelectorAll("#fstrip .fchip")].map((c) => c.dataset.player),
  }));
  check("04: draft toggle doesn't touch committed (7 events, badge 2, strip unchanged)",
    mid.cards === 7 && mid.badge === "2" && mid.stripChips.join(",") === "alice,bob", JSON.stringify(mid));

  // Apply commits the draft → strip/badge/timeline follow.
  await page.click("#apply");
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => ({
    cards: document.querySelectorAll("#events li").length,
    badge: document.getElementById("badge").textContent,
    stripChips: [...document.querySelectorAll("#fstrip .fchip")].map((c) => c.dataset.player),
    stripHint: document.getElementById("strip-hint").textContent,
  }));
  check("04: Apply commits alice+bob+cara (11 events, badge 3, strip 3 chips)",
    after.cards === 11 && after.badge === "3" &&
    after.stripChips.join(",") === "alice,bob,cara" &&
    after.stripHint === "3 players · 11 events", JSON.stringify(after));

  // Scrim tap cancels the draft (committed unchanged).
  await page.click("#filter-btn");
  await page.waitForTimeout(300);
  await page.click('#chips .chip[data-player="dev"]'); // draft-only change
  await page.click("#scrim", { position: { x: 195, y: 60 } }); // above the sheet
  await page.waitForTimeout(300);
  const s = await page.evaluate(() => ({
    open: document.getElementById("sheet").classList.contains("open"),
    cards: document.querySelectorAll("#events li").length,
    badge: document.getElementById("badge").textContent,
  }));
  check("04: scrim tap cancels draft (committed unchanged)", !s.open && s.cards === 11 && s.badge === "3", JSON.stringify(s));
  await page.close();
}

// 04: combined hooks — #open + ?f= together.
{
  const page = await newPage("04-combined.html", "?f=alice,bob#open");
  const s = await page.evaluate(() => ({
    open: document.getElementById("sheet").classList.contains("open"),
    scrim: document.getElementById("scrim").classList.contains("show"),
    stripHidden: document.getElementById("fstrip").hidden,
    stripChips: document.querySelectorAll("#fstrip .fchip").length,
    badge: document.getElementById("badge").textContent,
    cards: document.querySelectorAll("#events li").length,
  }));
  check("04 combined hooks (#open + ?f=alice,bob): sheet open AND strip/badge/timeline filtered",
    s.open && s.scrim && !s.stripHidden && s.stripChips === 2 && s.badge === "2" && s.cards === 7,
    JSON.stringify(s));
  await page.close();
}

await browser.close();
console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);