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

### Round 2 — user-driven refinements (2027-01-01, post-review)

- [x] 9. Fix rapid double-tap double-increment on fine-tune buttons —
      reproduce (desktop + touch Playwright probe), root-cause (hypothesis:
      mobile double-tap synthesis, no `touch-action: manipulation` on sheet
      buttons), fix; no phantom events, N taps = N steps.
      Verify: probe evidence in report; `cd app && npm run typecheck && npm run lint && npx vitest run`
- [x] 10. Fold −1/+1 into the chip row as always-present default options
      (all game formats), deduped vs configured picks, sorted ascending,
      reset ghost last; remove "Fine-tune" label + `.s-val` readout +
      `.stepper` group and its CSS.
      Verify: `cd app && npx playwright test scoring custom-delta` (after task 14) + geometry probe in report
- [x] 11. Replace sheet Done with Cancel beside Apply (Cancel = discard,
      Apply = commit); keep scrim/Esc discard; `sheet-cancel` testid.
      Verify: `cd app && npx playwright test` (after task 14)
- [x] 12. Remove More-options disclosure + its Undo/Edit section + round cue
      ("New points are stamped with Round N") from the sheet; toast Undo
      stays; domain `correct`/`undo` rendering in History stays (legacy).
      Verify: `cd app && npx playwright test` (after task 14)
- [x] 13. Rename "Custom ± scoring" → "Dial scoring" (NewGameScreen sublabel
      + aria-label; testids + internal naming unchanged; "Free scoring"
      preset name untouched — avoids the preset/option name collision).
      Verify: `cd app && npx playwright test game-config templates` (after task 14)
- [x] 14. E2E alignment — retire removed-feature tests (corrections spec,
      undo-after-reload, undo race), update helpers (closePlayerCard),
      label/layout/testid assertions, add Cancel-discard + ±1-defaults +
      no-scroll geometry coverage.
      Verify: `cd app && npm run check`
- [x] 15. Docs — DESIGN.md convention v1.11, D-30 decision entry, TASKS log.
      Verify: grep D-30 in docs/DECISIONS.md; v1.11 in DESIGN.md change log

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

### 2027-01-01 — reviewer pass (cycle 1 of max 2): GO ×2, findings fixed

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

### coder — 2027-01-01T02:10:13.027Z

All done. Final state verified: diff confined to the three permitted files, both probes deleted, dev server stopped, no commits. (`docs/features/batch-scoring/TASKS.md` shows modified but predates this session — I never touched it.)

---

# Report: Scoring-sheet refinements

**Gates:** `typecheck` ✓ · `lint` ✓ 0 errors · `vitest` ✓ 223/223 (14 files) · diff = `GameScreen.tsx`, `index.css`, `NewGameScreen.tsx` only · probes deleted · no commits.

## 1. Double-tap bug — mechanism + evidence
Pre-fix throwaway probe (`probe-doubletap.mjs`, deleted):
- **Desktop** `.click()` ×2 same task: `clickEvents=2, dblclickEvents=0`, badge `+2` — clean, N=N.
- **Touch** (hasTouch, taps ~80ms apart): `clickEvents=2, dblclickEvents=1`, badge `+2` — headless Chromium synthesizes no phantom third click, **but** the button operates inside the double-tap detection pipeline (dblclick fires), and without `touch-action` the browser holds clicks while resolving double-tap-zoom (real iOS Safari: gesture competition / click delay).

**Fix:** `.sheet button { touch-action: manipulation; user-select: none }` (dial svg keeps `touch-action: none`). Removes buttons from double-tap-zoom detection without any dedup logic. **Post-fix** probe against the new ±1 chip: desktop 2 interactions → exactly 2 click events → badge `+2`; touch 2 taps → 2 click events → badge `+2`. **N taps = N steps preserved.**

## 2. Chip row
`chipRowFor()` = deduped ascending union of quick picks ∪ `[-1, +1]`, applied at init and in the loader. Verified live: Penalty → `[−10, −5, −1, +1]`; Classic → `[−1, +1, +5, +10]`; Free scoring (`[]`) → `[−1, +1]`. Fine-tune label, `.s-val`, `.stepper` + CSS removed; chip rendering/testids/aria/handlers untouched; reset ghost stays last. **Note:** real Penalty template is `[-1,-5,-10]` (brief said `[1,5,-5]` — code is authoritative).

## 3. Cancel/Apply
Done removed from `.sheet-head` (name + LeaderMark kept). Cancel (`sheet-cancel`, "Cancel") sits **left** of Apply — DOM order verified `[sheet-cancel, draft-apply]`. Cancel = same `closeSheet` discard path: verified draft discarded, no event, no toast. `draft-apply` testid + toast behavior kept.

