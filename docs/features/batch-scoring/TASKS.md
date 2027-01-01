# Batch scoring — TASKS

Resume checklist, worked top-down. A task is DONE only when its verify command
passes. Plan: `PLAN.md` (all 7 decisions approved 2026-12-26; D-29 adopted
2026-12-31). Design spec: `design/05-odometer.html`.

- [x] 0. Adoption stamp — `design/05-odometer.html` (ADOPTED header), DESIGN.md
      v1.10 conventions + change log, D-29 in DECISIONS.md, PLAN.md design
      reference updated.
      Verify: `grep -c "D-29" docs/DECISIONS.md && grep -c "v1.10" docs/design/DESIGN.md && ls docs/features/batch-scoring/design/05-odometer.html`
- [x] 1. `app/src/domain/revolve.ts` + `revolve.test.ts` — pure math ported
      from the prototype: `PER_TURN = 20`, `posOf`, `thetaOf`, spin
      accumulation (float accumulator + 1-point integer snap, UNBOUNDED — no
      session cap), composed clamp preview (D-26 floor on commit; negatives-off
      only). Table-driven vitest.
      Verify: `cd app && npx vitest run src/domain/revolve.test.ts`
- [x] 2. `app/src/components/RevolveDial.tsx` — SVG render (20 ticks, major
      every 5, `--dial-track` full-ring track, within-lap progress arc + full
      ring on completed laps, handle at within-lap position, sign-colored) +
      RELATIVE pointer drag (±180° wrap normalization, `(d/360)*PER_TURN`,
      float accumulator, integer snap, unbounded); emits spin deltas via
      callback; slider aria keyed to composed value (no min/max); pointer-only
      (accepted limitation, D-29).
      Verify: `cd app && npm run typecheck && npm run lint`
- [x] 3. `GameScreen.tsx` composed sheet — `draftDelta` state (reset on
      openSheet/closeSheet); quick-pick chips + ±1 stepper feed the draft (no
      immediate commit); ↺ reset ghost chip (`reset-<name>`, disabled at 0);
      composed hero `current → projected` + signed badge (`draft-preview`);
      Apply (`draft-apply`, label `Apply ±N`, disabled at draft 0 OR composed
      clamp-to-0 OR `mutationPending`); submit via `applyDelta` return-gate
      (close + success only when true); clamp cue preserved.
      Verify: `cd app && npm run typecheck && npm run lint && npx vitest run`
- [x] 4. Remove `CustomDeltaPicker.tsx` + dead CSS (`delta-picker`,
      `dial-hint`, `delta-actions`; KEEP `.seg`/`.seg-btn` — Templates +
      NewGame use them — and `--dial-track`); RevolveDial reuses
      `.dialwrap`/`.dial-readout`; composed Apply takes `.apply`; landscape
      dock rows (segment removed, stepper row, Apply right column; D-28
      sizing 210px portrait / 180px landscape; no-scroll is the arbiter).
      Verify: `cd app && npm run build`
- [x] 5. Toast component (`toast`, `toast-undo` testids) — top-center under
      header, sticker styling + D-14 clear space, `role="status"`,
      "✓ +17 applied to Alice · Undo", 5s auto-dismiss, inline Undo =
      latest-event semantics (`undo(player)`), replaced by a new submit;
      wired to committed submits only.
      Verify: `cd app && npm run typecheck && npm run lint && npm run build`
- [x] 6. E2E migration — `helpers.ts` submit helper (open → draft → Apply →
      toast); migrate all 13 affected specs to draft→submit (`custom-delta`,
      `scoring`, `corrections`, `rapid-taps`, `sessions`, `offline`,
      `wake-lock`, `game-config`, `game-lifecycle`, `rounds`, `history`,
      `starting-score`, `per-game-picks`; `quick-picks`/`templates` untouched);
      zero-clamp case (`custom-delta.spec.ts:166-189`) → Apply disabled + cue
      + no event. Adapted, never weakened/deleted.
      Verify: `cd app && npx playwright test`
- [x] 7. New e2e — composed flow (chips+dial+stepper → one event → toast),
      toast inline Undo reverts, revolve spin accumulation (1.5 revs = +30),
      unbounded draft (spin +115 keeps +115), no direction segment present.
      Verify: `cd app && npx playwright test`
- [x] 8. Full green — typecheck, lint, vitest (≥187 baseline; re-record),
      full playwright suite, build.
      Verify: `cd app && npm run check && npm run build`

## Session log

### 2026-12-31 — implementation complete (tasks 0–8)

