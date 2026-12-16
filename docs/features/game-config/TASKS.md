# Tasks — game-config

Work top-down. A task is DONE only when its verify command passes.

- [x] 1. Data layer: add `players.color?` (`"red"|"blue"|"green"|"purple"`)
       and `games.leader_rule?` (`"high"|"low"|"off"`) as non-indexed
       fields (no Dexie version bump — D-16 precedent); extend
       `createStartedGame` to persist per-player colors + the leader rule
       (Classic stores `"high"`; Custom stores the chosen rule); add
       resolution helpers (leader rule defaults to `"high"` when absent;
       player color falls back to index-cycle `crayonFor` when absent)
       with unit tests.
  Verify: `cd app && npm run test`
- [x] 2. NewGameScreen restructure: Game type card (Classic/Custom
       segmented pills) + Scoring card (Classic = read-only mini-chip
       summary; Custom = quick-pick chips + validated add-row +
       Highest/Lowest/Off control); replace the inline add-player row with
       the dashed "+" card at the END of the roster opening the
       bottom-sheet composer (swatch picker + name input); label → input
       gap ≥ 12px; Start persists colors + leader rule.
  Verify: `cd app && npm run build`
- [x] 3. GameScreen: rule-aware leader (star badge + "Leader!" tag follow
       `leader_rule`; ties mark all tied players; `"off"` hides the mark)
       + stored player colors with index-cycle legacy fallback.
  Verify: `cd app && npm run build`
- [x] 4. e2e: existing suite green + new specs (template seeding, leader
       rule incl. legacy games, color choice at add + roster display,
       sheet open/close/add flow, add-row validation).
  Verify: `cd app && npm run check`
- [ ] 5. Visual comparison vs the canonical prototype (390×844: base,
       `#custom`, `#open`) — human check.
  Verify: manual — run `cd app && npm run dev`, open
       `docs/features/game-config/design/04-consolidated.html` side by
       side, confirm they match (incl. the three review states)

## Session log

<!-- Subagent tool `feature: "docs/features/game-config"` appends result blocks here. -->

### coder — 2026-12-16T16:01:24.730Z

Task 1 verification passed — 68 unit tests green (9 files), typecheck clean. Checking it off in TASKS.md:

### coder — 2026-12-16T16:41:49.328Z

All done. Final report:

## Per-task summary

