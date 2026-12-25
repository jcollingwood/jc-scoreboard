// scoring-flow layout/behavior harness.
// Run: cd app && node ../docs/design/explore/scoring-flow/check-layout.mjs
// (needs playwright from app/node_modules; file:// URLs; also writes PNGs to shots/).
// Headline constraint: the scoring sheet/dock must NEVER scroll — portrait 390x844 and
// landscape 844x390 both fit without a scrollbar. Plus: tap targets, dial-in-own-column
// (01/03 landscape), dock-alongside-grid (02 landscape), clamp cue + release-to-score flow.
// playwright resolves from the CWD's node_modules (run from app/), not the script's dir.
import { createRequire } from 'module';
import { mkdirSync } from 'fs';
const { chromium } = createRequire(process.cwd() + '/')(  'playwright');

const base = 'file:///home/joel/workspaces/jc-scoreboard/docs/design/explore/scoring-flow';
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

/** Core per-page checks: no vertical overflow, no horizontal overflow, tap targets. */
async function core(page, label, vp) {
  await page.evaluate(HELPERS);

  const overflow = await page.evaluate((W) => {
    const out = [];
    // headline: sheet / dock content must not scroll
    for (const sel of ['.sheet', '.dock']) {
      const el = document.querySelector(sel);
      if (!el || !window.__vis(el)) continue;
      if (el.scrollHeight > el.clientHeight + 1) out.push(`${sel} scrolls: ${el.scrollHeight} > ${el.clientHeight}`);
    }
    // the phone frame itself must not scroll either
    const phone = document.querySelector('.phone');
    if (phone.scrollHeight > phone.clientHeight + 1) out.push(`phone scrolls: ${phone.scrollHeight} > ${phone.clientHeight}`);
    // nothing pokes out horizontally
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
    // dial hit areas (svg[role=slider]) count as controls too
    document.querySelectorAll('svg[role="slider"]').forEach((el) => {
      if (!window.__vis(el)) return;
      const r = el.getBoundingClientRect();
      if (r.height < 47.5 || r.width < 43.5) bad.push(`dial ${r.width.toFixed(0)}x${r.height.toFixed(0)}`);
    });
    return bad;
  });
  ok(`${label}: controls >=48h/>=44w (chips, seg, apply, more, done, dial)`, taps.length === 0, taps.join('; '));
}

async function shoot(page, name) {
  await page.screenshot({ path: shotsDir + name + '.png' });
}

// ---- 01 flat sheet ----
{
  // portrait
  const { page, errs } = await newPage('01-flat-sheet.html', PORTRAIT);
  await core(page, '01 portrait', PORTRAIT);
  ok('01 portrait: no page errors', errs.length === 0, errs.join('; '));
  const st = await page.evaluate(() => ({
    sheetTop: Math.round(document.querySelector('.sheet').getBoundingClientRect().top),
    dialAuto: !document.getElementById('picker').hidden && getComputedStyle(document.querySelector('.dialwrap')).display !== 'none',
    noCustomChip: !document.querySelector('.chip.custom'),
    moreCollapsed: document.getElementById('more').getAttribute('aria-expanded') === 'false' && getComputedStyle(document.getElementById('corrections')).display === 'none',
  }));
  ok('01 portrait: dial auto-shown (no chip tap), no +/− chip', st.dialAuto && st.noCustomChip);
  ok('01 portrait: corrections collapsed behind More options', st.moreCollapsed);
  ok('01 portrait: sheet fits above the fold (top >= 0)', st.sheetTop >= 0, `top ${st.sheetTop}`);

  // expanded More options must still fit without scrolling
  await page.click('#more');
  const expanded = await page.evaluate(() => {
    const s = document.querySelector('.sheet');
    return { scrolls: s.scrollHeight > s.clientHeight + 1, corrShown: getComputedStyle(document.getElementById('corrections')).display === 'flex' };
  });
  ok('01 portrait: More options expanded still fits (no scroll)', expanded.scrolls === false && expanded.corrShown, JSON.stringify(expanded));
  await shoot(page, '01-flat-sheet-portrait');

  // clamp state (D-26): subtract past the total clamps at 0 + standard cue
  await page.click('#dir-sub');
  const drect = await page.evaluate(() => { const r = document.getElementById('dial').getBoundingClientRect(); return { left: r.left, top: r.top, scale: r.width / 240 }; });
  const thEnd = 135 * Math.PI / 180; // value 100, arc end
  await page.mouse.move(drect.left + (120 + 92 * Math.sin(thEnd)) * drect.scale, drect.top + (120 - 92 * Math.cos(thEnd)) * drect.scale);
  await page.mouse.down();
  await page.mouse.up();
  await page.click('#apply');
  const clamped = await page.evaluate(() => ({
    score: document.getElementById('sscore').textContent,
    gridScore: document.querySelectorAll('.pcard .pscore')[0].textContent,
    cue: document.getElementById('cue').textContent,
  }));
  ok('01: subtract clamps at the total (0) + standard clamp cue (D-26)', clamped.score === '0' && clamped.gridScore === '0' && /can't go below 0/.test(clamped.cue), JSON.stringify(clamped));
  await page.close();
}
{
  // landscape: two-column sheet, dial in its own column
  const { page, errs } = await newPage('01-flat-sheet.html', LANDSCAPE);
  await core(page, '01 landscape', LANDSCAPE);
  ok('01 landscape: no page errors', errs.length === 0, errs.join('; '));
  const geo = await page.evaluate(() => {
    const R = (s) => { const el = document.querySelector(s); const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, w: b.width }; };
    return { dial: R('.dialwrap'), chips: R('.chips'), apply: R('.apply'), sheet: R('.sheet') };
  });
  const sep = geo.dial.left >= geo.chips.right || geo.chips.left >= geo.dial.right;
  ok('01 landscape: dial in a SEPARATE column from chips (not stacked)', sep, `dial.l=${geo.dial.left.toFixed(0)} chips.r=${geo.chips.right.toFixed(0)}`);
  ok('01 landscape: dial 165-195px', geo.dial.w >= 165 && geo.dial.w <= 195, `${geo.dial.w.toFixed(0)}px`);
  await shoot(page, '01-flat-sheet-landscape');
  await page.close();
}

