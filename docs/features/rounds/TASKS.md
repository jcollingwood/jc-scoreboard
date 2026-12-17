# Tasks — rounds

Work top-down. A task is DONE only when its verify command passes.

- [x] 1. Data model: add `round?: number` to `ScoreEvent`/`NewScoreEvent`
       and `current_round?: number` to `Game` (both optional, non-indexed,
       legacy → 1); carry `round` through `buildUndoEvent`/`buildCorrectEvent`
       in domain/events.ts; persist `round` in `ScoreEventsRepository.append`
       and add a games-repo helper to read/set `current_round` (default 1
       when absent). Unit tests cover stamping, legacy fallback, and the
       current_round default/advance. No Dexie version bump.
  Verify: cd app && npx vitest run src/domain/events.test.ts src/db/scoreEvents.test.ts src/db/games.test.ts
- [x] 2. History projection (domain only): round-aware timeline grouping —
       group a replayed timeline by round (newest-first groups, events
       newest-first within a group, "Round N · M events" counts, groups with
       zero entries omitted) and `filterTimelineByRounds` (empty selection =
       all; unknown rounds ignored; ANDs with the existing player filter);
       cross-round undo note data; events without `round` group under 1.
       Unit tests for grouping order/counts, empty-group omission, and
       filter combinations.
  Verify: cd app && npx vitest run src/domain/historyFilter.test.ts src/domain/replay.test.ts
- [x] 3. GameScreen: round chip in the header + lifecycle sheet (round rows
       with backward jumps, "Start next round →", two-step "End game"
       confirm kept in-sheet), round stamped on every append (add/undo/
       correct), back-recording dashed-ghost chip + hint line, finished
       state (chip → "Finished" tag, scoring locked with cue). Add
       e2e/rounds.spec.ts covering: stamping visible in history, next round,
       backward jump, confirm/cancel flow, back-recording cues.
  Verify: cd app && npm run test:e2e -- e2e/rounds.spec.ts
- [x] 4. HistoryScreen: grouped timeline with round headers + live Round
       filter group (multi-select chips, removable strip chips for both
       dimensions, dimension-aware result hint, empty-group omission under
       combined filters). Extend e2e/rounds.spec.ts (or history.spec.ts) to
       cover grouping order, round filter, player+round AND, and the empty
       states.
  Verify: cd app && npm run test:e2e -- e2e/rounds.spec.ts e2e/history.spec.ts
- [x] 5. Final gate: full check + design-conformance review against
       docs/features/rounds/design/ prototypes and DESIGN.md v1.6.
  Verify: cd app && npm run check

## Session log

<!-- Subagent tool `feature: "docs/features/rounds"` appends result blocks here. -->

### coder — 2026-12-17T20:01:54.384Z

Done. All done-criteria verified:

## Report

**Files changed**
- `app/src/domain/historyFilter.ts` — implementation (additive; existing `filterTimelineByPlayers` kept, signature generalized only)
- `docs/features/rounds/TASKS.md` — tasks 1–2 checked off (both verify commands pass)
- `app/src/domain/replay.ts` — **not touched**: its round tests already passed; round rides through via the event object, nothing to add
- Test files — **not touched**: no contradictions with PLAN/TASKS semantics, no fixes needed

**New/changed API surface** (all exported from `app/src/domain/historyFilter.ts`; task 4 UI codes against this)

| Export | Signature | Notes |
|---|---|---|
| `annotateTimeline` | `(timeline: readonly TimelineEntry[]) => AnnotatedTimelineEntry[]` | Pairing computed against the **entire log** in timeline order → **must run BEFORE any filtering**. An `undo` pairs with the same player's latest prior event (any kind); `undoneRound` set only when the paired event's round differs from the undo's recorded round. Legacy (`round` absent) resolves to 1 for pairing. |
| `AnnotatedTimelineEntry` | `interface extends TimelineEntry { undoneRound?: number }` | `undoneRound` = the "(Round N)" note's target round; undefined for same-round undos, non-undos, and unpairable undos. |
| `filterTimelineByRounds` | `<T extends TimelineEntry>(timeline: readonly T[], selectedRounds: ReadonlySet<number>) => T[]` | Empty set = all; unknown rounds match nothing; `round ?? 1` fallback. |
| `filterTimelineByPlayers` | `<T extends TimelineEntry>(timeline: readonly T[], selectedPlayerIds: ReadonlySet<string>) => T[]` | Behavior unchanged; now generic so annotations survive the type system through filter chains (source-compatible). |
| `groupTimelineByRound` | `<T extends TimelineEntry>(timeline: readonly T[]) => RoundGroup<T>[]` | Newest-round-first groups; entries newest-first within a group; zero-entry groups never produced (filter-then-group drops them naturally). |
| `RoundGroup<T>` | `{ round: number; count: number; entries: T[] }` | `count` = the "M" in "Round N · M events" header, always `entries.length`. |

