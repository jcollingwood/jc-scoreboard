// Template-picker layout/behavior harness (round 2 — post-feedback structure).
// Run: node check-layout.mjs   (from this directory; needs playwright)
// Checks: 390px overflow, tap targets, shadow clearance, chip metrics,
// sheet z-order, review hooks — plus the NEW structure: name-only tiles,
// bottom viewing section, removed controls absent, Custom state wiring.
// Round 3 (2026-12-18): 02 approved as the canonical selection flow for ALL
// library sizes (threshold retired); added the 05 Home-screen entry block
// (generic checks + menu placement + read).
import { chromium } from 'playwright';

const base = 'file:///home/joel/workspaces/jc-scoreboard/docs/design/explore/template-picker';
const results = [];
const ok = (name, cond, detail = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);

const browser = await chromium.launch();

async function newPage(url) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(url);
  await page.waitForTimeout(400); // let sheet transitions settle
  return page;
}

// Shared in-page helpers (injected per page).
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
  // transform-free layout rect (offset accumulation) — rotation must not
  // inflate measured gaps (DESIGN.md mandates ±0.5° sticker tilts).
  window.__lrect = function (el) {
    var x = 0, y = 0, n = el;
    while (n && n !== document.body) {
      x += n.offsetLeft; y += n.offsetTop;
      n = n.offsetParent;
    }
    return { left: x, top: y, right: x + el.offsetWidth, bottom: y + el.offsetHeight };
  };
  // overlay context: elements inside an open sheet/overlay sit over the scrim;
  // shadow-clearance does not apply across the scrim to background content.
  window.__ctx = function (el) {
    var s = el.closest('.sheet'), o = el.closest('.overlay');
    if (s && window.__vis(s)) return 'sheet';
    if (o && window.__vis(o)) return 'overlay';
    return null;
  };
