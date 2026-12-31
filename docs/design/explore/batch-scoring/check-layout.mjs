// batch-scoring layout/behavior harness.
// Run: cd app && node ../docs/design/explore/batch-scoring/check-layout.mjs
// (needs playwright from app/node_modules; file:// URLs; also writes PNGs to shots/).
// Headline constraints: the scoring sheet must NEVER scroll at 390x844 or 844x390
// (01's tally region / 02's strip may scroll INTERNALLY — the sheet itself may not),
// plus: tap targets, the batch-draft flow (chips + stepper + dial accumulate; ONE
// submit commits + toasts), removable actions, D-26 clamp, and the hash hooks.
// playwright resolves from the CWD's node_modules (run from app/), not the script's dir.
import { createRequire } from 'module';
import { mkdirSync } from 'fs';
const { chromium } = createRequire(process.cwd() + '/')(  'playwright');

const base = 'file:///home/joel/workspaces/jc-scoreboard/docs/design/explore/batch-scoring';
const shotsDir = new URL('./shots/', import.meta.url).pathname;
mkdirSync(shotsDir, { recursive: true });

const results = [];
const ok = (name, cond, detail = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);

const browser = await chromium.launch();

const PORTRAIT = { width: 390, height: 844 };
const LANDSCAPE = { width: 844, height: 390 };

async function newPage(file, viewport) {
  const page = await browser.newPage({ viewport });
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`${base}/${file}`);
  await page.waitForTimeout(300);
  return { page, errs };
}

const HELPERS = `
  window.__vis = function (el) {
    var cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    var p = el;
    while (p && p !== document.body) {
      var pcs = getComputedStyle(p);
      if (pcs.display === 'none' || pcs.visibility === 'hidden' || pcs.opacity === '0') return false;
      p = p.parentElement;
    }
    return true;
  };
`;

/** Core per-page checks: no vertical/horizontal overflow, tap targets. */
async function core(page, label, vp) {
  await page.evaluate(HELPERS);

  const overflow = await page.evaluate((W) => {
    const out = [];
    // headline: the sheet must not scroll (inner tally/strip regions may)
    const sheet = document.querySelector('.sheet');
    if (sheet && window.__vis(sheet) && sheet.scrollHeight > sheet.clientHeight + 1)
      out.push(`sheet scrolls: ${sheet.scrollHeight} > ${sheet.clientHeight}`);
    const phone = document.querySelector('.phone');
    if (phone.scrollHeight > phone.clientHeight + 1) out.push(`phone scrolls: ${phone.scrollHeight} > ${phone.clientHeight}`);
    document.querySelectorAll('button, input, svg, .toast').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || !window.__vis(el)) return;
      if (r.left < -0.5 || r.right > W + 0.5) out.push(`h-overflow: ${el.className || el.tagName} [${r.left.toFixed(1)},${r.right.toFixed(1)}]`);
    });
    return out;
  }, vp.width);
  ok(`${label}: no vertical/horizontal overflow`, overflow.length === 0, overflow.join('; '));

  const taps = await page.evaluate(() => {
    const bad = [];
    document.querySelectorAll('button, input').forEach((el) => {
      if (!window.__vis(el)) return;
      const r = el.getBoundingClientRect();
      if (r.height < 47.5 || r.width < 43.5) bad.push(`${(el.className || el.tagName).toString().split(' ')[0]} ${r.width.toFixed(0)}x${r.height.toFixed(0)}`);
    });
    document.querySelectorAll('svg[role="slider"]').forEach((el) => {
      if (!window.__vis(el)) return;
      const r = el.getBoundingClientRect();
      if (r.height < 47.5 || r.width < 43.5) bad.push(`dial ${r.width.toFixed(0)}x${r.height.toFixed(0)}`);
    });
    return bad;
  });
  ok(`${label}: controls >=48h/>=44w`, taps.length === 0, taps.join('; '));
}

async function shoot(page, name) {
  await page.screenshot({ path: shotsDir + name + '.png' });
}