Recommended UI pipeline: `replay` → `annotateTimeline` → `filterTimelineByPlayers`/`filterTimelineByRounds` (any order, AND) → `groupTimelineByRound`.

**Verification**
1. Task 2 tests: `vitest run src/domain/historyFilter.test.ts src/domain/replay.test.ts` → **37/37 pass** ✓
2. Task 1 regression: events/scoreEvents/games → **35/35 pass** ✓
3. Whole unit suite: **113/113 pass** (10 files) ✓
4. Bonus: `tsc --noEmit` clean (test files are typechecked; generics keep `undoneRound` accessible after filtering without test edits). The eslint "File ignored" warning is pre-existing repo-wide behavior, identical on untouched files.
5. TASKS.md: `- [x] 1.` / `- [x] 2.` ✓

**Deviations / test fixes**: none. Not committed, per instructions. Task 3 (GameScreen + e2e) is next.

### coder — 2026-12-17T20:59:45.028Z

Tasks 3 & 4 complete. All done-criteria verified.

## Verification

| Check | Result |
|---|---|
| `npm run test:e2e -- e2e/rounds.spec.ts e2e/history.spec.ts` | **exit 0** (19 passed; + game-lifecycle.spec.ts also green) |
| Full e2e suite | **exit 0** — 83 passed |
| `npx vitest run` | **exit 0** — 113/113 |
| `npx tsc --noEmit` | **exit 0** |
| TASKS.md | tasks 3–4 checked `[x]` |

## Files changed

- `app/src/screens/GameScreen.tsx` — round chip + lifecycle sheet, round stamping on every append, back-recording cues, finished lock
- `app/src/screens/HistoryScreen.tsx` — grouped timeline, live Round filter group, dimension-aware hints, strip chips for both dimensions
- `app/src/index.css` — `.round-chip` (+ `.past` dashed ghost), `.round-past-hint`, `.round-lifecycle-sheet`, `.round-row`, `.next-round-button`, `.end-game-button`/confirm block, `.lock-cue`, `.sheet-round-cue`/`.sheet-stamp`; `.timeline`, `.rgroup`, `.rhead` sticker header, `.xround`, `.fchip-round`; removed dead `.fchip.soon`
- `app/e2e/rounds.spec.ts` — **new**, 12 tests
- `app/e2e/helpers.ts` — `openRoundSheet`, `finishGameViaLifecycleSheet`
- `app/e2e/game-lifecycle.spec.ts` — finish flow moved into the sheet (old header testids removed)
- `app/e2e/history.spec.ts` — reserved-group test → live Round group; strip/empty copy updates
- `docs/features/rounds/TASKS.md` — checkboxes only

## E2E scenarios covered (rounds.spec.ts)

**Game screen:** chip defaults R1 + opens sheet (rows, ✓, "— current", aria states); Start next round advances + totals accumulate; backward jump — no confirm, dashed-ghost chip verified via computed style (`border-style: dashed`, `box-shadow: none`), hint line, back-recorded score lands in past round (grouped history proof), returning to latest clears cues; End game two-step — Cancel returns, scrim-close resets confirm, Confirm end finishes; finished — chip→Finished tag, sheet unreachable, lock cue on card tap; undo + correct stamp the recorded round (same-round undo → no note).

**History:** grouping order/counts (newest-first groups, "Round N · M events", events newest-first within group); single-round games show no round chrome; round filter alone (badge, strip chip, dimension hint, empty group omitted, strip removal); player+round AND (badge "2", both strip chips, clear-all); cross-round undo "(Round 1)" note in the recorded round's group; empty states (message not blank list, no empty groups, strip hint "1 player · 1 round · 0 events").

## Conformance notes

