# game-setup-and-settings — tasks

Work top-down; a task is DONE only when its Verify command passes. Full plan:
[PLAN.md](./PLAN.md). All commands run from the repo root unless noted.

Sizing note: tasks 1–2 are the data/domain layer (one coder call); tasks 3–7
are the UI/e2e layer (a second coder call).

**Inter-call red state (expected, plan-review F1):** after task 2 lands but
before task 3, `tsc --noEmit` and the app are red — `parseQuickPicks`
deletion (task 1) and `createGame` replacement (task 2) break HomeScreen until
task 3 reworks it. Per-task scoped Verify commands pass throughout; do NOT
"fix" the typecheck by patching HomeScreen in call #1. Likewise the full e2e
suite is red from task 3 through tasks 4/6 (quick-picks.spec, offline.spec,
game-lifecycle setup sub-case) — per-task scoped Verify commands pass and the
task-7 gate catches everything.

- [x] 1. Domain: signed pick parsing + per-game resolution
  - In `app/src/domain/quickPick.ts`: **delete** `parseQuickPicks` and add
    `parsePickValue(input)` per the PLAN §2 contract (optional leading +/-,
    digits only, non-zero integer, |value| ≤ 999; `{ ok, value | error }`). Add
    `isValidPickList(value)` (non-empty array of non-zero ints) and
    `effectiveQuickPicks(game, fallback)` per PLAN §2.
    `QUICK_PICK_INCREMENT_DEFAULTS` unchanged.
  - Rewrite `app/src/domain/quickPick.test.ts`: table-driven `parsePickValue`
    cases (valid: "5", "-1", "+3"; invalid: "0", "-0", "2.5", "1e3", "abc",
    "1000", ""); `effectiveQuickPicks` cases (valid game set wins; missing
    field, empty array, non-int entries, and null all fall back).
  Verify: `cd app && npx vitest run src/domain`