/** Drag-tap the dial ring at value v (same geometry as the prototypes). */
async function dragDial(page, v) {
  const r = await page.evaluate(() => {
    const b = document.getElementById('dial').getBoundingClientRect();
    return { left: b.left, top: b.top, scale: b.width / 240 };
  });
  const th = (-135 + 2.7 * v) * Math.PI / 180;
  const x = r.left + (120 + 92 * Math.sin(th)) * r.scale;
  const y = r.top + (120 - 92 * Math.cos(th)) * r.scale;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.up();
}

/** Spin the 05 dial by `degrees` (CW positive). Drag is RELATIVE — the start position
 *  doesn't matter; 1 point = 18°, so multiples of 18 land on exact integers. */
async function spinDial(page, degrees, steps = 24) {
  const r = await page.evaluate(() => {
    const b = document.getElementById('dial').getBoundingClientRect();
    return { left: b.left, top: b.top, scale: b.width / 240 };
  });
  const ptAt = (deg) => {
    const th = deg * Math.PI / 180;
    return [r.left + (120 + 92 * Math.sin(th)) * r.scale, r.top + (120 - 92 * Math.cos(th)) * r.scale];
  };
  let [x, y] = ptAt(0);
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    [x, y] = ptAt((degrees * i) / steps);
    await page.mouse.move(x, y);
  }
  await page.mouse.up();
}

const sheetState = () => ({
  readout: document.getElementById('readout').textContent,
  badge: document.getElementById('delta-badge').textContent,
  from: document.getElementById('prev-from').textContent,
  to: document.getElementById('prev-to').textContent,
  applyText: document.getElementById('apply').textContent,
  applyDisabled: document.getElementById('apply').disabled,
  cue: document.getElementById('cue').textContent,
  sheetHidden: getComputedStyle(document.querySelector('.sheet')).display === 'none',
  score: document.querySelectorAll('.pcard .pscore')[0].textContent,
  toastHidden: document.getElementById('toast').hidden,
  toastMsg: document.getElementById('toast-msg').textContent,
  rows: document.querySelectorAll('.trow, .achip').length,
});

const VARIANTS = [
  { file: '01-tally.html', name: '01', absolute: false },
  { file: '02-composed.html', name: '02', absolute: false },
  { file: '03-absolute.html', name: '03', absolute: true },
];

