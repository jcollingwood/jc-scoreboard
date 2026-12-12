# v1-refinements — tasks

Work top-down; a task is DONE only when its Verify command passes. Full plan:
[PLAN.md](./PLAN.md). All commands run from the repo root unless noted.

- [x] 1. Game lifecycle data model + repository
  - Add `finished?: boolean` and `finished_at?: number` to `Game` in
    `app/src/domain/types.ts`.
  - In `GamesRepository` (`app/src/db/games.ts`): add `finishGame(gameId)`
    (sets `{ finished: true, finished_at: Date.now() }`) and
    `deleteGame(gameId)` (deletes the game row + its players + its
    score_events in one Dexie transaction over all three tables); change
    `lastStartedGame()` to filter `g.started && !g.finished`.
  - Unit tests in `app/src/db/games.test.ts`: finish sets both fields; delete
    cascades completely (game + players + events all gone); finished games are
    excluded from `lastStartedGame()`. The single
    `db.transaction("rw", games, players, score_events)` call is verified by
    code review (true all-or-nothing isn't deterministically testable under
    fake-indexeddb — plan-review m2).
  Verify: `cd app && npx vitest run src/db/games.test.ts`

- [x] 2. Settings storage (Dexie v3 + SettingsRepository)
  - Add `Setting { key, value }` to `app/src/domain/types.ts`; add
    `settings!: Table<Setting, string>` and `this.version(3).stores({...})`
    in `ScoreEventsDb` (`app/src/db/scoreEvents.ts`) listing the **full**
    schema — all four tables (v1/v2 index definitions verbatim plus
    `settings: "key"`). Dexie preserves omitted tables (verified 2026-12-10),
    so this is defensive explicitness, not a data-loss fix.
  - New `app/src/db/settings.ts`: `SettingsRepository` with
    `getQuickPicks(): Promise<number[]>` (key `"quick_picks"`; falls back to
    `QUICK_PICK_INCREMENT_DEFAULTS` when missing/invalid) and
    `setQuickPicks(values: number[])` (JSON-serialized upsert via Dexie
    `put`). Export `settingsRepo` from `app/src/state/repos.ts`.
  - Unit tests in new `app/src/db/settings.test.ts`: default fallback,
    round-trip set/get, invalid stored value falls back to defaults.
  - Migration test: seed a DB at the v2 schema (score_events + games +
    players with rows), reopen it under the v3 class, assert all three
    original tables still exist with their rows intact.
  Verify: `cd app && npx vitest run src/db/settings.test.ts`

- [x] 3. Pure domain helpers (quick-pick parsing + time formatting)
  - Extend `app/src/domain/quickPick.ts` with `parseQuickPicks(input)` per the
    PLAN contract (positive integers only; dedupe; sort ascending; 1–4 values;
    comma and/or whitespace separated; `{ ok, values | error }` result).
  - New `app/src/domain/timeFormat.ts` with `formatEventTime(ts)`: time-only
    for the current local day, else `toLocaleDateString() + " " +
    toLocaleTimeString()`.
  - Unit tests: table-driven `parseQuickPicks` cases (valid, duplicates,
    zero/negative/non-integer, >4 values, empty); `formatEventTime` with fixed
    timestamps for today, yesterday, and an earlier month.
  Verify: `cd app && npx vitest run src/domain`

- [x] 4. GameScreen finish flow + read-only finished mode
  - Load the game row in `refresh()`; render "Finish game" button (active
    games only) with inline confirm row (`finish-confirm`,
    `confirm-finish-button`) calling `gamesRepo.finishGame`; finished games
    render without any scoring controls and show the Finished tag
    (`finished-tag`), keeping totals + History link.
  - New e2e spec `app/e2e/game-lifecycle.spec.ts`: finish confirm/cancel,
    persistence across reload, controls removed when finished, history still
    reachable with all events intact.
  Verify: `cd app && npx playwright test e2e/game-lifecycle.spec.ts`