- [x] 2. Data model + repository (per-game picks, atomic start)
  - Add `quick_picks?: number[]` to `Game` in `app/src/domain/types.ts` (doc
    comment per PLAN §2). **No Dexie schema change — no new version().**
  - In `GamesRepository` (`app/src/db/games.ts`): replace `createGame(name)`
    with `createStartedGame(name, quickPicks, playerNames)` — one
    `db.transaction("rw", this.db.games, this.db.players)` appending the game
    row (`started: true`, `quick_picks`) plus one players row per name. No
    post-creation pick-mutation method (PLAN §2).
  - In `app/src/db/settings.ts`: relax `isPositiveIntList` to a non-zero-integer
    list check (stored app-level picks may include negatives); update its unit
    tests (`settings.test.ts`) with a negative-value round-trip case.
  - Update `app/src/db/games.test.ts` case-by-case (plan-review F2 — do NOT
    convert mechanically):
    - createGame cases → createStartedGame: row born started:true with
      quick_picks stored, all players present in one transaction, sibling-game
      isolation; the single transaction call is verified by code review (same
      convention as v1-refinements task 1).
    - Cases asserting unstarted semantics ("newest-first" `toMatchObject({
      started: false })`, "tracks last activity" idle row, "flips the started
      flag", "deleteGame refuses active…") now seed legacy rows via raw
      `db.games.add({ …, started: false })` — no repo-level unstarted-creation
      path remains. Rewrite each to assert against that seeded fixture; delete
      any case whose only meaning was the removed createGame→setStarted flow.
    - Keep setStarted/addPlayer/renamePlayer/removePlayer unit tests (methods
      stay per PLAN §2 dead-code disposition).
  Verify: `cd app && npx vitest run src/db`

- [x] 3. PickSelector + New Game page + Home rework
  - New `app/src/components/PickSelector.tsx` implementing the PLAN §4 contract
    exactly (controlled value/onChange; rendered set = sorted union(candidates,
    value); never-empty and maxValues invariants enforced by disabling; custom
    add via parsePickValue with inline cue; testids pick-toggle-{value},
    pick-add-input, pick-add-button, pick-error). CSS: reuse chip/button tokens —
    selected filled accent (positive) / danger (negative), unselected ghost, ≥48px.
  - New `app/src/screens/NewGameScreen.tsx` at route `#/new`: Name input →
    PickSelector (seeded once on mount from settingsRepo.getQuickPicks() into
    draft state; wrap in card `new-game-picks-card`) → players list moved
    verbatim from SetupScreen (same testids) held in local draft state → Start
    button disabled until name + ≥1 player, calling
    `gamesRepo.createStartedGame(...)` then navigating to `/game/{id}`.
  - `app/src/App.tsx`: add `#/new` match; **remove** the `/setup` match and
    delete `SetupScreen.tsx`. Home list nav: unstarted (legacy) rows go to
    `/game/{id}` directly, keeping "Setup" meta.
  - HomeScreen: replace the inline create card with a full-width primary
    "New Game" button (`new-game-button`) → `#/new`; reduce the quick-picks card
    to a summary row (label + read-only `qp-chip-{value}` chips + Change button
    `settings-link` → `#/settings`, loaded once on mount as today). Delete the
    old edit-mode state machine.
  - e2e: rewrite `app/e2e/game-setup.spec.ts` as `app/e2e/new-game.spec.ts` —
    form order + route survives reload; Start disabled until name+player; start
    creates one game row (started, quick_picks) + players and lands on scoring
    view (raw IndexedDB read for the row); legacy unstarted row (seeded via
    `page.evaluate`) opens `/game/{id}` from Home. Update
    `app/e2e/helpers.ts` `createStartedGame` to drive the new flow.
  Verify: `cd app && npx playwright test e2e/new-game.spec.ts e2e/scoring.spec.ts`

- [x] 4. Settings screen + app-level picks UX rewrite
  - New `app/src/screens/SettingsScreen.tsx` at route `#/settings`: "Default
    quick picks" card (`settings-picks-card`) with PickSelector (value loaded
    once on mount; candidates = union of stored value and defaults); **persist
    on every change** via settingsRepo.setQuickPicks — no Save/Cancel. Add the
    route match in App.tsx.
  - Rewrite `app/e2e/quick-picks.spec.ts` for the new UX: default [1,5,10]
    rendered with no stored setting; from Settings toggle 10 off + add "-5" →
    Home summary row shows +1 +5 -5 and a new game seeds those chips; persists
    across reload; invalid add input ("abc") shows `pick-error` and leaves the
    selection unchanged.
  Verify: `cd app && npx playwright test e2e/quick-picks.spec.ts`

- [x] 5. GameScreen per-game picks + negative chips + clamp guard
  - Mount effect resolves `effectiveQuickPicks(game, appLevel)` from a one-time
    fetch of both settingsRepo.getQuickPicks() and gamesRepo.getGame(id) — still
    NOT in refresh(). Chip labels render the sign explicitly (+1 / -5); testid
    stays `chip-{name}-{value}` (raw value → `chip-Alice--5`); negative chips
    filled danger per PLAN §2.
  - Generalize `subtract()` into `applyDelta(player, delta)`: block with the
    existing clamp cue when `total + delta < 0` (no event appended); the −1
    button and all chips route through it. saveEdit's desired<0 rule unchanged.
  - New `app/e2e/per-game-picks.spec.ts`: per-game set renders (+1 +5 -5 vs
    default game side by side); a legacy row without quick_picks (seeded via
    page.evaluate) renders the app-level chips; penalty tap at total 8 → 3 with an appended
    delta:-5 kind:add event (raw IndexedDB read) and History shows "-5"; Undo
    restores to 8; −5 at total 3 blocked with clamp cue and unchanged event
    count; −5 at total 5 lands on 0.
  Verify: `cd app && npx playwright test e2e/per-game-picks.spec.ts`