for (const v of VARIANTS) {
  // ---------------- portrait: the batch flow ----------------
  {
    const { page, errs } = await newPage(v.file, PORTRAIT);
    await core(page, `${v.name} portrait`, PORTRAIT);
    ok(`${v.name} portrait: no page errors`, errs.length === 0, errs.join('; '));

    const init = await page.evaluate(sheetState);
    ok(`${v.name} portrait: starts empty — submit disabled, "42 → 42"`,
      init.applyDisabled && init.badge === '0' && init.from === '42' && init.to === '42' && !init.sheetHidden,
      JSON.stringify(init));
    const top = await page.evaluate(() => Math.round(document.querySelector('.sheet').getBoundingClientRect().top));
    ok(`${v.name} portrait: sheet fits above the fold`, top >= 0, `top ${top}`);

    // More options collapsed by default; expanding must not make the sheet scroll
    const more0 = await page.evaluate(() => document.getElementById('more').getAttribute('aria-expanded'));
    await page.click('#more');
    const moreFit = await page.evaluate(() => {
      const s = document.querySelector('.sheet');
      return { scrolls: s.scrollHeight > s.clientHeight + 1, shown: getComputedStyle(document.getElementById('corrections')).display === 'flex' };
    });
    ok(`${v.name} portrait: More options collapsed by default, expanded still fits`,
      more0 === 'false' && !moreFit.scrolls && moreFit.shown, JSON.stringify(moreFit));
    await page.click('#more');

    // chips + stepper accumulate into the draft
    await page.click('.chip.add[data-delta="5"]');
    await page.click('#fine-plus');
    const mid = await page.evaluate(sheetState);
    ok(`${v.name} portrait: chip +5 and fine +1 accumulate (+6, "42 → 48")`,
      mid.badge === '+6' && mid.to === '48' && mid.applyText === 'Apply +6' && !mid.applyDisabled && mid.rows === 2,
      JSON.stringify(mid));

    // dial adds/sets its action
    await dragDial(page, 20);
    if (v.absolute) {
      const st = await page.evaluate(sheetState);
      const dial = await page.evaluate(() => ({
        readout: document.getElementById('readout').textContent,
        sub: document.getElementById('readout-sub').textContent,
      }));
      Object.assign(st, dial);
      ok(`${v.name} portrait: absolute dial — target 20 + chip +5 + fine +1 → result 26 ("42 → 26", −16)`,
        st.readout === '20' && st.badge === '−16' && st.to === '26' && st.applyText === 'Apply −16' && st.rows === 3,
        JSON.stringify(st));
    } else {
      const st = await page.evaluate(sheetState);
      ok(`${v.name} portrait: dial +20 joins the draft (+26, "42 → 68") + dial display follows`,
        st.badge === '+26' && st.to === '68' && st.applyText === 'Apply +26' && st.rows === 3 && st.readout === '+20',
        JSON.stringify(st));
    }
    await shoot(page, `${v.name}-portrait-draft`);

    // removing the first action (chip +5) updates the composed total
    if (v.absolute) {
      await page.click('.trow .t-remove');
      const st = await page.evaluate(sheetState);
      ok(`${v.name} portrait: removing the chip leaves target+fine (still −21)`,
        st.badge === '−21' && st.to === '21' && st.rows === 2, JSON.stringify(st));
    } else {
      await page.click('.trow .t-remove, .achip');
      const st = await page.evaluate(sheetState);
      ok(`${v.name} portrait: removing +5 leaves +21 ("42 → 63")`,
        st.badge === '+21' && st.to === '63' && st.rows === 2, JSON.stringify(st));
    }

    // submit: closes the sheet, updates the grid, raises the toast
    await page.click('#apply');
    const done = await page.evaluate(sheetState);
    const wantScore = v.absolute ? '21' : '63';
    const wantMsg = v.absolute ? '−21 applied to Alice' : '+21 applied to Alice';
    ok(`${v.name} portrait: submit closes sheet, updates score, toasts`,
      done.sheetHidden && done.score === wantScore && !done.toastHidden && done.toastMsg === wantMsg,
      JSON.stringify(done));

    // toast Undo reverts
    await page.click('#toast-undo');
    const undone = await page.evaluate(sheetState);
    ok(`${v.name} portrait: toast Undo reverts the commit`,
      undone.score === '42' && undone.toastHidden, JSON.stringify(undone));
    await page.close();
  }

  // ---------------- D-26 clamp (fresh page → deterministic draft) ----------------
  {
    const { page, errs } = await newPage(v.file, PORTRAIT);
    if (v.absolute) {
      // target 0 + chip −5 → result −5 < 0 → clamps at the total
      await dragDial(page, 0);
      await page.click('.chip.sub[data-delta="-5"]');
    } else {
      // dial −100 + chip −5 → composed −105 < 0 → clamps at the total
      await page.click('#dir-sub');
      await dragDial(page, 100);
      await page.click('.chip.sub[data-delta="-5"]');
    }
    const clamp = await page.evaluate(sheetState);
    ok(`${v.name} clamp: below-zero draft — cue + "42 → 0" + Apply −42`,
      /can't go below 0/.test(clamp.cue) && clamp.to === '0' && clamp.applyText === 'Apply −42' && !clamp.applyDisabled,
      JSON.stringify(clamp));
    await page.click('#apply');
    const clamped = await page.evaluate(sheetState);
    ok(`${v.name} clamp: clamped submit → score 0 + toast −42`,
      clamped.score === '0' && clamped.toastMsg === '−42 applied to Alice', JSON.stringify(clamped));
    ok(`${v.name} clamp: no page errors`, errs.length === 0, errs.join('; '));
    await page.close();
  }

  // ---------------- landscape: no scroll, dial in its own column ----------------
  {
    const { page, errs } = await newPage(v.file, LANDSCAPE);
    await core(page, `${v.name} landscape`, LANDSCAPE);
    ok(`${v.name} landscape: no page errors`, errs.length === 0, errs.join('; '));
    const geo = await page.evaluate(() => {
      const R = (s) => { const el = document.querySelector(s); if (!el) return null; const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, w: b.width }; };
      return { dial: R('.dialwrap'), chips: R('.chips'), sheet: R('.sheet'), apply: R('.apply') };
    });
    const sep = geo.dial && geo.chips && (geo.dial.left >= geo.chips.right || geo.chips.left >= geo.dial.right);
    ok(`${v.name} landscape: dial in a SEPARATE column from chips`, sep,
      geo.dial && geo.chips ? `dial.l=${geo.dial.left.toFixed(0)} chips.r=${geo.chips.right.toFixed(0)}` : 'missing element');
    ok(`${v.name} landscape: sheet + submit inside the viewport`,
      geo.sheet.top >= 0 && geo.sheet.bottom <= 390 && geo.apply && geo.apply.bottom <= 390,
      JSON.stringify({ sheet: geo.sheet, apply: geo.apply }));
    if (v.absolute) {
      const noSeg = await page.evaluate(() => !document.getElementById('dir-add') && document.getElementById('readout').textContent === '42' && document.getElementById('readout-sub').textContent === 'current');
      ok(`${v.name} landscape: no direction segment; idle readout = current score`, noSeg);
    }
    await shoot(page, `${v.name}-landscape`);
    await page.close();
  }

  // ---------------- hash hooks ----------------
  {
    const { page } = await newPage(`${v.file}#draft`, PORTRAIT);
    const st = await page.evaluate(sheetState);
    const want = v.absolute ? { badge: '+15', to: '57' } : { badge: '+14', to: '56' };
    ok(`${v.name} #draft: seeded mid-session state`, st.badge === want.badge && st.to === want.to && st.rows === 3 && !st.sheetHidden, JSON.stringify(st));
    await shoot(page, `${v.name}-portrait`);
    await page.close();

    const { page: p2 } = await newPage(`${v.file}#toast`, PORTRAIT);
    const t = await p2.evaluate(sheetState);
    ok(`${v.name} #toast: sheet closed, toast raised`, t.sheetHidden && !t.toastHidden, JSON.stringify(t));
    await p2.close();
  }
}