## 4. Removals
More-options disclosure, Undo/Edit-score section, and round cue(s) removed; dead state/imports purged (`editingPlayerId`, `saveEdit`, `moreOptionsOpen`, `buildCorrectEvent`, edit-focus effect). Domain `undo`/`saveEdit`, HistoryScreen legacy rendering, toast Undo kept. Lint clean.

## 5. Rename
"Custom ± scoring" → **"Dial scoring"** (sublabel + aria-label), verified live in the Custom-template block (1 sublabel, 1 seg, 0 old remnants). Testids/internal naming and the Free-scoring preset untouched.

## 6. No-scroll verification (probe deleted after)
**20/20 PASS** at 390×844 and 844×390 × {3-pick game, dial-enabled game}:
- Sheet never scrolls: `scrollHeight == clientHeight` everywhere (354/354, 576/576 portrait; 304/304 landscape — chips wrap to 2 rows in the 306px column, as anticipated).
- Page never scrolls and opening the sheet changes nothing (fixed): `docScrollH == docClientH`, `scrollY=0`.
- Chips show `touch-action=manipulation` + `user-select=none`; ghost + dial present where expected. True Free-scoring sheet: `−1 +1` + ghost + dial, 512px portrait, no scroll.

## Layout adjustments
- Landscape `.sheet-adjust` grid 6→5 rows (removed stepper/more/cue/stamp rows); clamp-cue + actions moved up; `min-height: var(--tap-target)` on all `.actions button`.
- `.actions` gained `gap: var(--space-2)`; new `.cancel` rule (dashed muted ghost, 56px).
- Deleted CSS: `.sheet-done`, `.corrections*`, `.sheet-edit`, `.sheet-more*`/`.more-caret`, `.stepper`/`.s-*`, `.sheet-round-cue`, `.sheet-stamp`.

## Flags (judgment calls)
1. **Round cue was two elements** — `sheet-round-cue` ("Recording in Round N") *and* `sheet-stamp` ("New points are stamped with Round N", inside the More-options section). The codebase's own CSS comments call both "round cues" and that section was removed wholesale, so I removed both. Easy to restore if you meant only the first.

### coder — 2027-01-01T02:56:44.087Z

Done. Full report:

## Gates (all green, no commits — HEAD still `4629dec`)
- `npm run check`: typecheck ✓ · lint ✓ · **vitest 223/223** (14 files) · **playwright 125/125** (21 files, ~1.1m)
- `npm run build` ✓ (383 kB JS / 32.6 kB CSS)
- Diff confined to `app/e2e/` (src/ and TASKS.md changes are the prior implementation step, untouched here)

## (a) Deleted tests (features removed — deleted, not weakened)
| Test | Why |
|---|---|
| `corrections.spec.ts` — all 3 tests (free-form edit → `correct` event; sheet undo; undo-after-correction) | Edit-score + in-sheet Undo removed by product decision; whole file deleted |
| `sessions.spec.ts` "undo after reload compensates a pre-reload event" | In-sheet Undo was the only cross-reload undo path; toast Undo is session-scoped by design (still tested in composed-scoring); reload integrity covered by the adjacent resume test. NOTE comment left in file |
| `game-lifecycle.spec.ts` `undo-${name}`/`edit-${name}` count-0 assertions | Testids no longer exist anywhere — assertions would be vacuous; chip-removal assertion kept |
| `scoring.spec.ts` free-form-edit branch of "−1 taps and free-form edits may go negative" | Edit UI gone; retitled "−1 taps may go negative", chip path kept and **strengthened** (reopen → U+2212 hero baseline → fresh −1 tap → "Apply −1" → total `-2`) |

## (a′) Re-purposed tests (assertions preserved, path migrated)
- **`helpers.ts`**: `closePlayerCard` → clicks `sheet-cancel` (all 5 call sites migrate automatically); `openMoreOptions` deleted; new `seedLegacyEvent()` raw-IDB helper.
- **Toast Undo becomes the tested undo path** (it stays per the brief): `history.spec` timeline-undo test, `per-game-picks.spec` penalty test (undo moved *before* the history round-trip — GameScreen unmount takes the toast with it; undo-event history assertions added), `rounds.spec` round-stamp test (now add+15 → toast Undo, both stamped R2; kind-2 assertion `correct`→`add` as the composed event replaced the seeded one), `rapid-taps.spec` double-tap race test (now races `toast-undo` — the surviving race surface).
- **Legacy `correct`/`undo` rendering kept via seeding** (HistoryScreen still renders kind/delta + cross-round note; brief forbids weakening surviving assertions): `history.spec` Timeline test, `starting-score.spec` absolute-total test, `rounds.spec` cross-round note test (toast Undo can only cancel the event it just committed → always same-round, so cross-round *cannot* be produced through real UI anymore; seeded cross + same-round, all rendering assertions unchanged). Append-time round stamping still covered on the real path by the rounds stamp test.
- **Stepper → ±1 chips**: `composed-scoring.spec` (3× `chip-Alice-1`, same +18; visibility assertions → chip testids), `custom-delta.spec` Free-scoring test (the previously-flagged failing `chip-Alice-1` count-0 assertion now asserts ±1 presence, 5/10 count-0 kept).