- [x] 6. History back button + remaining spec touch-ups
  - HistoryScreen replaces GameHeader with its own top nav: primary back button
    `history-back-button` labeled "← Back to {game name}" → `/game/{id}`, game
    title below in `.title-wrap`. Extend `app/e2e/history.spec.ts`: back returns
    to the scoring view with totals intact.
  - Fix residual old-flow references: `offline.spec.ts` (its local
    createStartedGameOffline uses removed testids — drive the new flow) and
    `game-lifecycle.spec.ts` ("in-progress and setup rows expose no delete
    control" — rewrite the setup sub-case to seed a started:false row via
    page.evaluate, reload, assert no delete affordance and that it opens
    /game/{id}).
  Verify: `cd app && npx playwright test e2e/history.spec.ts e2e/game-lifecycle.spec.ts e2e/offline.spec.ts`

- [x] 7. Full gate — all existing specs still green
  - Run the complete check; fix any regressions (scoring, corrections,
    rapid-taps, sessions, installability must pass).
  Verify: `cd app && npm run check`

## Session log

<!-- Subagent tool `feature: "docs/features/game-setup-and-settings"` appends result blocks here. -->

### designer — 2026-12-12T23:55:37.551Z

Done. Wrote `docs/features/game-setup-and-settings/PLAN.md` + `TASKS.md`, plus one line in `docs/DECISIONS.md` (D-16) since per-game picks formally reverses part of D-15 — flagging that for your review; delete it if you'd rather keep decisions out until implementation.

**Key decisions made on your behalf (all stated explicitly in PLAN):**

1. **Route reconciliation: new `#/new` route, SetupScreen removed.** The approved form (Name → Quick picks → Players → Start) is one page; the old two-step flow can't express it without an artificial split. Consequence, flagged as accepted behavior change: drafts are ephemeral — a reload on New Game loses name/players (replaces today's mid-setup persistence). Legacy unstarted rows open directly in GameScreen from Home.
2. **Data model:** `quick_picks?: number[]` non-indexed field on the games row — same precedent as `finished`/`last_active_at`, so **no Dexie schema version bump**. Written once at creation via a new transactional `createStartedGame(name, quickPicks, playerNames)` (replaces `createGame`); legacy rows fall back to app-level via a pure `effectiveQuickPicks()` helper.
3. **Negative-delta feasibility — verified against actual code:** `replay()` is a uniform sum with no clamping anywhere; clamp-at-0 lives only in GameScreen's UI (`subtract`, `saveEdit`). So penalties = `add` events with negative delta, and the "totals never go below 0" invariant is preserved by generalizing the guard to block when `total + delta < 0` (rejected: clamping-to-zero, which appends a different value than tapped). Undo works unchanged (`buildUndoEvent` negates); History already renders signed deltas.
4. **Parser:** `parseQuickPicks` deleted, replaced by single-value `parsePickValue` (signed, non-zero, |v| ≤ 999) — the positive-only rule was a constraint of the comma-text input being removed. Settings repo validation relaxed to match.
5. **Shared component contract** fully specified in PLAN §4: controlled `value/onChange`, rendered set = sorted union(candidates, value), never-empty + max-4 invariants enforced by disabling, removal is toggle-off (no separate remove control — spec'd so a coder doesn't add one), exact testids (`pick-toggle-{value}`, `chip-Alice--5` scheme).
6. **Settings screen** persists per-tap (no Save/Cancel); Home keeps only a summary row + Change link.

**Task sizing:** 7 tasks, top-down — tasks 1–2 = data/domain layer (coder call 1), tasks 3–7 = UI/e2e layer (coder call 2), ending with `npm run check`. Every acceptance criterion maps to a task's Verify command; e2e rewrites for the removed flow are called out per spec file (`game-setup` → `new-game`, `quick-picks`, `offline`, `game-lifecycle`).