`;

async function generic(page, label) {
  await page.evaluate(HELPERS);

  // 1. no horizontal overflow: every visible control inside 0..390
  const overflow = await page.evaluate(() => {
    const bad = [];
    document.querySelectorAll('button, input').forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || !window.__vis(el)) return;
      if (r.left < -0.5 || r.right > 390.5) bad.push(`${el.className || el.tagName} [${r.left.toFixed(1)},${r.right.toFixed(1)}]`);
    });
    return bad;
  });
  ok(`${label}: no horizontal overflow`, overflow.length === 0, overflow.join('; '));

  // 2. tap targets: visible buttons/inputs >= 48px tall, >= 44px wide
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

  // 3. sticker-shadow clear space (layout rects, cross-scrim pairs skipped)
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

  // 4. mini chips >= 40x32 and single row (a 2-row wrap measures ~72px)
  const chips = await page.evaluate(() => {
    const bad = [];
    document.querySelectorAll('.mini').forEach(el => {
      if (!window.__vis(el)) return;
      const r = el.getBoundingClientRect();
      if (r.width < 39.5 || r.height < 31.5) bad.push(`mini ${r.width.toFixed(0)}x${r.height.toFixed(0)}`);
    });
    document.querySelectorAll('.minis').forEach(el => {
      if (!window.__vis(el)) return;
      const r = el.getBoundingClientRect();
      if (r.height > 40) bad.push(`minis wrap to ${r.height.toFixed(0)}px`);
      if (el.scrollWidth > el.clientWidth + 0.5) bad.push('minis overflow');
    });
    return bad;
  });
  ok(`${label}: mini chips >=40x32, single row`, chips.length === 0, chips.join('; '));
}

// ---- 01 ----
{
  const page = await newPage(`${base}/01-inline-grid.html`);
  await generic(page, '01');
  const st = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('.tcard'));
    const names = cards.map(c => c.querySelector('.tname').textContent);
    // name-only tiles: no chip/leader elements inside any tile
    const tileConfig = cards.filter(c => c.querySelector('.mini, .minis, .leader, .tag')).length;
    const pressed = cards.filter(c => c.getAttribute('aria-pressed') === 'true');
    const cs = pressed[0] ? getComputedStyle(pressed[0]) : null;
    // Custom tile: present, last, visually identical (solid border, no dashed)
    const custom = cards.find(c => c.dataset.t === 'custom');
    const customBorder = custom ? getComputedStyle(custom).borderStyle : 'none';
    const othersBorder = [...new Set(cards.filter(c => c !== custom).map(c => getComputedStyle(c).borderStyle))];
    // removed controls absent
    const bodyText = document.body.textContent;
    const btnTexts = Array.from(document.querySelectorAll('button')).map(b => b.textContent.trim());
    const templateCard = cards[0].closest('.card');
    const removed = {
      customize: btnTexts.some(t => /customize/i.test(t)),
      byHand: /set picks by hand/i.test(bodyText),
      manage: btnTexts.some(t => /manage templates/i.test(t)),
      addcardInTemplateCard: !!templateCard.querySelector('.addcard'),
    };
    // bottom viewing section: present, preset state visible on load (Classic)
    const tview = document.getElementById('tview');
    const vp = document.getElementById('view-preset');
    const vc = document.getElementById('view-custom');
    return {
      tileCount: cards.length, names: names.join(','), tileConfig,
      pressedCount: pressed.length, pressedName: pressed[0] ? pressed[0].querySelector('.tname').textContent : '',
      shadow: cs ? cs.boxShadow : 'none',
      gridGap: getComputedStyle(document.querySelector('.tgrid')).gap,
      customLast: cards[cards.length - 1] === custom,
      customBorder, othersBorder: othersBorder.join(','),
      removed,
      tviewPresent: !!tview,
      presetVisible: vp && !vp.hidden, customHiddenOnLoad: vc && vc.hidden,
      vName: document.getElementById('v-name').textContent,
      vChipCount: document.querySelectorAll('#v-chips .mini').length,
      vLeader: document.getElementById('v-leader').textContent,
      saveAsCount: btnTexts.filter(t => /save as template/i.test(t)).length,
    };
  });
  ok('01: 7 name-only tiles (6 library + Custom last)', st.tileCount === 7 && st.names === 'Classic,Cornhole,Basketball,Golf,Penalty,My picks,Custom' && st.customLast, st.names);
  ok('01: tiles contain NO config elements (no chips/leader/tags)', st.tileConfig === 0, `${st.tileConfig} tiles with config`);
  ok('01: Custom tile visually identical (solid border like others)', st.customBorder === 'solid' && st.customBorder === st.othersBorder, `${st.customBorder} vs ${st.othersBorder}`);
  ok('01: removed controls absent (Customize / by-hand / Manage / dashed card)', !st.removed.customize && !st.removed.byHand && !st.removed.manage && !st.removed.addcardInTemplateCard, JSON.stringify(st.removed));
  ok('01: exactly one selected card (Classic, preselected)', st.pressedCount === 1 && st.pressedName === 'Classic', st.pressedName);
  ok('01: selected = 2.5px ink ring at 2.5px offset (box-shadow spread)', /0px 0px 0px 2\.5px/.test(st.shadow) && /rgb\(43, 49, 56\) 0px 0px 0px 5px/.test(st.shadow), st.shadow);
  ok('01: grid gap 12px', st.gridGap === '12px', st.gridGap);
  ok('01: bottom viewing section present, preset state on load (Classic)', st.tviewPresent && st.presetVisible && st.customHiddenOnLoad && st.vName === 'Classic' && st.vChipCount === 3 && st.vLeader === 'High', `${st.vName} ${st.vChipCount} chips "${st.vLeader}"`);
  ok('01: "Save as template…" ghost exists exactly once (Custom state)', st.saveAsCount === 1, `${st.saveAsCount}`);

  // Custom tile → manual controls state
  await page.click('.tcard[data-t="custom"]');
  const cust = await page.evaluate(() => ({
    presetHidden: document.getElementById('view-preset').hidden,
    customVisible: !document.getElementById('view-custom').hidden,
    qchips: document.querySelectorAll('#view-custom .qchip').length,
    negPressedDanger: (() => { const c = document.querySelector('#view-custom .qchip.neg[aria-pressed="true"]'); return c ? getComputedStyle(c).backgroundColor : ''; })(),
    addrow: !!document.querySelector('#view-custom .addrow input') && !!document.querySelector('#view-custom .addbtn'),
    seg: Array.from(document.querySelectorAll('#view-custom .seg button')).map(b => b.textContent + '=' + b.getAttribute('aria-pressed')).join(','),
    saveAs: Array.from(document.querySelectorAll('#view-custom button')).some(b => /save as template/i.test(b.textContent)),
    pressedTile: document.querySelector('.tcard[aria-pressed="true"]').dataset.t,
  }));
  ok('01: Custom tile → viewing section switches to manual controls', cust.presetHidden && cust.customVisible && cust.pressedTile === 'custom');
  ok('01: Custom state = chips + add-row + segmented + Save-as ghost', cust.qchips === 5 && cust.addrow && cust.seg === 'Highest=true,Lowest=false,Off=false' && cust.saveAs, `${cust.qchips} chips; seg ${cust.seg}`);
  ok('01: Custom pressed negative chip = danger fill', cust.negPressedDanger === 'rgb(224, 49, 49)', cust.negPressedDanger);

  // back to a preset → read-only state with its config
  await page.click('.tcard[data-t="golf"]');
  const golf = await page.evaluate(() => ({
    presetVisible: !document.getElementById('view-preset').hidden,
    name: document.getElementById('v-name').textContent,
    leader: document.getElementById('v-leader').textContent,
  }));
  ok('01: preset tile → read-only config (Golf, Low)', golf.presetVisible && golf.name === 'Golf' && golf.leader === 'Low', `${golf.name} "${golf.leader}"`);
  await page.close();
}

// ---- 02 default (sheet open) ----
{
  const page = await newPage(`${base}/02-sheet-picker.html`);
  await generic(page, '02');
  const st = await page.evaluate(() => {
    const phone = document.getElementById('phone');
    const scrim = document.getElementById('scrim');
    const sheet = document.querySelector('.sheet');
    const zS = getComputedStyle(scrim), zSh = getComputedStyle(sheet);
    const sr = sheet.getBoundingClientRect();
    const rows = Array.from(document.querySelectorAll('.trow')).filter(r => r.style.display !== 'none');
    const names = rows.map(r => r.querySelector('.tname').textContent);
    // name-only rows: no chip/leader elements in any row
    const rowConfig = rows.filter(r => r.querySelector('.mini, .minis, .leader')).length;
    // Preset tag: presets only
    const tagged = rows.filter(r => r.querySelector('.tag')).map(r => r.querySelector('.tname').textContent);
    const pressed = rows.filter(r => r.getAttribute('aria-pressed') === 'true');
    const search = document.getElementById('search');
    const label = document.querySelector('.field-label');
    const gap = search.getBoundingClientRect().top - label.getBoundingClientRect().bottom;
    // chooserow: name + caret only; viewing section below it
    const chooserow = document.getElementById('chooserow');
    const tview = document.getElementById('tview');
    const cr = chooserow.getBoundingClientRect(), tr = tview.getBoundingClientRect();
    const screenText = document.querySelector('.screen').textContent;
    return {
      open: phone.classList.contains('sheet-open'),
      scrimOp: zS.opacity, scrimZ: zS.zIndex, sheetZ: zSh.zIndex,
      sheetInFrame: sr.top >= 0 && sr.bottom <= 844 && sr.left >= 0 && sr.right <= 390,
      rowCount: rows.length, names: names.join(','), rowConfig, tagged: tagged.join(','),
      pressedCount: pressed.length, pressedName: pressed[0] ? pressed[0].querySelector('.tname').textContent : '',
      searchGap: gap,
      rowHeights: rows.map(r => Math.round(r.getBoundingClientRect().height)),
      chooserowConfig: chooserow.querySelectorAll('.mini, .minis, .leader').length,
      chooserowName: document.getElementById('c-name').textContent,
      tviewBelowChooserow: tr.top >= cr.bottom - 1,
      tviewPreset: !document.getElementById('view-preset').hidden && document.getElementById('v-name').textContent,
      removedOnScreen: { customize: /customize/i.test(screenText), byHand: /set picks by hand/i.test(screenText) },
    };
  });
  ok('02: sheet open by default over scrim', st.open && st.scrimOp === '1');
  ok('02: sheet z above scrim', Number(st.sheetZ) > Number(st.scrimZ), `sheet ${st.sheetZ} vs scrim ${st.scrimZ}`);
  ok('02: sheet inside 390x844 frame', st.sheetInFrame);
  ok('02: 8 name-only rows: presets, users alphabetical, Custom last', st.rowCount === 8 && st.names === 'Classic,Cornhole,Basketball,Golf,Penalty,Dog walk points,My picks,Custom' && st.rowConfig === 0, st.names);
  ok('02: "Preset" tag on presets only', st.tagged === 'Classic,Cornhole,Basketball,Golf,Penalty', st.tagged);
  ok('02: Classic row selected (ring+✓)', st.pressedCount === 1 && st.pressedName === 'Classic');
  ok('02: search label >=12px above input', st.searchGap >= 11.5, st.searchGap.toFixed(1) + 'px');
  ok('02: all rows >=56px', st.rowHeights.every(h => h >= 55.5), st.rowHeights.join(','));
  ok('02: chooserow name-only (no chips/leader), shows Classic', st.chooserowConfig === 0 && st.chooserowName === 'Classic');
  ok('02: bottom viewing section below chooserow, preset state (Classic)', st.tviewBelowChooserow && st.tviewPreset === 'Classic', String(st.tviewPreset));
  ok('02: Customize / by-hand controls removed from New Game screen', !st.removedOnScreen.customize && !st.removedOnScreen.byHand, JSON.stringify(st.removedOnScreen));
  await page.fill('#search', 'gol');
  await page.waitForTimeout(100);
  const filt = await page.evaluate(() => Array.from(document.querySelectorAll('.trow')).filter(r => r.style.display !== 'none').map(r => r.querySelector('.tname').textContent));
  ok('02: search "gol" filters to Golf', filt.length === 1 && filt[0] === 'Golf', filt.join(','));
  await page.fill('#search', '');
  // Custom row → chooserow + viewing section update, sheet closes
  await page.click('.trow[data-t="custom"]');
  await page.waitForTimeout(300);
  const cust = await page.evaluate(() => ({
    closed: !document.getElementById('phone').classList.contains('sheet-open'),
    chooserowName: document.getElementById('c-name').textContent,
    customVisible: !document.getElementById('view-custom').hidden,
    presetHidden: document.getElementById('view-preset').hidden,
    saveAs: Array.from(document.querySelectorAll('#view-custom button')).some(b => /save as template/i.test(b.textContent)),
  }));
  ok('02: Custom row → chooserow "Custom" + manual-controls viewing state', cust.closed && cust.chooserowName === 'Custom' && cust.customVisible && cust.presetHidden && cust.saveAs, JSON.stringify(cust));
  await page.close();
}

// ---- 02 #closed ----
{
  const page = await newPage(`${base}/02-sheet-picker.html#closed`);
  await generic(page, '02#closed');
  const st = await page.evaluate(() => ({
    open: document.getElementById('phone').classList.contains('sheet-open'),
    chooserowH: document.getElementById('chooserow').getBoundingClientRect().height,
    chooserowName: document.getElementById('c-name').textContent,
    tviewVisible: window.__vis(document.getElementById('tview')),
    vName: document.getElementById('v-name').textContent,
  }));
  ok('02#closed: sheet closed, chooser row + viewing section visible', !st.open && st.chooserowH >= 56 && st.chooserowName === 'Classic' && st.tviewVisible && st.vName === 'Classic', `chooserow ${st.chooserowH.toFixed(0)}px`);
  await page.close();
}