- [x] 5. HomeScreen finished meta + delete flow
  - Restructure list rows: `<li>` becomes a flex container with the nav
    button and Delete button as siblings (no nested buttons — plan-review M1);
    keep `game-item-{name}` on the nav control.
  - Finished games show "Finished" in `list-item-meta` and a Delete button
    (`delete-{name}`) with inline row confirm (`delete-confirm-{name}`)
    calling `gamesRepo.deleteGame`; no delete affordance on
    in-progress/setup rows.
  - Extend `app/e2e/game-lifecycle.spec.ts`: finished meta shown; resume card
    is deterministic (create two active games, finish the last-started one,
    assert the resume card names the *other* game); confirm-delete removes the
    row and its data.
  Verify: `cd app && npx playwright test e2e/game-lifecycle.spec.ts`

- [x] 6. Quick-picks settings UI + GameScreen consumption
  - HomeScreen quick-picks card (`quick-picks-card`) per PLAN: display mode
    with read-only chips + Edit; edit mode with `quick-picks-input`, Save/
    Cancel, inline error cue on invalid input; saves via
    `settingsRepo.setQuickPicks(parseQuickPicks(...).values)`.
  - GameScreen fetches increments **once on mount** via
    `settingsRepo.getQuickPicks()` into state — not in `refresh()`, which
    re-runs after every mutation (plan-review m1); the constant remains the
    fallback; chips keep testid scheme `chip-{player}-{increment}`.
  - New e2e spec `app/e2e/quick-picks.spec.ts`: default [1,5,10] with no
    setting; set "2, 3" → GameScreen renders +2/+3 and tapping appends the
    right deltas; persists across reload; one invalid-input case shows the
    error cue and keeps the old value.
  Verify: `cd app && npx playwright test e2e/quick-picks.spec.ts`

- [x] 7. History timestamps via formatEventTime
  - HistoryScreen renders `formatEventTime(event.ts)` in place of raw
    `toLocaleTimeString()` (same `event-ts-{seq}` testid).
  - Extend `app/e2e/history.spec.ts`: today's events render time-only; a
    backdated event (seeded via `page.evaluate` appending an event with an old
    `ts`) renders its date.
  Verify: `cd app && npx playwright test e2e/history.spec.ts`

- [x] 8. Full gate — all existing specs still green
  - Run the complete check; fix any regressions (scoring, corrections,
    rapid-taps, sessions, offline, installability must pass unchanged).
  Verify: `cd app && npm run check`

## Session log

### reviewer — 2026-12-10T05:11:19.811Z

# Plan review — `docs/features/v1-refinements/` (findings only)

## Verdict

**One blocker** (data-loss bug in the Dexie version-3 snippet), one major, three minor. No scope creep found. All spot-checked code claims under `app/src` are accurate. Details below.

---

## Blocker

### B1 — `version(3).stores({ settings: "key" })` will delete all existing data on upgrade
**Where:** PLAN.md §2 (Schema snippet), TASKS.md task 2.
Dexie treats each version's `stores()` as the *complete* schema for that version; tables omitted from a new version are **dropped on upgrade**. The plan's snippet lists only `settings`, so any existing device upgrading v2→v3 loses `score_events`, `games`, and `players` — i.e., the user's only copy of their games (exactly the risk D-11/m7 flags as accepted-but-serious).
**Aggravating factor:** nothing catches this. Unit tests open fresh DB names per test (`test-N`) and e2e uses clean browser contexts, so no migration path is ever exercised — the wipe would surface only on a real device with data.
**Fix:** list all four tables in `version(3).stores()` (repeat the v1/v2 index definitions verbatim plus `settings: "key"`), and add a unit test that seeds a DB at the old schema, reopens it at v3, and asserts all three original tables still exist with their rows intact.

## Major

### M1 — Delete button can't live "inside" the current Home list row
**Where:** PLAN.md §1 *Delete flow (HomeScreen)*; TASKS.md task 5.
Current rows are a single `<button class="list-item">` wrapping name + meta (`app/src/screens/HomeScreen.tsx`). The plan says to add a Delete button "inside the row" — nested interactive elements are invalid HTML and break keyboard/AT semantics (and would trip lint/a11y review).
**Fix:** state the restructure explicitly in the plan: make the `<li>` a flex container with the existing navigation button and the Delete button as *siblings* (or convert `list-item` to a non-button element with an explicit click target), keeping the `game-item-{name}` testid on the nav control.

## Minor

