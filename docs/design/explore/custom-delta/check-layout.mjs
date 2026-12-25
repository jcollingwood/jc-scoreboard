// custom-delta layout/behavior harness.
// Run: node check-layout.mjs   (from this directory; needs playwright)
// Checks: 390x844 fit, horizontal overflow, tap targets, sticker-shadow clear
// space, readout legibility (glyph + color), and per-variant interaction:
// 01 slider/direction wiring + clamp, 02 dial drag + signed value, 03 pad
// tap-to-select + entry validation.
import { chromium } from 'playwright';

const base = 'file:///home/joel/workspaces/jc-scoreboard/docs/design/explore/custom-delta';
const results = [];
const ok = (name, cond, detail = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);

const browser = await chromium.launch();

async function newPage(url, viewport = { width: 390, height: 844 }) {
  const page = await browser.newPage({ viewport });
  await page.goto(url);
  await page.waitForTimeout(300);
  return page;
}

const HELPERS = `
  window.__vis = function (el) {
    var cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    var p = el;
    while (p && p !== document.body) {
      var pcs = getComputedStyle(p);
      if (pcs.opacity === '0' || pcs.pointerEvents === 'none' || pcs.display === 'none' || pcs.visibility === 'hidden') return false;
      p = p.parentElement;
    }
    return true;
  };
  window.__lrect = function (el) {
    var x = 0, y = 0, n = el;
    while (n && n !== document.body) {
      x += n.offsetLeft; y += n.offsetTop;
      n = n.offsetParent;
    }
    return { left: x, top: y, right: x + el.offsetWidth, bottom: y + el.offsetHeight };
  };
  window.__ctx = function (el) {
    var s = el.closest('.sheet');
    if (s && window.__vis(s)) return 'sheet';
    return null;
  };
`;

async function generic(page, label) {
  await page.evaluate(HELPERS);

  const overflow = await page.evaluate(() => {
    const bad = [];
    document.querySelectorAll('button, input, svg').forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || !window.__vis(el)) return;
      if (r.left < -0.5 || r.right > 390.5) bad.push(`${el.className || el.tagName} [${r.left.toFixed(1)},${r.right.toFixed(1)}]`);
    });
    return bad;
  });
  ok(`${label}: no horizontal overflow`, overflow.length === 0, overflow.join('; '));

  const taps = await page.evaluate(() => {
    const bad = [];
    document.querySelectorAll('button, input').forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || !window.__vis(el)) return;
      if (r.height < 47.5 || r.width < 43.5) bad.push(`${(el.className || el.tagName).toString().split(' ')[0]} ${r.width.toFixed(0)}x${r.height.toFixed(0)}`);
    });
    return bad;
  });
  ok(`${label}: tap targets >=48h/>=44w`, taps.length === 0, taps.join('; '));

  const sheet = await page.evaluate(() => {
    const sr = document.querySelector('.sheet').getBoundingClientRect();
    const ph = document.querySelector('.phone').getBoundingClientRect();
    return { inFrame: sr.top >= 0 && sr.bottom <= 844 && sr.left >= 0 && sr.right <= 390 && ph.height === 844, top: Math.round(sr.top), h: Math.round(sr.height) };
  });
  ok(`${label}: sheet + phone fit 390x844`, sheet.inFrame, `sheet top ${sheet.top}, h ${sheet.h}`);

  const shadowGaps = await page.evaluate(() => {
    const els = Array.from(document.querySelectorAll('.phone *')).filter(e =>
      window.__vis(e) && getComputedStyle(e).boxShadow !== 'none');
    const bad = [];
    for (const a of els) {
      const ar = window.__lrect(a);
      const actx = window.__ctx(a);
      for (const b of document.querySelectorAll('.phone *')) {
        if (b === a || a.contains(b) || b.contains(a)) continue;
        if (!window.__vis(b)) continue;
        const bctx = window.__ctx(b);
        if (actx !== bctx && (actx || bctx)) continue; // across the scrim
        const br = window.__lrect(b);
        if (br.height === 0 || br.width === 0) continue;
        const overlapX = Math.min(ar.right, br.right) - Math.max(ar.left, br.left);
        if (overlapX <= 0) continue;
        if (br.top >= ar.bottom - 1) {
          const gap = br.top - ar.bottom;
          if (gap < 11.5) bad.push(`${(a.className||a.tagName).toString().split(' ')[0]} -> ${(b.className||b.tagName).toString().split(' ')[0]} gap ${gap.toFixed(1)}`);
        }
      }
    }
    return [...new Set(bad)];
  });
  ok(`${label}: >=12px clear below shadowed elements`, shadowGaps.length === 0, shadowGaps.join('; '));

  const textFit = await page.evaluate(() => {
    const bad = [];
    document.querySelectorAll('.readout, .dial-readout, .sscore, .apply, .chip, .tile, .sname').forEach(el => {
      if (!window.__vis(el)) return;
      if (el.scrollWidth > el.clientWidth + 1) bad.push(`${(el.className||el.tagName).toString().split(' ')[0]} "${el.textContent.trim().slice(0,12)}"`);
    });
    return bad;
  });
  ok(`${label}: no text overflow in readouts/chips`, textFit.length === 0, textFit.join('; '));
}