// ---- 03 default ----
{
  const page = await newPage(`${base}/03-manage.html`);
  await generic(page, '03');
  const st = await page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('.trow'));
    const names = rows.map(r => r.querySelector('.tname').textContent);
    const presetActs = rows.slice(0, 5).map(r => Array.from(r.querySelectorAll('.act')).map(a => a.textContent.trim()).join('+'));
    const userActs = rows.slice(5, 7).map(r => Array.from(r.querySelectorAll('.act')).map(a => a.textContent.trim()).join('+'));
    const addcard = document.querySelector('.addcard');
    const lastRow = rows[rows.length - 1];
    const gap = window.__lrect(addcard).top - window.__lrect(lastRow).bottom; // layout gap (rows carry DESIGN.md tilts)
    const line2Heights = rows.map(r => Math.round(r.querySelector('.line2').getBoundingClientRect().height));
    return { names: names.join(','), presetActs: [...new Set(presetActs)], userActs: [...new Set(userActs)], addGap: gap, addText: addcard.textContent.trim(), line2Heights };
  });
  ok('03: 7 rows, presets in catalog order then users alphabetical', st.names === 'Classic,Cornhole,Basketball,Golf,Penalty,Dog walk points,My picks', st.names);
  ok('03: presets offer Duplicate only', st.presetActs.length === 1 && st.presetActs[0] === 'Duplicate', st.presetActs.join('|'));
  ok('03: user templates offer Edit/Duplicate/Delete', st.userActs.length === 1 && st.userActs[0] === 'Edit+Duplicate+Delete', st.userActs.join('|'));
  ok('03: dashed "New template" card at END, >=12px below last shadowed row', st.addText.includes('New template') && st.addGap >= 11.5, st.addGap.toFixed(1) + 'px');
  ok('03: row line2 single row (Duplicate does not wrap)', st.line2Heights.every(h => h <= 56), st.line2Heights.join(','));
  await page.close();
}