// ---------------- 04 unified dial: every control feeds the one dial number ----------------
{
  const { page, errs } = await newPage('04-unified-dial.html', PORTRAIT);
  await core(page, '04 portrait', PORTRAIT);
  ok('04: no page errors', errs.length === 0, errs.join('; '));

  const st0 = await page.evaluate(() => ({
    readout: document.getElementById('readout').textContent,
    badge: document.getElementById('delta-badge').textContent,
    applyDisabled: document.getElementById('apply').disabled,
    resetDisabled: document.getElementById('reset').disabled,
    stripGone: !document.querySelector('.strip'),
  }));
  ok('04: starts at 0 — readout "0", submit + reset disabled, no action strip',
    st0.readout === '0' && st0.badge === '0' && st0.applyDisabled && st0.resetDisabled && st0.stripGone,
    JSON.stringify(st0));

  // quick-picks feed the dial number directly
  await page.click('.chip.add[data-delta="5"]');
  await page.click('.chip.add[data-delta="5"]');
  await page.click('.chip.add[data-delta="10"]');
  let st = await page.evaluate(() => ({
    readout: document.getElementById('readout').textContent,
    badge: document.getElementById('delta-badge').textContent,
    to: document.getElementById('prev-to').textContent,
    fine: document.getElementById('fine-val').textContent,
    apply: document.getElementById('apply').textContent,
  }));
  ok('04: +5 +5 +10 chips feed the dial (+20, "42 → 62")',
    st.readout === '+20' && st.badge === '+20' && st.to === '62' && st.fine === '+20' && st.apply === 'Apply +20',
    JSON.stringify(st));

  // fine stepper nudges the same number (±1)
  await page.click('#fine-plus');
  await page.click('#fine-minus');
  await page.click('#fine-minus');
  st = await page.evaluate(() => ({
    readout: document.getElementById('readout').textContent,
    badge: document.getElementById('delta-badge').textContent,
  }));
  ok('04: stepper ±1 nudges the dial number (+20 → +21 → +20 → +19)',
    st.readout === '+19' && st.badge === '+19', JSON.stringify(st));

  // direction segment flips the number's sign
  await page.click('#dir-sub');
  st = await page.evaluate(() => ({
    readout: document.getElementById('readout').textContent,
    sub: document.getElementById('dir-sub').getAttribute('aria-pressed'),
    add: document.getElementById('dir-add').getAttribute('aria-pressed'),
    neg: document.getElementById('picker').classList.contains('neg'),
  }));
  ok('04: direction tap flips the number (−19) + segment follows',
    st.readout === '−19' && st.sub === 'true' && st.add === 'false' && st.neg, JSON.stringify(st));

  // dial drag sets the magnitude in the current direction
  await dragDial(page, 30);
  st = await page.evaluate(() => document.getElementById('readout').textContent);
  ok('04: dial drag keeps the direction (−30)', st === '−30', st);
  await shoot(page, '04-portrait-draft');

  // tapping the opposite direction inverts the number
  await page.click('#dir-add');
  st = await page.evaluate(() => document.getElementById('readout').textContent);
  ok('04: opposite direction tap inverts (+30)', st === '+30', st);

  // reset clears the number
  await page.click('#reset');
  st = await page.evaluate(() => ({
    readout: document.getElementById('readout').textContent,
    applyDisabled: document.getElementById('apply').disabled,
    resetDisabled: document.getElementById('reset').disabled,
  }));
  ok('04: reset clears the dial number back to 0',
    st.readout === '0' && st.applyDisabled && st.resetDisabled, JSON.stringify(st));
  await page.close();
}