### m1 — Ambiguous quick-picks load point in GameScreen
**Where:** PLAN.md §2 *Consumption*; TASKS.md task 6.
"Fetch `settingsRepo.getQuickPicks()` alongside players/events in `refresh()`'s initial load" — but `refresh()` re-runs after **every mutation** (`append → refresh` in `GameScreen.tsx`). As written, an implementer may add a settings read to every tap (harmless but pointless), or the phrase "initial load" may be missed. Say it plainly: fetch once on mount into state; don't put it in `refresh()`.

### m2 — "Transactional" unit assertion is weak as specified
**Where:** TASKS.md task 1 ("delete … and is transactional").
Asserting true all-or-nothing under fake-indexeddb requires injecting a mid-transaction failure, which isn't deterministically achievable with the current repo surface. The Verify command (`vitest run src/db/games.test.ts`) passes even if "transactional" is only asserted as "cascade complete." Suggest: assert cascade completeness (game + players + events all gone) and require the single `db.transaction("rw", games, players, score_events)` call to be code-reviewed; drop or reword "is transactional" as an observable test claim.

### m3 — AC 2's resume assertion is branchy
**Where:** PLAN.md Acceptance criterion 2 ("no resume card for it *(or resumes a different still-active game)*").
Still observable, but the e2e will be nondeterministic unless scripted. Make it deterministic: create two active games, finish one, assert the resume card names the *other* by testid (`resume-card` + `In progress: {name}`).

---

## What checked out (spot-check results)

### coder — 2026-12-10T06:21:28.367Z

All three tasks complete, all Verify commands green.

## Per-task verify output

| Task | Command | Result |
|---|---|---|
| 1 — Game lifecycle data model + repo | `npx vitest run src/db/games.test.ts` | ✅ 10/10 passed (7 existing + 3 new: finish sets both fields, delete cascades game+players+events with sibling-game isolation, finished excluded from `lastStartedGame`) |
| 2 — Settings storage (Dexie v3) | `npx vitest run src/db/settings.test.ts` | ✅ 4/4 passed (default fallback, round-trip + upsert, invalid stored values fall back, **v2→v3 migration**: seeded V2Db reopened under v3 class with all three original tables and rows intact) |
| 3 — Pure domain helpers | `npx vitest run src/domain` | ✅ 5 files / 30 tests passed (incl. new table-driven `parseQuickPicks`: 6 valid + 10 invalid cases; `formatEventTime`: today time-only, yesterday and earlier-month date+time) |

Combined re-run: **7 files, 44/44 passing.** Tasks 1–3 checked in TASKS.md.

## Files changed
- `app/src/domain/types.ts` — `finished?`/`finished_at?` on Game; new `Setting { key, value }`
- `app/src/db/games.ts` — `finishGame()`, `deleteGame()` (single `db.transaction("rw", games, players, score_events)`), `lastStartedGame()` now filters `g.started && !g.finished`
- `app/src/db/scoreEvents.ts` — `settings!: Table<Setting, string>` + `version(3).stores(...)` listing all four tables verbatim (B1 fix)
- `app/src/db/settings.ts` *(new)* — `SettingsRepository.getQuickPicks/setQuickPicks`, fallback to `QUICK_PICK_INCREMENT_DEFAULTS` on missing/malformed/wrong-shape values
- `app/src/db/settings.test.ts` *(new)* — incl. migration test with a local `V2Db` seeder class
- `app/src/state/repos.ts` — exports `settingsRepo`
- `app/src/domain/quickPick.ts` — `parseQuickPicks()` per PLAN contract (comma/whitespace split, positive-integers only, dedupe + sort asc, 1–4 values)
- `app/src/domain/timeFormat.ts` *(new)* — `formatEventTime(ts)`
- `app/src/domain/quickPick.test.ts`, `app/src/domain/timeFormat.test.ts` *(new)*
- `docs/features/v1-refinements/TASKS.md` — tasks 1–3 checked

## Note (not mine)
`git status` shows a pre-existing one-line modification to `docs/DECISIONS.md` that was already dirty before this session — I did not touch it, per your constraint. Left as-is for you to review. No commits made; screens/e2e untouched, ready for tasks 4–8.

### coder — 2026-12-10T07:12:06.139Z