All tasks DONE. Final state: `npm run check` green end-to-end — typecheck ✓,
lint ✓, vitest **223 passed** (187 baseline + 36 new `revolve.test.ts`),
playwright **121 passed** (117 migrated/kept + 4 new
`composed-scoring.spec.ts`), `npm run build` ✓ (385.76 kB / gzip 115.63 kB).

Notes for the reviewer:

- **Step 6/7 migration surface** was larger than the plan's 13-spec estimate
  in one spot: `sessions`, `game-lifecycle`, `starting-score`, `rounds`,
  `history`, `per-game-picks` all needed the draft→apply pattern; the
  scripted chip→close replacements (rounds: 17, history: 8) kept event counts
  identical because every old chip cycle was already one event.
- **History testids are `event.seq`-based** (append order), not display order
  — `event-item-N`/`event-delta-N` assertions had to be re-derived per spec
  when composed bundles changed event counts (e.g. sessions reload test:
  3 events → 2, Alice's 5+10 now ONE +15 event).
- **Two e2e bugs found + fixed during migration** (not app bugs):
  1. `spinDial` measured the dial mid-slide-in (top-docked sheet can park it
     above the viewport, measured y ≈ −410) → box-settle loop before dragging.
  2. `createStartedGame` with empty opts doesn't wait for the game URL —
     `startDialGame` in composed-scoring waits explicitly (stale-hash gameId
     made the custom_delta override no-op).
- **Zero-edge behavior pinned in tests**: draft that clamps to 0 disables
  Apply and appends nothing (scoring clamp test, custom-delta test 4);
  clamped nonzero commits the clamped amount with cue + `Apply ±N` label
  (per-game-picks, custom-delta test 3).
- **Landscape grid** collapsed 7→6 rows (direction `.seg` gone); `.revolve`
  uses `display: contents` to join the sheet grid; toast is `position: fixed`
  with `pointer-events: none` (+ auto on `.toast-undo`) so it outlives the
  closing sheet without intercepting taps.
- Stepper buttons carry new testids `step-minus-<name>`/`step-plus-<name>`;
  shared helpers `spinDial`/`applyDraft`/`scoreWithChips`/`setGameCustomDelta`
  live in `e2e/helpers.ts`.
- No commits made (per orchestrator rules) — diff vs HEAD is the review unit.

### 2026-01-01 — reviewer pass (cycle 1 of max 2): GO ×2, findings fixed

Two reviewer subagent passes (src split from e2e after the first hit the turn
cap mid-CSS): **verdict GO on both, zero MAJOR findings.**

Fixed in cycle 1 (all re-verified: typecheck ✓ lint ✓ vitest 223 ✓
playwright 121 ✓):

- **src M1** — hero rendered negative totals/projections with ASCII hyphen:
  added `fmt` helper (U+2212, no plus) for `.sheet-hero` figures
  (`GameScreen.tsx`).
- **src M2** — negative quick-pick chips now render via `sgn()` (U+2212;
  `parsePickValue` rejects 0 so the −0 edge is unreachable); updated the one
  chip-text assertion (`per-game-picks.spec.ts:119` → "−5").
- **src N5** — hero gained the prototype's `role="status" aria-live="polite"`
  (draft changes announced to screen readers).
- **src N6** — `commitDelta` documents the negatives-off ⇒ total ≥ 0
  invariant (D-26 gate owns it).
- **e2e M1** — sessions reload test regained its second delta assertion
  (Bob's post-reload `event-delta-2 "+5"`).
- **e2e N1/N3/N4** — dead `scoreWithChips` helper deleted; `spinDial` settle
  loop now throws instead of silently proceeding with a moving box; ghost
  reset button got a ≥48px height assertion in the two-chip layout test.

Deferred (noted, not fixed — prototype-inherited or consistent-with-existing):
src N1 (pointer-capture hardening — lifecycle byte-matches the approved
prototype), N2 (dial not `disabled` during `mutationPending` — harmless, Apply
is gated), N3 (`wrapDegrees` out-of-contract hardening — per-move contract +
tests pin it), N4 (`sgn` duplication — cosmetic), N7 (landscape 8px chip gap
vs D-14 wording — line-for-line port of the approved prototype dock;
portrait keeps 12px); e2e N2 (`setGameCustomDelta` silent no-op on missing
row — fails loudly downstream, matches `setGameQuickPicks` pattern).

Reviewer's "could not verify": pixel-level no-scroll at 390×844 / 844×390 has
no machine-checkable e2e assertion anywhere in app/e2e (structural estimate +
D-28 precedent only) — candidates: add a scrollHeight/no-scroll assertion in a
follow-up.