**Task 2 — NewGameScreen restructure** ✅ verify: `npm run build` exit 0 (also lint + 68 unit green)
- `app/src/screens/NewGameScreen.tsx` — Name card (`.field-label`, ≥12px gap) → Game type card (Classic/Custom segmented pills, aria-pressed) → Scoring card (Classic = read-only mini-chip summary + "Highest score" star; Custom = reused `PickSelector` + Highest/Lowest/Off segmented control + hint line); inline add-row replaced by dashed "+" card at roster END opening a bottom-sheet composer (swatch picker defaulting to first-unused color, uncontrolled name input, Add/Cancel); D-18 sheet mechanics (rAF slide-in, Escape/Tab-trap/scrim/Cancel close, focus return); roster rows now show color avatars; Start persists colors + `template === "custom" ? leaderRule : "high"`.
- `app/src/index.css` — v1.4 convention classes only: `.field-label`, `.seg`/`.seg-btn`, `.sumrow`/`.sum-k`/`.sum-v`, `.mini-chip(.pos)`, `.hint`, `.sublabel`, `.addcard`/`.add-prompt`/`.plus`, `.swatches`/`.swatch(.sel)`, `.roster-row`/`.roster-name`/`.qbtn(.danger)`, `.sheet-title`/`.sheet-actions`; base `input` gained `display:block; width:100%` (prototype's canonical `.input`; only the Name card is a bare input). No new tokens.

**Task 3 — GameScreen leader rule + colors** ✅ verify: `npm run build` exit 0
- `app/src/screens/GameScreen.tsx` — leader set computed from `effectiveLeaderRule(game)`: high→max, low→min, off→nobody; ties mark all; mark suppressed until someone scores (`maxTotal > 0`, symmetric with the existing high guard); star badge, sheet "Leader!" tag, and card aria-label all follow the set. `crayonFor(index)` replaced by `effectiveCrayonColor(player.color, index)` for cards and sheet.

**Task 4 — e2e** ✅ verify: `cd app && npm run check` exit 0 (typecheck + lint + 68 unit + 58 e2e)
- `app/e2e/helpers.ts` — new `addPlayerViaSheet`; `createStartedGame` drives the sheet flow.
- `app/e2e/new-game.spec.ts` — order test now Name→Game type→Scoring→Players→"+" card→Start; guard/atomic tests via sheet; asserts `leader_rule: "high"`.
- `app/e2e/per-game-picks.spec.ts` — picks ops now gated behind the Custom pill. `app/e2e/offline.spec.ts` — sheet flow.
- `app/e2e/game-config.spec.ts` (new, 11 tests) — template seeding + draft retention; Classic-forces-high; add-row validation (invalid/"0" cue, silent dup, `-5` danger-fill); sheet open/close (scrim/Cancel/Escape) + empty-name no-op + ordering; swatch first-unused/repeats + stored colors + roster/GameScreen display + legacy index-cycle; low-with-ties, off, legacy→high.

## Acceptance-criteria walkthrough
- **Prototype/DESIGN.md match** — structure, tokens, and v1.4 conventions (segmented, swatch, dashed card, mini chips, chips) all implemented from `04-consolidated.html`.
- **Game type** — Classic default summary seeded from app-default picks; Custom reveals controls; drafts retained on switch (parent state) — spec tests 1–2.
- **Quick picks** — toggles/add-row via untouched `PickSelector`; validation cue, silent dup, danger `-5`; persistence unchanged — add-row test + per-game-picks spec.
- **Leader rule** — high/low/off + ties + legacy→high verified in-game (badges, tag, stored value) — leader-rule tests 9–11.
- **Color** — first-unused default, repeats allowed, stored per player, shown in roster + GameScreen, legacy index-cycle — crayon tests 7–8.
- **"+" card** — at roster END; scrim/Cancel/Escape close; players land above it; Start guard unchanged — sheet tests + new-game guard test.
- **Label→input gap ≥12px** — `.field-label` margin-bottom `--space-3`.
- **e2e** — full suite green + new specs; `npm run check` exit 0.

## Deviations / assumptions
1. **Picks under Classic**: "app-default seeded under Classic" read as *seeding* — the picks draft (whatever it holds, Classic-inclusive) persists at creation, so the retained-edits summary can't misreport. The forced-"high" clause applies only to `leader_rule` per the behavior contract.
2. **Low-rule guard**: the mark appears only once someone has scored (`maxTotal > 0`); otherwise a fresh 0–0 game would mark every player as tied-bottom. High-rule guard unchanged.
3. **Low-rule ties**: prototype marks one player; PLAN overrides ("ties mark ALL tied players") — implemented for both rules.
4. **`PickSelector` reused unmodified** in Custom mode (its visuals already match v1.4 chips; Settings screen untouched per no-scope rule).
5. **"No players yet." placeholder removed** — prototype explicitly specifies no empty-roster placeholder.
6. `git status` confirmed: changes confined to `app/**` + `docs/features/game-config/TASKS.md` (tasks 2–4 checked). Task 5 (human visual check) untouched. No commits made.

### reviewer — 2026-12-16T17:10:17.763Z

# Code review — game-config (working tree, `app/**`)

## (a) `npm run check` — actual result (run by me, exit 0)

`typecheck` (tsc --noEmit) clean → `lint` (eslint) clean → `vitest`: **9 files / 68 tests passed** → `playwright`: **58 tests passed (24.9s)**. No retries needed.

## (b) Findings

**Blockers:** none. **Majors:** none.

**Minor**
1. **Add-sheet reopen race within 260ms of close** — `app/src/screens/NewGameScreen.tsx:74-85` (slide-in effect keyed on `[sheetMounted]`) + `:145-152` (`openSheet`). `closeSheet` defers unmount 260ms; reopening inside that window clears the unmount timer but `sheetMounted` stays `true`, so the effect never re-runs and `sheetOpen` stays `false` → the sheet is mounted but parked off-screen, and further "+" taps are no-ops until reload. Narrow window, but it's a dead-end; fix = re-trigger the open transition in `openSheet` when already mounted (or key the effect on a mount token). Not caught by e2e (helper waits for unmount).
2. **Low-rule guard asymmetry** — `app/src/screens/GameScreen.tsx:359`: `maxTotal > 0` also suppresses the low-rule mark when *every* total is ≤ 0 (reachable with negative picks: Alice −1, Bob −5 → bottom scorer unmarked). This contradicts the deviation's own stated rationale ("appears only once someone has scored"). Conservative direction (never a wrong mark), mirrors the pre-existing high guard; suggest `maxTotal > 0 || minTotal < 0` for low.

**Nits**
3. Negative mini-chip in the Classic summary renders unfilled (base `.mini-chip`, `index.css`); DESIGN.md v1.4 defines only the positive fill and the prototype likewise — defensible, but a `.neg` danger variant would match quick-pick chip semantics if negatives ever reach the summary.
4. `Remove` gets `.qbtn.danger` (`NewGameScreen.tsx` roster); prototype renders it plain muted. Improvement consistent with DESIGN.md danger=destructive — no action needed.
5. e2e `pick-toggle-0` `toHaveCount(0)` (`game-config.spec.ts:210`) is weakly probative (testids only exist for selected values); the `pick-error` assertion is the real evidence. Harmless.
6. Star `stroke="#2b3138"` hardcoded — identical to the canonical prototype and pre-existing `LeaderMark`; fill correctly uses `.star path { fill: var(--star) }` (`index.css:419-421`). No action.

## (c) PLAN.md acceptance criteria

| # | Criterion | Verdict |
|---|---|---|
| 1 | Matches prototype + DESIGN.md | **Met** — order Name→Game type→Scoring→Players→"+"→Start (order-tested); flat segmented (`box-shadow:none`), swatch ink-ring+✓, dashed add card ≥56px at list end w/ 16px clearance, mini-chips 40×32/2px/`--radius-sm`/`--text-sm`, 12px label gap, ≥48px targets, selection never color-alone (`aria-pressed` + ✓ + text) — all tokenized, no new hex beyond prototype-identical values |
| 2 | Classic/Custom + summary + draft retention | **Met** — Classic summary (mini-chips + "Highest score" + star), no manual controls; Custom reveals controls; drafts live in parent state, retention tested both directions |
| 3 | Quick picks under Custom | **Met** — toggles + add-row via untouched `PickSelector`; invalid/"0" danger cue, silent dup, `-5` danger-filled; persistence unchanged (per-game-picks + atomic-creation tests) |
| 4 | Leader rule high/low/off + ties + legacy | **Met** — one `leaderIds` set drives StarBadge, sheet "Leader!" tag, and card aria-label; ties mark all (e2e: 2 tied-bottom badges); off → zero marks; seeded legacy game → high. Caveat: minor #2 edge case |
| 5 | Colors | **Met** — first-unused default red→blue→green→purple→red (e2e); stored per-player (asserted in IndexedDB); GameScreen uses stored color; legacy index-cycles (Ada/Zoe) |
| 6 | "+" card at end + sheet + guard | **Met** — after roster; scrim/Cancel/Escape all close (e2e); `role="dialog"` `aria-modal="true"` asserted; focus trap + return to opener; Start guard unchanged. Caveat: minor #1 |
| 7 | Label→input gap ≥12px | **Met** — `.field-label` margin-bottom `--space-3` |
| 8 | e2e suite + check green | **Met** — 58 e2e incl. 11 new game-config tests (seeding, retention, classic-forces-high, add-row validation, sheet flow, swatches, storage, legacy fallback, low/ties/off/legacy); `npm run check` exit 0 |

## (d) Declared deviations

1. **Picks persist under Classic; only `leader_rule` forced "high"** — **Sound.** PLAN's forced-"high" clause sits in the leader-rule bullet; the picks bullet says "persisted at creation (D-16 behavior unchanged)" = whatever the draft holds. Resetting picks under Classic would contradict AC2 ("draft edits retained, not reset") and make the retained summary misreport. e2e proves the forced high.
2. **Low-rule mark only after someone scored** — **Sound rationale, imperfect implementation** (finding 2): the 0-0 rationale is right, but the `maxTotal > 0` guard over-suppresses in all-negative games.
3. **Low ties mark ALL tied players** — **Sound.** PLAN explicitly overrides the prototype ("ties mark every tied player (as today)"); e2e-verified.
4. **`PickSelector` reused unmodified** — **Sound.** File untouched (absent from git status); it already implements v1.4 chips (dashed ghost, sign fill, `danger-filled`, `parsePickValue`, silent dup, `pick-error` role=alert). Settings untouched.
5. **"No players yet." removed** — **Sound.** Prototype comment is explicit: "Empty roster: no placeholder — just the '+' card."

### coder — 2026-12-16T17:30:20.252Z

Both findings fixed and verified. Report:

## Finding 1 — Add-sheet reopen race
**Approach:** mount-token (reviewer's second option — cleaner, no rAF duplication). A `sheetOpenToken` state bumps on every `openSheet()`; the slide-in effect and the D-18 focus effect are keyed on `[sheetMounted, sheetOpenToken]`, so a reopen inside the 260ms unmount window always re-runs the open transition. Scrim/Escape/Cancel/Tab-trap untouched (their effects key on `sheetMounted`, which never went false).

**Files changed:**
- `app/src/screens/NewGameScreen.tsx` — +token state, +bump in `openSheet`, +token in two effect dep arrays (comments updated).

**Regression test:** `app/e2e/game-config.spec.ts` → "reopening within the close-unmount window slides the sheet back in". Opens, cancels, reopens immediately (well inside 260ms), asserts `.open` class + input focus, then adds a player and does a second full close/reopen cycle. **Old code:** fails deterministically — sheet stays class `"sheet"`, parked off-screen (verified by reverting the fix). **New code:** passes.

## Finding 2 — Low-rule guard asymmetry
**Approach:** rule-relative guard, exactly the reviewer's direction: `someoneScored = leaderRule === "low" ? maxTotal > 0 || minTotal < 0 : maxTotal > 0`. High rule and 0–0 behavior unchanged.

**Files changed:**
- `app/src/screens/GameScreen.tsx` — guard widened for low rule only (+ comment).

**Regression tests:** `app/e2e/game-config.spec.ts` →
- "low marks the bottom scorer even when every total is ≤ 0" (seeded low game, Alice −1 / Bob −5 → Bob marked). **Old code:** fails (0 badges). **New code:** passes.
- "a fresh 0-0 game marks nobody and the high rule stays guarded" (fresh low game → 0 badges; seeded high-rule all-non-positive game → 0 badges). Preservation test — passes on both old and new by design.
- Note: the scoring UI clamps totals at 0, so all-non-positive totals are only reachable via seeded data — the test uses a `seedGameWithTotals` IDB seed following the file's existing `seedLegacyStartedGame` pattern.

## Check result
`cd app && npm run check` → **exit 0** (typecheck + lint + unit + 61 e2e passed, full suite).

## Deviations / assumptions
- None material. One observation (not changed, out of finding scope): on the race-reopen path the sheet's name input retains text typed before the close, since the sheet never unmounted; a fully fresh open still starts empty. Flagging in case you want it addressed separately.
- No subagent available in this environment, so I executed inline with the full verification protocol (old-code-fails/new-code-passes proven for both fixes by temporary revert + re-run).
- `git status` unchanged from the pre-work baseline except edits inside the already-modified feature files; `docs/**` untouched; no commits; no new dependencies.