- **Two-step confirm in-sheet** (02-in-header `#confirm`): danger message + danger-filled "Confirm end" + flat "Cancel"; sheet close resets confirm state — tested.
- **Back-recording** (`#past`): dashed-ghost chip + slim hint under the bar — shape-based cue, not color-only; totals never reset on jump.
- Quick-pick chip states match the player chips exactly (same `fchip sel` + `✓` glyph + `aria-pressed`) — state not by color alone.
- Tap targets: chip 48×48 (`--tap-target`), round rows 56px min, buttons full-width.
- Sticker-shadow clearance: `.rhead` has 12px bottom margin before its list; `.title-row + .timeline` keeps the D-14 gap when unfiltered.
- Wobbly radii from the token table (`--radius-sm` header, existing sheet/card radii).
- Domain API untouched; D-22 player-filter behavior intact (all pre-existing history tests pass unchanged).

## Deviations

### reviewer — 2026-12-17T21:24:15.758Z

# Code Review — "rounds" feature (D-23)

**Scope reviewed:** working tree vs HEAD — 17 modified files + 1 new (`app/e2e/rounds.spec.ts`), ~1,623 insertions. All diffs read in full; both canonical prototypes and DESIGN.md v1.6 compared; `npm run check` executed live.
… 4 lines elided …

### BLOCKER — none

### MAJOR — none

### MINOR

**M1. Focus is lost to `<body>` when ending a game via the lifecycle sheet**
`app/src/screens/GameScreen.tsx:252-258` + `:304`
`confirmEndFromSheet()` calls `closeRoundSheet()` (which focuses the opener, the round chip) *before* `await refresh()`. The refresh re-renders with `finished=true`, unmounting the chip (swapped for the Finished tag), so the browser drops focus to `<body>` — screen-reader users lose their place exactly at the moment the game state changes. The focus-restoration code in `closeRoundSheet` is actively defeated on this one path.
*Fix:* after `refresh()`, if the game is finished, move focus to a stable target — e.g. give the Finished tag `tabIndex={-1}` + a ref and focus it (or focus `<main data-testid="scoring-view">`). Note: this inherits the old header-confirm flow's behavior, so it's a pre-existing pattern the new code re-creates with explicit focus management that almost works — cheap to finish properly.

**M2. Stale CSS comment after the finish flow moved into the sheet**
`app/src/index.css:911` — `/* Inline confirm row (finish / delete): ... */`
The inline finish confirm was removed from GameScreen (moved in-sheet); `.confirm-row` is now used only by HomeScreen's delete flow (`HomeScreen.tsx:137`).
*Fix:* update the comment to "Inline confirm row (delete)".

### Nits (optional)

- **N1.** `GameScreen.tsx:272` — `Math.max(latestRound, activeRoundOf(game)) + 1`: `latestRound` is already derived in `refresh()` as `max(current_round, all event rounds)` (`:151-157`), so the `Math.max` can never differ from `latestRound`. Harmless defensive redundancy; `latestRound + 1` would be clearer (semantics match the prototype's `Math.max(maxRound, active) + 1` because latest already folds in active).
- **N2.** `GameScreen.tsx:559` — JSX comment says the chip sits "between the game name and the action pills", but it renders as the first child *inside* `.bar-actions` (the right-aligned group). Visual result matches the prototype (chip left of History, name ellipsized via `flex:1`), so this is comment-only inaccuracy.

### Observations (non-findings, verified consistent)

- **Lock cue never clears** once shown (`GameScreen.tsx:637`) — matches the prototype, whose `#lock-cue` is also never re-hidden. Not a defect.
- **`aria-expanded` stays true during the 260ms close animation** — identical to the pre-existing filter-sheet convention (`HistoryScreen.tsx:394` `aria-expanded={sheetMounted}`). Consistent.
- **No e2e for legacy pre-round rows** — seeding legacy IndexedDB shapes from e2e is impractical; the `?? 1` fallbacks are locked by domain unit tests (grouping under 1, filter match, annotation pairing, `getCurrentRound` default). Adequate coverage split.
- `RoundGroup` exported-but-unimported and `getCurrentRound` without UI callers are deliberate tested repo/API surface (documented in the TASKS session log), not dead code.
- Trailing-newline absence in `events.ts`/`historyFilter.ts`/`replay.test.ts` is pre-existing (HEAD versions lack it too).

---

## (b) Acceptance-criteria checklist (PLAN.md)

| # | Criterion | Verdict | Evidence |
|---|---|---|---|