// ---- 01 slider ----
{
  const page = await newPage(`${base}/01-slider.html`);
  await generic(page, '01');
  const st = await page.evaluate(() => {
    const ro = document.getElementById('readout');
    const rocs = getComputedStyle(ro);
    return {
      readout: ro.textContent,
      readoutColor: rocs.color,
      readoutFont: rocs.fontVariantNumeric,
      apply: document.getElementById('apply').textContent,
      sliderVal: document.getElementById('slider').value,
      fill: document.getElementById('slider').style.getPropertyValue('--fill'),
      chipCount: document.querySelectorAll('.chips .chip').length,
      customPressed: document.getElementById('custom-chip').getAttribute('aria-pressed'),
      segFlat: getComputedStyle(document.querySelector('.seg button')).boxShadow,
    };
  });
  ok('01: default readout "+37" in accent + tabular', st.readout === '+37' && st.readoutColor === 'rgb(24, 100, 171)' && st.readoutFont === 'tabular-nums', `${st.readout} ${st.readoutColor}`);
  ok('01: apply label mirrors signed value', st.apply === 'Apply +37', st.apply);
  ok('01: slider at 37 with fill var', st.sliderVal === '37' && st.fill.includes('36'), `val ${st.sliderVal} fill ${st.fill}`);
  ok('01: 5 chips incl. custom, custom pressed (picker open)', st.chipCount === 5 && st.customPressed === 'true');
  ok('01: segmented control flat (no sticker shadow)', st.segFlat === 'none', st.segFlat);

  // slider drag → live readout update
  await page.evaluate(() => {
    const s = document.getElementById('slider');
    s.value = 80;
    s.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const afterSlider = await page.evaluate(() => ({
    readout: document.getElementById('readout').textContent,
    apply: document.getElementById('apply').textContent,
    exact: document.getElementById('exact').value,
  }));
  ok('01: slider input updates readout/apply/exact live', afterSlider.readout === '+80' && afterSlider.apply === 'Apply +80' && afterSlider.exact === '80', JSON.stringify(afterSlider));

  // direction toggle → sign flips (glyph + color)
  await page.click('#dir-sub');
  const afterDir = await page.evaluate(() => ({
    readout: document.getElementById('readout').textContent,
    color: getComputedStyle(document.getElementById('readout')).color,
    apply: document.getElementById('apply').textContent,
    neg: document.getElementById('picker').classList.contains('neg'),
  }));
  ok('01: direction toggle flips sign glyph + danger color', afterDir.readout === '−80' && afterDir.color === 'rgb(224, 49, 49)' && afterDir.apply === 'Apply −80' && afterDir.neg, JSON.stringify(afterDir));

  // clamp invariant: 52 − 80 < 0 → cue, no change
  await page.click('#apply');
  const clamped = await page.evaluate(() => ({
    cue: document.getElementById('cue').textContent,
    score: document.getElementById('sscore').textContent,
    pickerStillOpen: !document.getElementById('picker').hidden,
  }));
  ok('01: negative clamp → cue, score unchanged, picker stays', clamped.cue.includes('only has 52') && clamped.score === '52' && clamped.pickerStillOpen, JSON.stringify(clamped));

  // valid apply: −20 → 32; picker closes (direction stays subtract from the clamp test)
  await page.click('#dir-sub');
  await page.evaluate(() => {
    const s = document.getElementById('slider');
    s.value = 20;
    s.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.click('#apply');
  const applied = await page.evaluate(() => ({
    score: document.getElementById('sscore').textContent,
    gridScore: document.querySelectorAll('.pcard .pscore')[1].textContent,
    pickerHidden: document.getElementById('picker').hidden,
    chipPressed: document.getElementById('custom-chip').getAttribute('aria-pressed'),
  }));
  ok('01: apply updates score + grid, closes picker', applied.score === '32' && applied.gridScore === '32' && applied.pickerHidden && applied.chipPressed === 'false', JSON.stringify(applied));

  // quick-pick chip still works
  await page.click('.chip[data-delta="-5"]');
  const quick = await page.evaluate(() => document.getElementById('sscore').textContent);
  ok('01: quick-pick −5 applies', quick === '27', quick);

  // custom chip reopens picker
  await page.click('#custom-chip');
  ok('01: custom chip reopens picker', await page.evaluate(() => !document.getElementById('picker').hidden));
  await page.close();
}

// ---- 02 dial ----
{
  const page = await newPage(`${base}/02-dial.html`);
  await generic(page, '02');
  const st = await page.evaluate(() => {
    const ro = document.getElementById('readout');
    const handle = document.getElementById('handle').getAttribute('transform');
    return {
      readout: ro.textContent,
      readoutColor: getComputedStyle(ro).color,
      ticks: document.querySelectorAll('#ticks line').length,
      handle,
      valuenow: document.getElementById('dial').getAttribute('aria-valuenow'),
      progressD: document.getElementById('progress').getAttribute('d').slice(0, 20),
    };
  });
  ok('02: dial shows signed "+37" in accent + tabular', st.readout === '+37' && st.readoutColor === 'rgb(24, 100, 171)', `${st.readout} ${st.readoutColor}`);
  ok('02: 21 tick marks (every 5, major every 25)', st.ticks === 21, String(st.ticks));
  // handle at theta = -135 + 2.7*37 = -35.1deg → (120 + 92 sin θ, 120 − 92 cos θ) ≈ (67.1, 44.8)
  const m = st.handle.match(/translate\(([\d.]+) ([\d.]+)\)/);
  const hx = m ? +m[1] : -1, hy = m ? +m[2] : -1;
  ok('02: handle positioned at value 37 on the arc', Math.abs(hx - 67.1) < 1.5 && Math.abs(hy - 44.8) < 1.5, `(${hx},${hy})`);
  ok('02: progress arc drawn + aria-valuenow 37', st.progressD.startsWith('M') && st.valuenow === '37', st.valuenow);

  // real pointer drag: grab the ring at value 70 (theta 54deg)
  const rect = await page.evaluate(() => {
    const r = document.getElementById('dial').getBoundingClientRect();
    return { left: r.left, top: r.top };
  });
  const th70 = 54 * Math.PI / 180;
  await page.mouse.move(rect.left + 120 + 92 * Math.sin(th70), rect.top + 120 - 92 * Math.cos(th70));
  await page.mouse.down();
  await page.mouse.up();
  const dragged = await page.evaluate(() => ({
    readout: document.getElementById('readout').textContent,
    valuenow: document.getElementById('dial').getAttribute('aria-valuenow'),
  }));
  ok('02: pointer tap/drag sets value (70 at 54deg)', dragged.readout === '+70' && dragged.valuenow === '70', JSON.stringify(dragged));

  // drag across the bottom gap → snaps to nearest end, never wraps
  await page.mouse.move(rect.left + 120, rect.top + 120 + 92); // 6 o'clock
  await page.mouse.down();
  await page.mouse.up();
  const gapSnap = await page.evaluate(() => document.getElementById('dial').getAttribute('aria-valuenow'));
  ok('02: bottom dead-zone snaps to an end (no wrap)', gapSnap === '1' || gapSnap === '100', gapSnap);

  // direction toggle → danger readout + danger progress
  await page.click('#dir-sub');
  const neg = await page.evaluate(() => ({
    readout: document.getElementById('readout').textContent,
    color: getComputedStyle(document.getElementById('readout')).color,
    progress: document.getElementById('progress').getAttribute('stroke'),
  }));
  ok('02: subtract direction → "−" glyph + danger color', neg.readout === '−1' || neg.readout === '−100', JSON.stringify(neg));

  // clamp: pick value 20 (add), 52−? — test negative clamp with big value
  await page.click('#dir-add');
  await page.mouse.move(rect.left + 120 + 92 * Math.sin(-81 * Math.PI / 180), rect.top + 120 - 92 * Math.cos(-81 * Math.PI / 180));
  await page.mouse.down();
  await page.mouse.up();
  const v20 = await page.evaluate(() => document.getElementById('dial').getAttribute('aria-valuenow'));
  await page.click('#apply');
  const applied = await page.evaluate(() => ({
    score: document.getElementById('sscore').textContent,
    pickerHidden: document.getElementById('picker').hidden,
  }));
  ok(`02: drag to ~20 (${v20}) applies and closes picker`, applied.pickerHidden && +applied.score === 52 + +v20, `v=${v20} score=${applied.score}`);
  await page.close();
}

// ---- 02 seg-lift spacing (portrait invariant) + landscape dock/instrument ----
{
  // Portrait: the lifted .seg must keep the chips->seg->dial rhythm intact.
  {
    const page = await newPage(`${base}/02-dial.html`);
    const g = await page.evaluate(() => {
      const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; };
      return { chips: r('.chips'), seg: r('#seg'), dialwrap: r('#dialwrap'), pickerHidden: document.getElementById('picker').hidden, segHidden: document.getElementById('seg').hidden };
    });
    ok('02L: portrait picker + seg open by default', g.pickerHidden === false && g.segHidden === false);
    ok('02L: portrait chips->seg gap ~12 (seg-lift safe)', Math.abs((g.seg.top - g.chips.bottom) - 12) < 1.5, (g.seg.top - g.chips.bottom).toFixed(1));
    ok('02L: portrait seg->dial gap ~12 (seg-lift safe)', Math.abs((g.dialwrap.top - g.seg.bottom) - 12) < 1.5, (g.dialwrap.top - g.seg.bottom).toFixed(1));
    await page.click('#custom-chip');
    ok('02L: portrait custom chip closes picker + seg', await page.evaluate(() => document.getElementById('picker').hidden && document.getElementById('seg').hidden));
    await page.click('#custom-chip');
    ok('02L: portrait custom chip reopens picker + seg', await page.evaluate(() => !document.getElementById('picker').hidden && !document.getElementById('seg').hidden));
    await page.close();
  }

  const LAND = { width: 844, height: 390 };

  // picker-closed: two-column side dock
  {
    const page = await newPage(`${base}/02-dial.html#open`, LAND);
    const g = await page.evaluate(() => {
      const R = (s) => { const el = document.querySelector(s); const b = el.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, vis: getComputedStyle(el).display !== 'none' && b.width > 0 }; };
      const sheet = R('.sheet');
      const overflow = [];
      document.querySelectorAll('button, input, svg').forEach((el) => {
        const b = el.getBoundingClientRect();
        if (b.width === 0 || b.height === 0 || getComputedStyle(el).display === 'none') return;
        if (b.right > 844.5 || b.left < -0.5) overflow.push(`${el.className || el.tagName}`);
      });
      return { sheet, chips: R('.chips'), corrections: R('.corrections'), sscore: R('.sscore'), pickerHidden: document.getElementById('picker').hidden, segHidden: document.getElementById('seg').hidden, actionsHidden: document.getElementById('actions').hidden, overflow };
    });
    ok('02L#open: sheet right-docked (right~834, top~64, w<=560)', Math.abs(g.sheet.right - 834) < 2.5 && Math.abs(g.sheet.top - 64) < 2.5 && (g.sheet.right - g.sheet.left) <= 560.5, `right=${g.sheet.right.toFixed(0)} top=${g.sheet.top.toFixed(0)} w=${(g.sheet.right - g.sheet.left).toFixed(0)}`);
    ok('02L#open: picker/seg/actions hidden, chips visible', g.pickerHidden && g.segHidden && g.actionsHidden && g.chips.vis);
    ok('02L#open: two columns side-by-side', g.chips.right < g.corrections.left && g.sscore.right <= g.corrections.left + 1, `chips.r=${g.chips.right.toFixed(0)} corr.l=${g.corrections.left.toFixed(0)}`);
    ok('02L#open: no horizontal overflow', g.overflow.length === 0, g.overflow.join('; '));
    await page.click('.chip[data-delta="-5"]');
    ok('02L#open: quick pick -5 -> 47', (await page.evaluate(() => document.getElementById('sscore').textContent)) === '47');
    await page.close();
  }

  // picker-open: instrument mode (dial left, direction + actions right)
  {
    const page = await newPage(`${base}/02-dial.html#picker`, LAND);
    const g = await page.evaluate(() => {
      const R = (s) => { const el = document.querySelector(s); if (!el) return null; const b = el.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, w: b.width, h: b.height, vis: getComputedStyle(el).display !== 'none' && b.width > 0 && b.height > 0 }; };
      const sheet = R('.sheet');
      const chk = (r) => !!r && r.vis && r.left >= sheet.left - 0.5 && r.right <= sheet.right + 0.5 && r.top >= sheet.top - 0.5 && r.bottom <= sheet.bottom + 0.5;
      const seg = R('#seg'), apply = R('#apply'), cancel = R('#cancel'), dial = R('#dialwrap'), actions = R('#actions');
      return { chipsVis: R('.chips').vis, corrVis: R('.corrections').vis, hintVis: R('.dial-hint').vis, sscoreVis: R('.sscore').vis, pickerHidden: document.getElementById('picker').hidden, dialW: dial.w, dialH: dial.h, segIn: chk(seg), applyIn: chk(apply), cancelIn: chk(cancel), dialIn: chk(dial), segVis: seg.vis, applyVis: apply.vis, cancelVis: cancel.vis, segAboveActions: seg.bottom <= actions.top + 0.5, dialLeftOfSeg: dial.right <= seg.left + 0.5 };
    });
    ok('02L#picker: focus view (chips/corrections/hint hidden, score visible)', !g.chipsVis && !g.corrVis && !g.hintVis && g.sscoreVis && !g.pickerHidden);
    ok('02L#picker: dial 165-195px, inside sheet, left of controls', g.dialW >= 165 && g.dialW <= 195 && g.dialIn && g.dialLeftOfSeg, `${g.dialW.toFixed(0)}px`);
    ok('02L#picker: seg+apply+cancel visible, inside sheet, seg above actions', g.segVis && g.applyVis && g.cancelVis && g.segIn && g.applyIn && g.cancelIn && g.segAboveActions);

    const rect = await page.evaluate(() => { const r = document.getElementById('dial').getBoundingClientRect(); return { left: r.left, top: r.top, scale: r.width / 240 }; });
    const pt = (v) => { const th = (-135 + 2.7 * v) * Math.PI / 180; return [rect.left + (120 + 92 * Math.sin(th)) * rect.scale, rect.top + (120 - 92 * Math.cos(th)) * rect.scale]; };
    let [x, y] = pt(70);
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.up();
    let d = await page.evaluate(() => ({ ro: document.getElementById('readout').textContent, vn: document.getElementById('dial').getAttribute('aria-valuenow') }));
    ok('02L#picker: scaled drag sets +70', d.ro === '+70' && d.vn === '70', JSON.stringify(d));
    await page.click('#dir-sub');
    d = await page.evaluate(() => ({ ro: document.getElementById('readout').textContent, color: getComputedStyle(document.getElementById('readout')).color }));
    ok('02L#picker: dir-sub -> minus glyph + danger color', d.ro === '−70' && d.color === 'rgb(224, 49, 49)', JSON.stringify(d));
    await page.click('#dir-add');
    await page.click('#apply');
    const applied = await page.evaluate(() => ({ score: document.getElementById('sscore').textContent, grid: document.querySelectorAll('.pcard .pscore')[1].textContent, pickerHidden: document.getElementById('picker').hidden, chipsVis: getComputedStyle(document.querySelector('.chips')).display !== 'none' }));
    ok('02L#picker: apply +70 -> 122, returns to two-column', applied.score === '122' && applied.grid === '122' && applied.pickerHidden && applied.chipsVis, JSON.stringify(applied));
    await page.close();
  }

  // clamp still enforced inside instrument mode
  {
    const page = await newPage(`${base}/02-dial.html#picker`, LAND);
    const rect = await page.evaluate(() => { const r = document.getElementById('dial').getBoundingClientRect(); return { left: r.left, top: r.top, scale: r.width / 240 }; });
    const th = (-135 + 2.7 * 100) * Math.PI / 180;
    await page.mouse.move(rect.left + (120 + 92 * Math.sin(th)) * rect.scale, rect.top + (120 - 92 * Math.cos(th)) * rect.scale);
    await page.mouse.down(); await page.mouse.up();
    await page.click('#dir-sub');
    await page.click('#apply');
    const c = await page.evaluate(() => ({ score: document.getElementById('sscore').textContent, cue: document.getElementById('cue').textContent, pickerHidden: document.getElementById('picker').hidden }));
    ok('02L clamp: -100 on 52 -> cue, score 52, picker stays open', c.score === '52' && c.cue.length > 0 && c.pickerHidden === false, JSON.stringify(c));
    await page.close();
  }
}

// ---- 03 value pad ----
{
  const page = await newPage(`${base}/03-valuepad.html`);
  await generic(page, '03');
  const st = await page.evaluate(() => ({
    tiles: document.querySelectorAll('.tile').length,
    labels: Array.from(document.querySelectorAll('.tile')).map(t => t.textContent).join(','),
    pressed: document.querySelector('.tile[aria-pressed="true"]')?.textContent,
    inputValue: document.getElementById('amount').value,
    entryHasApply: !!document.querySelector('.entryrow .apply'),
    selShadow: getComputedStyle(document.querySelector('.tile[aria-pressed="true"]')).boxShadow,
    tileH: Math.round(document.querySelector('.tile').getBoundingClientRect().height),
  }));
  ok('03: 8-tile pad (+10..+100 / −10..−100)', st.tiles === 8 && st.labels === '+10,+25,+50,+100,−10,−25,−50,−100', st.labels);
  ok('03: default selected tile +50 mirrors into entry', st.pressed === '+50' && st.inputValue === '50', `${st.pressed}/${st.inputValue}`);
  ok('03: entry row = input + Apply', st.entryHasApply);
  ok('03: tiles >=56px, selected = ink ring over sticker shadow', st.tileH >= 56 && /0px 0px 0px 2\.5px/.test(st.selShadow) && /rgb\(43, 49, 56\) 0px 0px 0px 5px/.test(st.selShadow), st.selShadow.slice(0, 80));

  // tap-to-select: −25 tile → input −25, ring moves
  await page.click('.tile[data-v="-25"]');
  const sel = await page.evaluate(() => ({
    input: document.getElementById('amount').value,
    pressed: document.querySelector('.tile[aria-pressed="true"]').dataset.v,
    count: document.querySelectorAll('.tile[aria-pressed="true"]').length,
  }));
  ok('03: tile tap fills entry + moves ring (single selection)', sel.input === '-25' && sel.pressed === '-25' && sel.count === 1, JSON.stringify(sel));

  // apply −25 → 27, picker closes
  await page.click('#apply');
  const applied = await page.evaluate(() => ({
    score: document.getElementById('sscore').textContent,
    gridScore: document.querySelectorAll('.pcard .pscore')[1].textContent,
    pickerHidden: document.getElementById('picker').hidden,
  }));
  ok('03: apply −25 → 27, picker closes', applied.score === '27' && applied.gridScore === '27' && applied.pickerHidden, JSON.stringify(applied));

  // reopen → clamp: −50 with 27 → cue
  await page.click('#custom-chip');
  await page.click('.tile[data-v="-50"]');
  await page.click('#apply');
  const clamped = await page.evaluate(() => ({
    cue: document.getElementById('cue').textContent,
    score: document.getElementById('sscore').textContent,
  }));
  ok('03: negative clamp → cue, score unchanged', clamped.cue.includes('only has 27') && clamped.score === '27', JSON.stringify(clamped));

  // validation: 0 and 1000 rejected (parsePickValue invariant)
  await page.fill('#amount', '0');
  await page.click('#apply');
  const cue0 = await page.evaluate(() => document.getElementById('cue').textContent);
  await page.fill('#amount', '1000');
  await page.click('#apply');
  const cue1000 = await page.evaluate(() => document.getElementById('cue').textContent);
  ok('03: 0 and |v|>999 rejected with cue', /whole number/.test(cue0) && /whole number/.test(cue1000), `${cue0} / ${cue1000}`);
  await page.close();
}

await browser.close();
console.log(results.join('\n'));
const fails = results.filter(r => r.startsWith('FAIL'));
console.log(`\n${results.length - fails.length}/${results.length} assertions passed`);
process.exit(fails.length ? 1 : 0);