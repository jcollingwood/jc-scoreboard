# Scoring-flow flattening — TASKS

Resume rule: read PLAN.md + `design/01-flat-sheet.html` first — the prototype
IS the spec (conform to it, including its inline JS behavior for `applyDelta`,
the More-options disclosure, and sheet controls). Baseline: the D-27
implementation is uncommitted in the working tree. A task is DONE only when
its Verify passes. Check tasks off top-down.

- [x] 1. GameScreen: retire the "+/−" chip + `customPickerOpen` toggle;
  auto-render `<CustomDeltaPicker>` below the chip row whenever
  `customDeltaEnabled`. Conform sheet head/controls to the prototype (Done in
  head; keep `adjust-sheet` + `sheet-done` testids; remove `chip-custom-*`).
  Verify: `cd app && npm run typecheck && npm run lint`
- [x] 2. GameScreen: "More options" disclosure wrapping Undo + Edit Score —
  collapsed by default, `aria-expanded`, testid `more-options`, reset to
  collapsed on every sheet open; corrections keep their existing testids
  (`undo-<name>`, edit-flow testids).
  Verify: `cd app && npm run typecheck && npm run lint`
- [x] 3. `applyDelta` clamp semantics per prototype (D-28): clamp at the
  player's total + commit the clamped amount + set the standard clamp cue;
  clamped-to-zero appends no event; still returns true only when an event was
  appended (callers close on success only). (e2e for this lands with task 6.)
  Verify: `cd app && npm run typecheck`
- [x] 4. CSS: `.dialwrap` 210px portrait / 180px landscape; two-column
  landscape sheet grid per prototype (left: head/score/chips/More/cue — right:
  seg + dial + Apply); More-options row styling per prototype (flat dashed
  ghost, 48px, caret, muted); remove `.chip-custom` styles; the sheet must not
  need `overflow-y` scrolling at 390×844 or 844×390.
  Verify: `cd app && npm run build`
- [x] 5. CustomDeltaPicker: conform to the prototype — no Cancel (drop or
  make optional `onCancel`), hint/readout per prototype; dial SVG geometry
  unchanged (CX=CY=120, R=92, 270° sweep, 21 ticks).
  Verify: `cd app && npm run typecheck`
- [x] 6. E2E rework: `custom-delta.spec.ts` — dial auto-shown (no chip tap, no
  `chip-custom`), clamp test asserts clamp-at-total + cue per D-28 (and the
  no-event edge when the total is already 0). Update every spec that clicks
  sheet corrections to open More options first: `corrections`,
  `per-game-picks`, `history`, `sessions`, `rapid-taps`, `rounds`,
  `game-lifecycle` (+ `helpers.ts` if needed). Adapt assertions — never
  delete or weaken them.
  Verify: `cd app && npx playwright test --reporter=line` (full suite green)
- [x] 7. No-scroll proof for the APP (throwaway playwright script against the
  running app, then delete the script): portrait 390×844 + landscape 844×390,
  open a custom-delta game's sheet — sheet `scrollHeight ≤ clientHeight + 1`,
  dial fully inside the viewport, landscape dial in a separate column
  (dial.left ≥ chips.right), More-expanded still fits.
  Verify: script prints all-PASS and exits 0
  Result 2026-12-24: ALL-PASS, exit 0 — portrait sheet 689px (no internal
  scroll), inside viewport 76..769, dial 210px @ y 359..569; landscape sheet
  304px, dial 180px @ x 346..526 vs chips.right 330 (separate column);
  More-expanded 749px still fits. Gotcha: wait ~450ms after sheet open —
  the fixed-position rect is mid-entry-animation otherwise. Script deleted.
- [x] 8. Final green gate.
  Verify: `cd app && npm run typecheck && npm run lint && npx vitest run && npx playwright test --reporter=line && npm run build` — all exit 0 (vitest ≥187 passed; full e2e suite passed)
  Result 2026-12-24: all exit 0 — typecheck, lint, vitest 187/187 (13 files),
  playwright 117/117 (59.4s), build clean (42 modules).

## Session log

<!-- subagent tool appends result blocks here (feature param) -->