### reviewer — 2026-12-13T00:22:32.732Z

All verification complete. Here are my findings.

## Plan review: `game-setup-and-settings`

### Factual claim checks (all verified against code)
- **(a)** ✓ `replay.ts:replayTotals` is a pure sum of signed deltas — no clamping; the clamp-at-0 guard lives in `GameScreen` UI only.
- **(b)** ✓ `events.ts:buildUndoEvent` negates (`delta: -latest.delta`).
- **(c)** ✓ `HistoryScreen` renders signed deltas via `event-delta-{seq}` (e.g. `-1`, `+2` asserted in history.spec).
- **(d)** ✓ Dexie v3 games index is `"id, created_at"`; a non-indexed `quick_picks?: number[]` needs no version bump (D-9 precedent holds).
- **D-16** consistent with D-7/D-8/D-15 and correctly notes the reversal of D-15's app-level-only decision — except see F3.

### Findings

**F1 — Major — Task sequencing leaves a non-compiling repo after coder call #1.**
PLAN "Sizing" claims "tasks 1–2 are self-contained before UI work," but task 1 deletes `parseQuickPicks` (imported by `HomeScreen.tsx:5` until task 3) and task 2 replaces `createGame` (called at `HomeScreen.tsx:60` until task 3). After call #1, `tsc --noEmit` fails and the app is runtime-broken; only the per-task vitest Verify commands pass. Fix: move both deletions/replacements into task 3, or explicitly state typecheck stays red until task 3 lands. (Related minor: full e2e suite is also red from task 3 through task 5 — quick-picks.spec.ts / offline.spec.ts / game-lifecycle setup subcase stay broken until tasks 4 and 6; per-task scoped Verify commands pass, final gate catches all — acceptable but worth one sentence.)

**F2 — Major — Task 2's test instruction is not executable as written.**
"Existing createGame cases become createStartedGame cases" fails against the actual `games.test.ts`: several tests depend on unstarted semantics and break or lose meaning under mechanical conversion — "creates games…newest-first" asserts `toMatchObject({ started: false })`; "tracks last activity" asserts `idle.started === false`; "flips the started flag" becomes vacuous; "deleteGame refuses active…" uses an unstarted row as its fixture. Since the plan removes `createGame` entirely, no repo-level way to seed an unstarted row remains — task 2 must specify how those tests seed legacy rows (e.g. raw `db.games.add({…, started:false})`) and which cases are rewritten vs deleted.

**F3 — Minor — D-16 date is wrong.**
Dated 2026-07-22, but D-15 is 2026-12-10 and this feature's designer session log entry is 2026-12-12. Fix the date.

**F4 — Minor — Testid placeholders inaccurate in PLAN §1.**
"same testids: … `player-item-{n}`, `rename-{n}`" — actual SetupScreen testids are name-keyed (`player-item-Alice`, `rename-Cara`, `remove-Bob`). "Same testids" holds only if the coder keeps them name-keyed; task 3's new-game.spec.ts should assert with name keys.

**F5 — Minor — Dead code after SetupScreen removal unaddressed.**
`setStarted`'s only production caller was `SetupScreen.startGame`; `addPlayer/renamePlayer/removePlayer` become test-only surface once players live in draft state (no game row exists before Start). Plan says "no post-creation mutation surface for picks" but is silent on these repo methods — add one line: keep (unit-tested, harmless) or remove.

**F6 — Minor — PickSelector never-empty invariant only guards user actions.**
If a parent ever passes `value=[]` on mount, the component renders with nothing selected and Add enabled (no crash, contract violated). Both current parents seed from `getQuickPicks()`, which always returns non-empty (defaults fallback), so this can't arise today — one sentence in the contract suffices. Also unspecified: `value.length > maxValues` (can't arise; both flows cap at 4 and legacy stored values were capped by old `parseQuickPicks`).