// ---------------- 04 clamp (fresh page): ±100 cap + D-26 floor ----------------
{
  const { page, errs } = await newPage('04-unified-dial.html', PORTRAIT);
  await page.click('#dir-sub');
  await dragDial(page, 100);                        // → −100
  await page.click('.chip.sub[data-delta="-5"]');  // feeds −105 → caps at −100
  const clamp = await page.evaluate(() => ({
    readout: document.getElementById('readout').textContent,
    cue: document.getElementById('cue').textContent,
    to: document.getElementById('prev-to').textContent,
    apply: document.getElementById('apply').textContent,
  }));
  ok('04: chips cap at ±100; below-zero draft → cue + "42 → 0" + Apply −42',
    clamp.readout === '−100' && /can't go below 0/.test(clamp.cue) && clamp.to === '0' && clamp.apply === 'Apply −42',
    JSON.stringify(clamp));
  await page.click('#apply');
  const done = await page.evaluate(() => ({
    score: document.querySelectorAll('.pcard .pscore')[0].textContent,
    toastMsg: document.getElementById('toast-msg').textContent,
    hidden: getComputedStyle(document.querySelector('.sheet')).display === 'none',
  }));
  ok('04: clamped submit → score 0 + toast −42',
    done.score === '0' && done.toastMsg === '−42 applied to Alice' && done.hidden, JSON.stringify(done));
  ok('04 clamp: no page errors', errs.length === 0, errs.join('; '));
  await page.close();
}

// ---------------- 04 landscape ----------------
{
  const { page, errs } = await newPage('04-unified-dial.html', LANDSCAPE);
  await core(page, '04 landscape', LANDSCAPE);
  ok('04 landscape: no page errors', errs.length === 0, errs.join('; '));
  const geo = await page.evaluate(() => {
    const R = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; };
    return { dial: R('.dialwrap'), chips: R('.chips'), sheet: R('.sheet'), apply: R('.apply') };
  });
  ok('04 landscape: dial in a SEPARATE column from chips',
    geo.dial.left >= geo.chips.right || geo.chips.left >= geo.dial.right,
    `dial.l=${geo.dial.left.toFixed(0)} chips.r=${geo.chips.right.toFixed(0)}`);
  ok('04 landscape: sheet + submit inside the viewport',
    geo.sheet.top >= 0 && geo.sheet.bottom <= 390 && geo.apply.bottom <= 390,
    JSON.stringify({ sheet: geo.sheet, apply: geo.apply }));
  await shoot(page, '04-landscape');
  await page.close();
}