// ---- 03 #confirm ----
{
  const page = await newPage(`${base}/03-manage.html#confirm`);
  await generic(page, '03#confirm');
  const st = await page.evaluate(() => {
    const ov = document.getElementById('overlay');
    const btn = document.getElementById('delconfirm');
    const cs = getComputedStyle(btn);
    return {
      open: ov.classList.contains('open'),
      name: document.getElementById('delname').textContent,
      dangerBg: cs.backgroundColor,
      cancelText: document.getElementById('delcancel').textContent,
    };
  });
  ok('03#confirm: overlay open, message names "Dog walk points"', st.open && st.name.includes('Dog walk points'), st.name);
  ok('03#confirm: danger-filled confirm + ghost Cancel', st.dangerBg === 'rgb(224, 49, 49)' && st.cancelText === 'Cancel', st.dangerBg);
  await page.click('#delcancel');
  await page.waitForTimeout(50);
  ok('03#confirm: Cancel dismisses overlay', await page.evaluate(() => !document.getElementById('overlay').classList.contains('open')));
  await page.close();
}

// ---- 04 ----
{
  const page = await newPage(`${base}/04-editor-sheet.html`);
  await generic(page, '04');
  const st = await page.evaluate(() => {
    const neg = document.querySelector('.qchip.neg[aria-pressed="true"]');
    const pos = Array.from(document.querySelectorAll('.qchip[aria-pressed="true"]')).find(c => !c.classList.contains('neg'));
    const ghost = document.querySelector('.qchip[aria-pressed="false"]');
    const seg = Array.from(document.querySelectorAll('.seg button'));
    const nameGap = document.getElementById('tname').getBoundingClientRect().top - document.querySelector('.field-label').getBoundingClientRect().bottom;
    const sheet = document.querySelector('.sheet');
    const sr = sheet.getBoundingClientRect();
    return {
      negBg: neg ? getComputedStyle(neg).backgroundColor : 'none',
      posBg: pos ? getComputedStyle(pos).backgroundColor : 'none',
      ghostBorder: ghost ? getComputedStyle(ghost).borderStyle : 'none',
      segPressed: seg.map(b => b.textContent + '=' + b.getAttribute('aria-pressed')).join(','),
      nameGap,
      sheetInFrame: sr.top >= 0 && sr.bottom <= 844 && sr.left >= 0 && sr.right <= 390,
      chipsRowH: Math.round(document.querySelector('.qchips').getBoundingClientRect().height),
    };
  });
  ok('04: selected negative chip = danger fill', st.negBg === 'rgb(224, 49, 49)', st.negBg);
  ok('04: selected positive chip = accent fill', st.posBg === 'rgb(24, 100, 171)', st.posBg);
  ok('04: unselected chip = dashed ghost', st.ghostBorder === 'dashed', st.ghostBorder);
  ok('04: segmented Highest selected', st.segPressed === 'Highest=true,Lowest=false,Off=false', st.segPressed);
  ok('04: name label >=12px above input', st.nameGap >= 11.5, st.nameGap.toFixed(1) + 'px');
  ok('04: sheet inside frame, chips single row (>=48px)', st.sheetInFrame && st.chipsRowH >= 48 && st.chipsRowH <= 60, st.chipsRowH + 'px');
  await page.close();
}