**F7 — Minor — PLAN §1 wording on Start-disabled rule.**
"same rule as today's SetupScreen" is slightly off: the name check lives in Home's create card (`createGame` disabled when trimmed empty), not SetupScreen. The combined rule (non-empty name AND ≥1 player) matches the union of today's guards — wording only.

### Decision-by-decision verdicts
1. **SetupScreen removal / ephemeral drafts** — acceptable, and it *improves* on today: unstarted rows created mid-setup are currently undeletable orphans (game-lifecycle asserts setup rows expose no delete control), so removing SetupScreen also removes the orphan-creation path. Accepted regression is documented; e2e case rewrite correctly scoped.
2. **createStartedGame** — production caller coverage complete (HomeScreen + games.test.ts only); transaction over `games`+`players` matches Dexie usage in codebase. Blocked by F1/F2 fixes.
3. **parseQuickPicks deletion** — callers are exactly HomeScreen, quickPick.test.ts, and the rewritten quick-picks.spec.ts; no other references. Safe once F1 ordering is fixed.
4. **Shared pick component** — invariants hold: never-empty via last-selected-disabled (works even when the only selected value isn't a candidate); duplicates silent no-op (Set semantics + documented deduped prop); `-0` rejected by both `parsePickValue` and `isValidPickList` (`Number("-0")===0`). F6 notes.
5. **Negative deltas** — guard generalization is behavior-identical for −1 (`total+delta<0 ⇔ total≤0`); routing chips through `applyDelta` is neutral for positive deltas; undo can't push below zero given the invariant (undo negates an event already included in the total). Existing e2e clamp assertions only check `toContainText(player name)`, so the new cue wording ("only has 3") won't break scoring.spec.

### coder — 2026-12-13T04:13:55.271Z

Done. Both tasks implemented; both Verify gates pass.

## Report

**Files changed (all mine):**
- `app/src/domain/quickPick.ts` — deleted `parseQuickPicks`; added `parsePickValue` (signed, digits-only, non-zero, |v| ≤ 999), `isValidPickList`, `effectiveQuickPicks` per PLAN §2 contracts verbatim. `QUICK_PICK_INCREMENT_DEFAULTS` unchanged.
- `app/src/domain/quickPick.test.ts` — rewritten table-driven: valid `"5"/"-1"/"+3"` (+ ±999 bounds, whitespace), invalid `"0"/"-0"/"2.5"/"1e3"/"abc"/"1000"/""`; `effectiveQuickPicks` fallback cases (missing field, empty array, non-int entries, zero entries, null field, undefined game) + copy-semantics check; `isValidPickList` table.
- `app/src/domain/types.ts` — added `quick_picks?: number[]` to `Game` with the PLAN §2 doc comment verbatim. No Dexie schema change / no new version().
- `app/src/db/games.ts` — replaced `createGame(name)` with transactional `createStartedGame(name, quickPicks, playerNames)` (one `db.transaction("rw", games, players)`, row born `started: true` with `quick_picks`). Added PLAN §2 dead-code disposition notes to `setStarted`/`addPlayer`/`renamePlayer`/`removePlayer` doc comments; all four methods kept.
- `app/src/db/games.test.ts` — case-by-case rewrite per F2 (not mechanical): new dedicated transactional test (row born started + quick_picks incl. negatives, roster in same tx, sibling isolation); unstarted-semantics cases ("flips the started flag", "tracks last activity" idle row, "deleteGame refuses active…") now seed legacy rows via raw `db.games.add({…, started: false})`; remaining createGame call sites converted to `createStartedGame` (players passed at creation). setStarted/addPlayer/renamePlayer/removePlayer tests kept.
- `app/src/db/settings.ts` — `isPositiveIntList` → `isNonZeroIntList` (negatives now valid); doc comments updated.
- `app/src/db/settings.test.ts` — added negative round-trip (`[2, -5]`), zero-entry invalid case; kept `[0, -1]` fallback case.

**Test counts:** `npx vitest run src/domain` → 39 passed (5 files); `npx vitest run src/db` → 21 passed (3 files). Both exit 0.

**Scope confirmation:** did NOT touch anything under `app/src/screens/`, `App.tsx`, `router.ts`, or `app/e2e/`. Git status shows only the 7 files above as my changes (`docs/DECISIONS.md` + untracked feature docs are pre-existing from the designer session).

**Deviations:** none material. Two judgment calls: (1) renamed `isPositiveIntList` → `isNonZeroIntList` for name accuracy (plan said "becomes a non-zero-integer check"); (2) added ±999 boundary and whitespace-tolerance cases to the parse table beyond the minimum listed — all consistent with the stated contract.

**Expected red state confirmed:** HomeScreen still imports `parseQuickPicks`/calls `createGame`, so `tsc --noEmit` is intentionally broken until coder call #2 (task 3) reworks it — left untouched per instructions.

### coder — 2026-12-13T05:15:30.002Z

Tasks 3 & 4 complete. Both verify gates green; TASKS.md checked off (1–4).

**Task 3 — New Game page**
- `app/src/components/PickSelector.tsx` (new) — PLAN §4 contract: controlled value/onChange, zero I/O, rendered set = sorted union(candidates, value), never-empty + maxValues invariants via disabling, custom add through `parsePickValue` with inline `pick-error`, exact testids (`pick-toggle-{value}` incl. negatives).
- `app/src/screens/NewGameScreen.tsx` (new) — Name → Quick picks (draft seeded once from `settingsRepo.getQuickPicks()`) → players list moved verbatim from SetupScreen (same name-keyed testids, local draft state) → Start disabled until name + ≥1 player; `createStartedGame` then navigate `/game/{id}`.
- `app/src/screens/HomeScreen.tsx` — create card replaced with full-width `new-game-button`; quick-picks card reduced to read-only summary row (`qp-chip-{value}`, explicit sign for negatives) + `settings-link` → `#/settings`; edit-mode state machine deleted; legacy unstarted rows open `/game/:id` keeping "Setup" meta.
- `app/src/App.tsx` — added `#/new`, dropped the `/setup` match; **deleted** `SetupScreen.tsx`.
- `app/e2e/new-game.spec.ts` (replaces game-setup.spec.ts) + `helpers.ts` updated to drive the new flow.

**Task 4 — Settings screen**
- `app/src/screens/SettingsScreen.tsx` (new) — `settings-picks-card` with PickSelector, candidates = union(stored, defaults), persist-on-every-change via `setQuickPicks`, no Save/Cancel; route added in App.tsx.
- `app/e2e/quick-picks.spec.ts` rewritten per spec (defaults, toggle-off + add "-5" → Home summary + new-game chips, reload persistence, invalid "abc").

**One real bug found & handled:** the persist test initially failed because `goto("/")` from `/#/settings` is fragment-only navigation — Home's mount-time read raced the still-pending `-5` put (readonly IDB transactions run concurrently with active readwrite ones). Fixed in the spec by polling the raw settings table until `[1, 5, -5]` commits before navigating home — which also directly proves "persist on every change".

**Verification**
- Task 3 gate: `playwright test e2e/new-game.spec.ts e2e/scoring.spec.ts` → 7/7 ✓; `tsc --noEmit` green.
- Task 4 gate: `playwright test e2e/quick-picks.spec.ts` → 3/3 ✓; tsc green.
- Full suite: **34 passed, 1 failed** — the only failure is `game-lifecycle.spec.ts:148` (setup sub-case on old testids), exactly the expected red state for task 6. `offline.spec.ts` passes since it goes through the updated helper.

CSS additions in `app/src/index.css`: `.pick-grid`/`.pick-toggle` ghost + filled accent/danger-selected styles, ≥48px targets, reusing existing tokens; small `.card > button.block` margin rule. No commits made — changes left for your review.

### coder — 2026-12-13T05:59:36.984Z

Tasks 5–7 complete; full gate green twice in a row.

## Task 5 — per-game picks + penalties (gate: `per-game-picks.spec.ts` 5/5 ✓)
- **GameScreen.tsx**: mount effect now fetches both repos once and resolves chips via `effectiveQuickPicks(game, appLevel)`; new `applyDelta(player, delta)` is the single path for −1 button and all chips — blocks with the clamp cue when `total + delta < 0` (no event appended). Chips render explicit signs (`+5` / `-5`), negative ones get a new `.penalty` class.
- **index.css**: `button.penalty` — same pill shape as accent chips, filled `--color-danger`, white text.
- **e2e/per-game-picks.spec.ts** (new): per-game `[1,5,-5]` vs default game side-by-side; legacy row (seeded via raw IDB) renders app-level chips; penalty at 8→3 with raw-IDB assertion of `delta:-5 kind:add`, History shows "-5", Undo restores to 8 (`delta:+5 kind:undo`); −5 at total 3 blocked (cue + event count unchanged); −5 at total 5 lands on 0.

## Task 6 — history back nav + spec touch-ups (gate: 12/12 ✓)
- **HistoryScreen.tsx**: replaced `GameHeader` with own top nav — `history-back-button` "← Back to {game name}" → `/game/{id}`, game title below. GameScreen's header untouched.
- **history.spec.ts**: +test asserting the back button returns to scoring with totals intact.
- **game-lifecycle.spec.ts**: red setup sub-case fixed — seeds an unstarted row via raw IDB, asserts no delete affordance and that it opens `/game/:id`.
- **offline.spec.ts**: `createStartedGameOffline` now drives #/new (old testids were dead).

## Task 7 — full gate: `npm run check` exit 0, twice consecutively
typecheck + lint clean · vitest 60/60 · Playwright 41/41.

## Regressions found & fixed along the way
1. **Stale preview server**: a Dec-6 `vite preview` was still serving an old build on :4173, so offline.spec.ts had been passing against stale code (false green). I killed those two processes; Playwright now rebuilds fresh each run.
2. **sessions.spec.ts** used the old history→home back flow — updated to `history-back-button`.
3. **new-game.spec.ts flake**: raw `getAll()` on players is UUID-keyed → non-deterministic order; assertion now sorts names.
4. **games.test.ts flake**: two games created in the same millisecond tie on `created_at`; added a 5 ms gap so newest-first ordering is deterministic.

TASKS.md checkboxes for 5–7 are ticked. Nothing committed — left for your review.

### reviewer — 2026-12-13T06:21:23.348Z

# Code Review — game-setup-and-settings (findings only)

**Verification performed:** full `git diff` of all 27 changed/added files; contract-by-contract check against PLAN §1–§5; dangling-reference greps (`SetupScreen`, `/setup`, `parseQuickPicks`, `isPositiveIntList`, old testids, setup CSS); and an independent run of the final gate — **typecheck + lint + vitest 60/60 + Playwright 41/41 all green** (matches the coder's session-log claim).

## Contract compliance (all verified)
- **PickSelector (§4):** controlled value/onChange, zero I/O; rendered set = sorted union(candidates, value) (`PickSelector.tsx:38`); never-empty via disabled + guard (`:52`, `:79`); maxValues cap disables unselected + Add (`:44`, `:104`); removal is toggle-off with no separate control; custom add via `parsePickValue` → inline `pick-error` role=alert clamp-cue (`:113–121`); exact testids incl. raw negatives (`pick-toggle-${candidate}`, `:85`). ✓
- **createStartedGame:** one `db.transaction("rw", games, players)` (`games.ts:37`), row born `started:true` with `quick_picks`, no post-creation pick-mutation surface anywhere in the repo. ✓
- **GameScreen:** one-time mount fetch of BOTH repos resolved via `effectiveQuickPicks`, not in `refresh()`; `applyDelta(player, delta)` (`:140`) is the single path for −1 and all chips, blocking with clamp cue when `total + delta < 0` (no event appended); `saveEdit` untouched; negative chips `.penalty` filled `--color-danger` white text (`index.css:189–195`). ✓
- **Settings:** persist-on-every-change via `setQuickPicks`, no Save/Cancel (`SettingsScreen.tsx:26–30`). ✓
- **Append-only contract:** `scoreEvents.ts` not in the diff at all. ✓
- **No new deps** (package.json/lock untouched); CSS reuses existing tokens; ≥48px via `--tap-target`. ✓

## Requested verifications
1. **SetupScreen deletion:** file deleted, `/setup` match removed from App.tsx, zero dangling references (only prose comments mention it), `game-setup.spec.ts` deleted, no e2e targets old setup testids. ✓
2. **parseQuickPicks / isPositiveIntList:** fully gone; rename to `isNonZeroIntList` consistent across settings.ts + tests. ✓
3. **Coder's regression fixes — all sound.** sessions.spec history-back flow matches the new nav; new-game.spec sorted-names fix correctly addresses UUID-keyed `getAll()` non-determinism; the 5ms gap in games.test.ts (`:49`) is a legitimate determinism fix and does **not** mask a real bug — `listGames` orders on the `created_at` index only (`games.ts:48`), Dexie falls back to PK order on ties, but production can't produce same-ms creations (single user-driven creation path; `lastStartedGame` prefers `last_active_at` after touch).
4. **e2e vs acceptance criteria:** per-game-picks asserts raw-IDB `delta:-5 kind:add`, undo `+5 kind:undo`, clamp-blocked event count unchanged, −5@5→0 — all present; quick-picks persist proof uses Playwright's built-in `expect.poll` on the settings table (retrying poller, **not** a sleep) — no race-prone pattern. ✓
5. **Dead code:** HomeScreen edit-mode state machine fully removed; no SetupScreen CSS leftovers in index.css; GameHeader still used by GameScreen (not dead); lint clean (no unused imports). ✓

## Findings

**No blockers, no majors.** Three minors:

- **Minor — SettingsScreen load race can clobber stored settings** (`SettingsScreen.tsx:13–20, 26–30`): initial state is the defaults and `getQuickPicks()` resolves async; a toggle/add tap landing between first render and IDB-read completion persists a set derived from stale defaults, silently overwriting the stored value. NewGameScreen guards this exact window with its `picks === null → "Loading…"` gate (`NewGameScreen.tsx:87`); SettingsScreen doesn't. Millisecond window, but it's a real data-loss path for user settings — same null-gate (or disable until loaded) would close it.
- **Minor — unhandled rejection on Start** (`NewGameScreen.tsx:162`, `startGame` at `:70–78`): if `createStartedGame` throws, the promise rejects unobserved and the user stays on the form with no cue. Inherited pattern from old SetupScreen, but this is now the *only* creation path — a try/catch with an inline error cue would be cheap insurance.
- **Minor (spec-wording only) — history back button class** (`HistoryScreen.tsx:49–56`): PLAN §5 says "primary back button"; implementation uses `className="back"`, identical to GameHeader's existing nav style (`GameHeader.tsx:19`). Consistent with the app, deviates from the plan's wording — testid/label/route all match. No action needed unless you want the plan text corrected.

**Nits (no action required):** games.test.ts `:49` uses a 5ms sleep where other tests in the same file use explicit `created_at` overrides (`1_000`/`2_000`) — works because 5ms > Date.now() resolution, but the override pattern would be marginally more deterministic.

## Verdict
**Ship-ready.** All PLAN contracts and acceptance criteria are implemented and independently verified green; only three low-severity minors, none blocking.