// ---- 02 instrument dock ----
{
  // portrait: same flat sheet as 01
  const { page, errs } = await newPage('02-instrument.html', PORTRAIT);
  await core(page, '02 portrait', PORTRAIT);
  ok('02 portrait: no page errors', errs.length === 0, errs.join('; '));
  const st = await page.evaluate(() => ({
    dockHidden: getComputedStyle(document.getElementById('dock')).display === 'none',
    dialAuto: getComputedStyle(document.querySelector('.dialwrap')).display !== 'none',
  }));
  ok('02 portrait: flat sheet (dock hidden, dial auto-shown)', st.dockHidden && st.dialAuto);
  await shoot(page, '02-instrument-portrait');
  await page.close();
}
{
  // landscape: permanent dock, no modal, dial fully inside viewport
  const { page, errs } = await newPage('02-instrument.html', LANDSCAPE);
  await core(page, '02 landscape', LANDSCAPE);
  ok('02 landscape: no page errors', errs.length === 0, errs.join('; '));
  const geo = await page.evaluate(() => {
    const vis = (el) => el && getComputedStyle(el).display !== 'none';
    const R = (s) => { const el = document.querySelector(s); if (!el) return null; const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, w: b.width, h: b.height }; };
    const cards = Array.from(document.querySelectorAll('.pcard')).map((el) => el.getBoundingClientRect());
    return {
      sheetHidden: !vis(document.querySelector('.sheet')),
      dock: R('.dock'), dial: R('#ddial'), dockDial: R('.ddialcol .dialwrap'),
      cardsRight: Math.max(...cards.map((c) => c.right)),
      cardsCount: cards.length,
      selCount: document.querySelectorAll('.pcard.sel').length,
      corrHidden: !vis(document.getElementById('dcorr')),
    };
  });
  ok('02 landscape: no modal — sheet hidden, dock visible alongside grid', geo.sheetHidden && !!geo.dock && geo.dock.w > 0);
  ok('02 landscape: grid does not run under the dock (no overlap)', geo.cardsRight <= geo.dock.left + 0.5, `cards.r=${geo.cardsRight.toFixed(0)} dock.l=${geo.dock.left.toFixed(0)}`);
  ok('02 landscape: dial fully inside viewport', geo.dial.top >= 0 && geo.dial.bottom <= 390 && geo.dial.left >= 0 && geo.dial.right <= 844, JSON.stringify(geo.dial));
  ok('02 landscape: Alice preselected (ring + badge), corrections hidden', geo.selCount === 1 && geo.corrHidden);

  // tapping another card SELECTS it — dock readout updates, still no modal
  await page.click('.pcard:nth-child(2)');
  const sel = await page.evaluate(() => ({
    name: document.getElementById('d-name').textContent,
    score: document.getElementById('d-score').textContent,
    selCount: document.querySelectorAll('.pcard.sel').length,
    badge: !!document.querySelector('.pcard.sel .sel-badge'),
    sheetHidden: getComputedStyle(document.querySelector('.sheet')).display === 'none',
  }));
  ok('02 landscape: card tap selects (dock readout updates, no modal)', sel.name === 'Bob' && sel.score === '37' && sel.selCount === 1 && sel.badge && sel.sheetHidden, JSON.stringify(sel));

  // ⋯ opens the collapsed corrections card
  await page.click('#dmore');
  const corr = await page.evaluate(() => getComputedStyle(document.getElementById('dcorr')).display === 'block');
  ok('02 landscape: ⋯ opens collapsed corrections (Undo/Edit)', corr);
  await shoot(page, '02-instrument-landscape');
  await page.close();
}