## (b) New coverage
1. **Cancel discards draft** (`scoring.spec`): compose +5 → `sheet-cancel` → total 0, no toast, `history-empty`, reopen shows disabled reset/apply.
2. **±1 defaults, all formats** (new `default-chips.spec.ts`, 4 tests): Classic fold `[−1,1,5,10]` with exactly one "+1" (dedupe vs. the pick's own 1) + ascending DOM order; penalty-style `[−5,1,5]` → `[−5,−1,+1,+5]`; Free `[]` → exactly `[−1,+1]`; dial-enabled keeps chips and they feed the same draft as the dial.
3. **No-scroll geometry** (`default-chips.spec.ts`, both orientations): chip-heavy `[2,5,10]` → 5 chips + ghost = **2 full chip rows** (probe-verified: portrait 354/354, landscape 304/304) and dial-enabled, asserting `sheet.scrollHeight <= clientHeight` at 390×844 **and** 844×390.
4. **Touch rapid-tap** (`rapid-taps.spec`): `hasTouch` context, two rapid taps on `chip-Alice-1` → click-event counter proves exactly 2 clicks (no phantom double-tap-zoom synthesis), "Apply +2", one committed event delta 2.

## (c) Counts
**vitest 223 passed** (unchanged) · **playwright 125 passed** (121 → −3 corrections −1 sessions-undo +1 Cancel +1 touch +6 default-chips).

## Flags
1. **Product boundary found by probe (not a test failure)**: a 9-chip landscape sheet (3 rows, e.g. 8 quick picks) measures 324 > 304 → the docked sheet *does* scroll internally via the `overflow-y:auto` fallback. The "never scrolls" property holds up to 2 chip rows; the implementation report's verification only covered ≤3-pick games. Worth a product decision if >8-pick games are a real scenario.
2. `NewGameScreen.tsx:540` still says "Custom ± scoring" in the read-only template preview (prior report flag #2) — no e2e assertion references that string, so the suite is green regardless; rename there when convenient.
3. My first draft of the negative-baseline assertion expected "Apply −2" after reopen — wrong (draft resets to 0 per sheet open); caught by the suite, corrected to "Apply −1" → total `-2`. U+2212 preserved in all negative-text assertions.

### 2027-01-01 — round 2 complete (tasks 9–15): reviewer GO, refinements landed

User-driven refinements implemented via two coder subagents (app → e2e chain,
reports above) + a reviewer pass: **GO, 0 MAJOR** (1 MINOR = the docs this
block closes; 3 NITs fixed inline — stale stepper comments in revolve.ts /
RevolveDial.tsx, `.sheet button` scope breadth accepted + documented in
index.css). The one-line rename leftover (NewGameScreen:540 template preview
badge) was fixed inline too.

- Bug (task 9): headless probes (desktop + touch) show NO phantom clicks —
  but the buttons sat inside the double-tap-zoom detection pipeline (dblclick
  fires; real iOS Safari: gesture competition / click delay = the likely
  real-device culprit). Fix: `.sheet button { touch-action: manipulation;
  user-select: none }` — removes them from the pipeline, NO dedup logic, N
  taps = N steps preserved (probe + rapid-taps e2e regression). Real-device
  confirmation remains with the user.
- Final state: typecheck ✓ lint ✓ vitest 223 ✓ playwright 125 ✓ build ✓
  (383 kB JS / 32.6 kB CSS). No commits — HEAD still `4629dec`.
- Product flags raised to the user: (a) past-score correction (Edit / undo
  beyond the 5s toast window) no longer exists anywhere — toast Undo is the
  only undo surface; (b) a 9-chip landscape sheet (3 rows, ≥8 picks) scrolls
  internally via the overflow-y fallback — the no-scroll property holds up to
  2 chip rows; (c) the template editor omits custom_delta, so saving a
  template silently resets it to false (pre-existing gap, decision pending);
  (d) BOTH round cues removed ("Recording in Round N" went with the explicitly
  requested stamp text — easy to restore); (e) adopted prototype
  design/05-odometer.html + harness predate round 2 (design-of-record sync
  pending).