// ---------------- 04 hash hooks ----------------
{
  const { page } = await newPage('04-unified-dial.html#draft', PORTRAIT);
  const st = await page.evaluate(() => ({
    readout: document.getElementById('readout').textContent,
    badge: document.getElementById('delta-badge').textContent,
    to: document.getElementById('prev-to').textContent,
    apply: document.getElementById('apply').textContent,
    stripGone: !document.querySelector('.strip'),
  }));
  ok('04 #draft: seeded dial number +14 ("42 → 56")',
    st.readout === '+14' && st.badge === '+14' && st.to === '56' && st.apply === 'Apply +14' && st.stripGone,
    JSON.stringify(st));
  await shoot(page, '04-portrait');
  await page.close();

  const { page: p2 } = await newPage('04-unified-dial.html#toast', PORTRAIT);
  const t = await p2.evaluate(() => ({
    hidden: getComputedStyle(document.querySelector('.sheet')).display === 'none',
    toastHidden: document.getElementById('toast').hidden,
  }));
  ok('04 #toast: sheet closed, toast raised', t.hidden && !t.toastHidden, JSON.stringify(t));
  await p2.close();
}

// ---------------- 05 revolve dial: spin direction IS the sign; 20/rev accumulates ----------------
{
  const { page, errs } = await newPage('05-odometer.html', PORTRAIT);
  await core(page, '05 portrait', PORTRAIT);
  ok('05: no page errors', errs.length === 0, errs.join('; '));

  const st0 = await page.evaluate(() => ({
    readout: document.getElementById('readout').textContent,
    sub: document.getElementById('readout-sub').textContent,
    badge: document.getElementById('delta-badge').textContent,
    applyDisabled: document.getElementById('apply').disabled,
    resetDisabled: document.getElementById('reset').disabled,
    segGone: !document.querySelector('.seg') && !document.getElementById('dir-add'),
    stepperPresent: !!document.getElementById('fine-plus') && !!document.getElementById('fine-minus') && !!document.getElementById('fine-val'),
  }));
  ok('05: starts at 0 — readout "0"/"spin to score", submit+reset disabled, no seg; stepper present',
    st0.readout === '0' && st0.sub === 'spin to score' && st0.badge === '0' && st0.applyDisabled && st0.resetDisabled && st0.segGone && st0.stepperPresent,
    JSON.stringify(st0));

  // 1.5 revolutions CW → +30 (odometer accumulates past 12 o'clock), then +5 more
  await spinDial(page, 540);
  let st = await page.evaluate(() => ({
    readout: document.getElementById('readout').textContent,
    badge: document.getElementById('delta-badge').textContent,
    to: document.getElementById('prev-to').textContent,
    apply: document.getElementById('apply').textContent,
  }));
  ok('05: 540° spin (1.5 revs) accumulates to +30 ("42 → 72")',
    st.readout === '+30' && st.badge === '+30' && st.to === '72' && st.apply === 'Apply +30',
    JSON.stringify(st));
  await spinDial(page, 90);
  st = await page.evaluate(() => document.getElementById('readout').textContent);
  ok('05: +90° adds +5 → +35', st === '+35', st);

  // spin direction IS the sign: CCW subtracts
  await spinDial(page, -540);
  st = await page.evaluate(() => ({
    readout: document.getElementById('readout').textContent,
    neg: document.getElementById('picker').classList.contains('neg'),
  }));
  ok('05: −540° spin subtracts (+35 → +5, still positive)', st.readout === '+5' && !st.neg, JSON.stringify(st));
  await spinDial(page, -180);
  st = await page.evaluate(() => ({
    readout: document.getElementById('readout').textContent,
    badge: document.getElementById('delta-badge').textContent,
    apply: document.getElementById('apply').textContent,
    neg: document.getElementById('picker').classList.contains('neg'),
  }));
  ok('05: −180° more crosses zero → −5 (danger styling)',
    st.readout === '−5' && st.badge === '−5' && st.apply === 'Apply −5' && st.neg, JSON.stringify(st));
  await shoot(page, '05-portrait-draft');

  // handle geometry verifies the arc math (+5 → θ=90° right; −5 → posOf 15 → θ=270° left)
  const handleXY = () => page.evaluate(() => {
    const m = document.getElementById('handle').getAttribute('transform').match(/translate\(([\d.]+) ([\d.]+)\)/);
    return [parseFloat(m[1]), parseFloat(m[2])];
  });
  await page.click('#reset');
  await spinDial(page, 90);
  let [hx, hy] = await handleXY();
  ok("05: +5 puts the handle at 3 o'clock (≈212,120)", Math.abs(hx - 212) <= 2 && Math.abs(hy - 120) <= 2, `${hx},${hy}`);
  await page.click('#reset');
  await spinDial(page, -90);
  [hx, hy] = await handleXY();
  ok("05: −5 puts the handle at 9 o'clock (≈28,120)", Math.abs(hx - 28) <= 2 && Math.abs(hy - 120) <= 2, `${hx},${hy}`);

  // chips feed the same number
  await page.click('.chip.add[data-delta="5"]');
  st = await page.evaluate(() => document.getElementById('readout').textContent);
  ok('05: chip +5 feeds the same number (−5 → 0)', st === '0', st);

  // the ±1 incrementer feeds the same number; its readout mirrors the dial
  await page.click('#fine-plus');
  await page.click('#fine-plus');
  await page.click('#fine-minus');
  st = await page.evaluate(() => ({
    readout: document.getElementById('readout').textContent,
    fine: document.getElementById('fine-val').textContent,
    sub: document.getElementById('readout-sub').textContent,
  }));
  ok('05: ±1 incrementer feeds the number (+2 → +1, readout mirrors, no "per turn" caption)',
    st.readout === '+1' && st.fine === '+1' && st.sub === '', JSON.stringify(st));
  await page.click('#reset');

  // a full lap (+20) renders a complete ring (val is back to 0)
  await spinDial(page, 360);
  st = await page.evaluate(() => ({
    readout: document.getElementById('readout').textContent,
    d: document.getElementById('progress').getAttribute('d') || '',
    neg: document.getElementById('picker').classList.contains('neg'),
  }));
  ok('05: +20 (one full lap) renders a full ring',
    st.readout === '+20' && (st.d.match(/A/g) || []).length === 2 && !st.neg, JSON.stringify(st));

  // reset clears everything
  await page.click('#reset');
  st = await page.evaluate(() => ({
    readout: document.getElementById('readout').textContent,
    sub: document.getElementById('readout-sub').textContent,
    applyDisabled: document.getElementById('apply').disabled,
    resetDisabled: document.getElementById('reset').disabled,
  }));
  ok('05: reset clears the number back to 0',
    st.readout === '0' && st.sub === 'spin to score' && st.applyDisabled && st.resetDisabled, JSON.stringify(st));
  await page.close();
}