// ---- 03 release-to-score ----
{
  // portrait
  const { page, errs } = await newPage('03-release-to-score.html', PORTRAIT);
  await core(page, '03 portrait', PORTRAIT);
  ok('03 portrait: no page errors', errs.length === 0, errs.join('; '));
  const st = await page.evaluate(() => ({
    noApply: !document.getElementById('apply'),
    hint: document.getElementById('dial-hint').textContent,
    moreCollapsed: document.getElementById('more').getAttribute('aria-expanded') === 'false',
  }));
  ok('03 portrait: no Apply button; "release to score" hint near dial', st.noApply && /release to score/i.test(st.hint), st.hint);
  ok('03 portrait: corrections collapsed behind More options', st.moreCollapsed);
  await shoot(page, '03-release-to-score-portrait');

  // release-to-score: drag the dial and RELEASE → commits + toast (2 actions: tap row → drag → release)
  const dialRect = await page.evaluate(() => { const r = document.getElementById('dial').getBoundingClientRect(); return { left: r.left, top: r.top, scale: r.width / 240 }; });
  const ptAt = (v) => { const th = (-135 + 2.7 * v) * Math.PI / 180; return [dialRect.left + (120 + 92 * Math.sin(th)) * dialRect.scale, dialRect.top + (120 - 92 * Math.cos(th)) * dialRect.scale]; };
  let [x, y] = ptAt(40);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.up(); // release commits
  const committed = await page.evaluate(() => ({
    score: document.getElementById('sscore').textContent,
    gridScore: document.querySelectorAll('.pcard .pscore')[0].textContent,
    toastHidden: document.getElementById('toast').hidden,
    toastMsg: document.getElementById('toast-msg').textContent,
  }));
  ok('03: release commits the delta (no Apply tap)', committed.score === '82' && committed.gridScore === '82', JSON.stringify(committed));
  ok('03: commit raises toast "Added +N to Alice" with Undo', !committed.toastHidden && /Added \+40 to Alice/.test(committed.toastMsg), committed.toastMsg);

  // toast Undo reverts
  await page.click('#toast-undo');
  const undone = await page.evaluate(() => ({ score: document.getElementById('sscore').textContent, toastHidden: document.getElementById('toast').hidden }));
  ok('03: toast Undo reverts the commit', undone.score === '42' && undone.toastHidden, JSON.stringify(undone));

  // clamp on release: subtract 100 from 42 → clamps at 0 + standard cue, no toast
  await page.click('#dir-sub');
  [x, y] = ptAt(100);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.up();
  const clamp = await page.evaluate(() => ({
    score: document.getElementById('sscore').textContent,
    cue: document.getElementById('cue').textContent,
    toastHidden: document.getElementById('toast').hidden,
  }));
  ok('03: subtract clamps at the total (0) + clamp cue, no toast (D-26)', clamp.score === '0' && clamp.cue.length > 0 && clamp.toastHidden, JSON.stringify(clamp));
  await page.close();
}
{
  // landscape: two-column sheet, dial in its own column + committed-state shot
  const { page, errs } = await newPage('03-release-to-score.html', LANDSCAPE);
  await core(page, '03 landscape', LANDSCAPE);
  ok('03 landscape: no page errors', errs.length === 0, errs.join('; '));
  const geo = await page.evaluate(() => {
    const R = (s) => { const el = document.querySelector(s); const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, w: b.width }; };
    return { dial: R('.dialwrap'), chips: R('.chips') };
  });
  const sep = geo.dial.left >= geo.chips.right || geo.chips.left >= geo.dial.right;
  ok('03 landscape: dial in a SEPARATE column from chips (not stacked)', sep, `dial.l=${geo.dial.left.toFixed(0)} chips.r=${geo.chips.right.toFixed(0)}`);
  await shoot(page, '03-release-to-score-landscape');
  await page.close();

  const { page: pc } = await newPage('03-release-to-score.html#committed', PORTRAIT);
  await shoot(pc, '03-release-to-score-committed');
  await pc.close();
}

await browser.close();
console.log(results.join('\n'));
const fails = results.filter((r) => r.startsWith('FAIL'));
console.log(`\n${results.length - fails.length}/${results.length} assertions passed`);
process.exit(fails.length ? 1 : 0);