Tasks 4–7 are complete and all four Verify commands pass. Here's the per-task report.

## Summary — v1-refinements tasks 4–7 (UI + e2e)

All work stayed within scope: `GameScreen.tsx`, `HomeScreen.tsx`, `HistoryScreen.tsx`, `index.css`, plus new/extended e2e specs. No new dependencies; `db/`, `domain/`, and `DECISIONS.md` untouched (the pre-existing dirty line in DECISIONS.md was left as-is).

### Task 4 — GameScreen finish flow + read-only finished mode ✅
- Added `game` state loaded via `gamesRepo.getGame(gameId)` inside the existing `refresh()`.
- Active games: "Finish game" button (`finish-game-button`) beside the History link, with an inline confirm row (`finish-confirm`, `confirm-finish-button`) → `gamesRepo.finishGame(id)`.
- Finished mode: all scoring/correction controls hidden; `<span data-testid="finished-tag">Finished</span>` shown; totals + History link kept.

### Task 5 — HomeScreen finished meta + delete flow ✅
- Each `<li>` is now a flex `.list-row` with the nav button and Delete as **siblings** (no nested buttons, per plan-review M1); `game-item-{name}` stays on nav.
- Finished rows show "Finished" in `list-item-meta` + a `delete-{name}` button → inline row confirm (`delete-confirm-{name}`, `confirm-delete-{name}`) → `gamesRepo.deleteGame(id)`. No delete affordance on in-progress/setup rows.

### Task 6 — Quick-picks settings UI + GameScreen consumption ✅
- Home: new `.quick-picks-card` below create-game. Display mode = read-only chips (`qp-chip-{value}`) + Edit; edit mode = `quick-picks-input` + Save/Cancel, inline error cue (`quick-picks-error`) on `parseQuickPicks` failure (old value kept).
- GameScreen: hardcoded `[1,5,10]` replaced with state fetched **once on mount** via `settingsRepo.getQuickPicks()` (not in `refresh()`, per plan-review m1); constant remains the fallback; chips keep `chip-{player}-{increment}`.

### Task 7 — History timestamps ✅
- `HistoryScreen` now renders `formatEventTime(event.ts)` (today → time-only, older → date + time) at the same `event-ts-{seq}` testid.

### CSS (`index.css`)
Added `.game-actions`, `.finished-tag`, `.confirm-row`, `.list-row` (+ nav/delete sibling layout), and quick-picks card/chip styles — all following existing Crayon Box conventions (wobbly radii, ink borders, `--space-*`/`--text-*` tokens).

### Verify results
| Task | Command | Result |
|---|---|---|
| 4 + 5 | `npx playwright test e2e/game-lifecycle.spec.ts` | ✅ 5/5 (finish confirm/cancel, persist+reload, finished meta + deterministic resume, delete cascades game+players+events via raw IndexedDB check, no-delete on non-finished rows) |
| 6 | `npx playwright test e2e/quick-picks.spec.ts` | ✅ 3/3 (defaults; set "2,3" → correct deltas + persist across reload; invalid input shows cue + keeps old value) |
| 7 | `npx playwright test e2e/history.spec.ts` | ✅ 5/5 (incl. new: today time-only vs backdated event renders its date) |

Regression check: full suite **35/35 e2e** and **49/49 unit tests** pass; `tsc --noEmit` clean. TASKS.md boxes for tasks 4–7 checked to `[x]`. Task 8 (full gate / `npm run check`) left unchecked per your "tasks 4–7 only" scope — though the full e2e + unit runs above are already green, so it should pass when you get to it.

No commits made; changes are local for your review.


### Post-review fixes (orchestrator, inline — 2026-12-10)
Reviewer pass: **no blockers**, 4 minor findings. Fixed inline + re-verified (`npm run check` exit 0):
- M1: `finish-confirm` role `alertdialog` → `alert` (consistent with app cue convention).
- M3: repo-level guard in `deleteGame` — un-finished/unknown ids are no-ops; cascade test now finishes first; new no-op unit test.
- M4: trailing newlines restored (`types.ts`, `history.spec.ts`).
- M2 (name-keyed confirm state/testids): left as-is — follows the plan's mandated name-based testid convention; noted for a future id-keying pass if ever needed.