// ---------------- 05 clamp (fresh pages): unbounded spin + D-26 floor ----------------
{
  const { page, errs } = await newPage('05-odometer.html', PORTRAIT);
  await spinDial(page, -1980);                       // −110 points — UNBOUNDED (D5 decision), keeps full amount
  await page.click('.chip.sub[data-delta="-5"]');   // feeds −115
  const clamp = await page.evaluate(() => ({
    readout: document.getElementById('readout').textContent,
    cue: document.getElementById('cue').textContent,
    to: document.getElementById('prev-to').textContent,
    apply: document.getElementById('apply').textContent,
  }));
  ok('05: unbounded spin keeps −115; below-zero draft → cue + "42 → 0" + Apply −42',
    clamp.readout === '−115' && /can't go below 0/.test(clamp.cue) && clamp.to === '0' && clamp.apply === 'Apply −42',
    JSON.stringify(clamp));
  await page.click('#apply');
  const done = await page.evaluate(() => ({
    score: document.querySelectorAll('.pcard .pscore')[0].textContent,
    toastMsg: document.getElementById('toast-msg').textContent,
    hidden: getComputedStyle(document.querySelector('.sheet')).display === 'none',
  }));
  ok('05: clamped submit → score 0 + toast −42',
    done.score === '0' && done.toastMsg === '−42 applied to Alice' && done.hidden, JSON.stringify(done));
  ok('05 clamp: no page errors', errs.length === 0, errs.join('; '));
  await page.close();
}
{
  const { page } = await newPage('05-odometer.html', PORTRAIT);
  await spinDial(page, 1980);                        // +110 points — UNBOUNDED (D5 decision), keeps full amount
  await page.click('.chip.add[data-delta="5"]');    // feeds +115
  const cap = await page.evaluate(() => ({
    readout: document.getElementById('readout').textContent,
    to: document.getElementById('prev-to').textContent,
  }));
  ok('05: unbounded spin keeps +115 ("42 → 157")',
    cap.readout === '+115' && cap.to === '157', JSON.stringify(cap));
  await page.close();
}