// ---- 05 (Home-screen Game templates entry, option A) ----
{
  const page = await newPage(`${base}/05-home-entry.html`);
  await generic(page, '05');
  const st = await page.evaluate(() => {
    const menu = document.querySelector('.home-menu');
    const kids = Array.from(menu.children);
    const entry = menu.querySelector('.tentry');
    const er = entry.getBoundingClientRect();
    return {
      h1: document.querySelector('h1').textContent,
      menuOrder: kids.map(k => k.dataset.slot).join(','),
      entryTag: entry.tagName,
      entryH: Math.round(er.height),
      entryText: entry.textContent.replace(/\s+/g, ' ').trim(),
      games: Array.from(document.querySelectorAll('.list-item-name')).map(n => n.textContent).join(','),
      metas: Array.from(document.querySelectorAll('.list-item-meta')).map(n => n.textContent).join(','),
      qpCardPresent: !!document.querySelector('.qp-card'),
    };
  });
  ok('05: home shell intact (h1 + saved game "Game Night", in progress)', st.h1 === 'JC Scoreboard' && st.games === 'Game Night' && st.metas === 'In progress', `${st.h1} / ${st.games} (${st.metas})`);
  ok('05: menu order = New Game, Game templates, Resume (post-change home; entry before stateful Resume)', st.menuOrder === 'new,templates,resume', st.menuOrder);
  ok('05: entry = full-width >=56px button row reading "Game templates" + caret', st.entryTag === 'BUTTON' && st.entryH >= 55.5 && /^Game templates ▾$/.test(st.entryText), `${st.entryH}px "${st.entryText}"`);
  ok('05: Quick picks card ABSENT (removed by game-templates, user-approved 2026-12-18)', st.qpCardPresent === false, String(st.qpCardPresent));
  await page.close();
}

await browser.close();
console.log(results.join('\n'));
const fails = results.filter(r => r.startsWith('FAIL'));
console.log(`\n${results.length - fails.length}/${results.length} assertions passed`);
process.exit(fails.length ? 1 : 0);