// ---------------- 05 landscape ----------------
{
  const { page, errs } = await newPage('05-odometer.html', LANDSCAPE);
  await core(page, '05 landscape', LANDSCAPE);
  ok('05 landscape: no page errors', errs.length === 0, errs.join('; '));
  const geo = await page.evaluate(() => {
    const R = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; };
    return {
      dial: R('.dialwrap'), chips: R('.chips'), sheet: R('.sheet'), apply: R('.apply'),
      segGone: !document.querySelector('.seg'), stepperPresent: !!document.querySelector('.stepper'),
    };
  });
  ok('05 landscape: dial in a SEPARATE column from chips',
    geo.dial.left >= geo.chips.right || geo.chips.left >= geo.dial.right,
    `dial.l=${geo.dial.left.toFixed(0)} chips.r=${geo.chips.right.toFixed(0)}`);
  ok('05 landscape: sheet + submit inside the viewport',
    geo.sheet.top >= 0 && geo.sheet.bottom <= 390 && geo.apply.bottom <= 390,
    JSON.stringify({ sheet: geo.sheet, apply: geo.apply }));
  ok('05 landscape: no direction segment; stepper present', geo.segGone && geo.stepperPresent);
  await shoot(page, '05-landscape');
  await page.close();
}

// ---------------- 05 hash hooks ----------------
{
  const { page } = await newPage('05-odometer.html#draft', PORTRAIT);
  const st = await page.evaluate(() => ({
    readout: document.getElementById('readout').textContent,
    badge: document.getElementById('delta-badge').textContent,
    to: document.getElementById('prev-to').textContent,
    apply: document.getElementById('apply').textContent,
  }));
  ok('05 #draft: seeded dial number +14 ("42 → 56")',
    st.readout === '+14' && st.badge === '+14' && st.to === '56' && st.apply === 'Apply +14', JSON.stringify(st));
  await shoot(page, '05-portrait');
  await page.close();

  const { page: p2 } = await newPage('05-odometer.html#toast', PORTRAIT);
  const t = await p2.evaluate(() => ({
    hidden: getComputedStyle(document.querySelector('.sheet')).display === 'none',
    toastHidden: document.getElementById('toast').hidden,
  }));
  ok('05 #toast: sheet closed, toast raised', t.hidden && !t.toastHidden, JSON.stringify(t));
  await p2.close();
}

await browser.close();
console.log(results.join('\n'));
const fails = results.filter((r) => r.startsWith('FAIL'));
console.log(`\n${results.length - fails.length}/${results.length} assertions passed`);
process.exit(fails.length ? 1 : 0);