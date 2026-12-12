# v1-refinements — game lifecycle end, configurable quick picks, history dates

## Why

The MVP shipped the core loop (create → score → correct → review) but leaves
three rough edges that make the app feel unfinished in real use:

1. **Games never end.** The Home "Saved games" list grows forever with no
   terminal state — there is no way to mark a game finished, and no way to
   remove one, so stale rows accumulate indefinitely.
2. **Quick-pick increments are hardcoded** (`[1, 5, 10]` in
   `app/src/domain/quickPick.ts`). The MVP PLAN already promised "configurable
   per app later"; different games (e.g. darts-style or high-scoring yard
   games) want different chip values.
3. **History timestamps are time-only** (`toLocaleTimeString()` in
   HistoryScreen — known nit m10 from the 2026-01-06 review). A game resumed
   days later shows a timeline with no dates, so it's impossible to tell when
   each scoring session happened.

All three are small, local refinements on existing screens and tables; none
touches sync, templates, or the visual language beyond reusing existing
components (Crayon Box per DESIGN.md v1.1).

## What

### 1. Game lifecycle end: finish + delete finished games

**Data model — mutable `finished` flag on the games table (not an event).**

Add to `Game` in `app/src/domain/types.ts`:

```ts
/** True once the user has ended the game; scoring is locked, the game is
 * excluded from resume, and it becomes deletable. Optional: pre-existing
 * rows simply lack it (same pattern as last_active_at). */
finished?: boolean;
/** Epoch ms when finishGame() was called; shown nowhere in v1 but useful
 * for future "ended X days ago" display and debugging. */
finished_at?: number;
```

Rationale against a `finish` event:

- D-7's append-only contract applies **only to `score_events`**; game/roster
  records are explicitly mutable ("plain mutable records — the append-only
  contract applies ONLY to score_events", `db/games.ts`). Lifecycle state is
  metadata, not score state.
- **Precedent exists**: `started` and `last_active_at` are already mutable
  flags on the same table, flipped by ordinary updates (`setStarted`,
  `touchGame`).
- HomeScreen lists games from the `games` table alone; deriving "finished"
  from events would force an event-log read per game (N+1) just to render a
  list row.
- Undo/correct semantics are meaningless for lifecycle flags — there is no
  derived total that replays them.

No Dexie schema change: `finished`/`finished_at` are non-indexed fields on an
existing table, so **no new `version()`** is required (the settings table in
refinement 2 does add one).

Repository changes (`GamesRepository`, `app/src/db/games.ts`):

- `finishGame(gameId: string): Promise<void>` — sets `{ finished: true,
  finished_at: Date.now() }`. No-op-safe if the row is missing.
- `deleteGame(gameId: string): Promise<void>` — deletes the game row, its
  players, and its score_events **in one Dexie transaction** over all three
  tables (all-deleted-or-nothing). Lives on `GamesRepository` (which holds
  the raw `ScoreEventsDb`), NOT on `ScoreEventsRepository`, so the existing
  append-only surface test (`scoreEvents.test.ts`: "exposes append and reads
  only") stays green. This is a **documented, deliberate exception** to
  event immutability: whole-game disposal of a *finished* game at user
  request is data deletion, not log mutation — the per-event contract (no
  update/delete/put on `ScoreEventsRepository`) is unchanged and still
  enforced by its unit test.
- `lastStartedGame()` — filter becomes `g.started && !g.finished` so finished
  games are never resume targets.

**UI behavior.**

*Finish flow (GameScreen):*

- GameScreen loads the game row (`gamesRepo.getGame`) alongside players and
  events; it renders two modes:
  - **Active** (`!game.finished`): current layout, plus a "Finish game"
    button in the header area (next to the existing History link). Tapping it
    reveals an inline confirm row — `data-testid="finish-confirm"` with text
    "Finish this game? Scoring will be locked." and **Confirm finish**
    (`data-testid="confirm-finish-button"`) / **Cancel** buttons. Confirm
    calls `gamesRepo.finishGame(gameId)` then refreshes. (Inline confirm, not
    `window.confirm`: matches the app's existing inline-cue pattern — e.g.
    clamp cue — and is trivially testable in Playwright.)
  - **Finished** (`game.finished`): read-only. All per-player controls (−,
    chips, Undo, Edit) are removed from render; a "Finished" tag
    (`data-testid="finished-tag"`, styled like the existing Leader! tag —
    `--text-xs`, wobbly radius, muted ink border) appears in the header area.
    Totals and the History link remain visible. No Finish button is shown.
- SetupScreen needs no change: a finished game has `started === true`, so the
  existing bounce-to-game-screen effect already applies.

*Delete flow (HomeScreen):*

- List rows for finished games show meta **"Finished"** instead of "In
  progress" (`list-item-meta`) and gain a **Delete** button
  (`data-testid={`delete-${game.name}`}`, `--color-danger` ghost styling per
  the corrections-button convention). Row restructure (plan-review M1): the
  current row is a single `<button class="list-item">`; nested buttons are
  invalid HTML. Make the `<li>` a flex container with the existing nav button
  and the Delete button as **siblings**; keep `game-item-{name}` on the nav
  control. In-progress and setup
  rows get no delete affordance — only finished games can be deleted (this is
  what makes deletion safe without a scary confirmation for live data).
- Tapping Delete reveals an inline confirm in that row (`data-testid=
  `delete-confirm-${game.name}``: "Delete {name} and its history? This can't
  be undone." + **Confirm delete** / **Cancel**). Confirm calls
  `gamesRepo.deleteGame(game.id)` then refreshes the list; the row disappears.

### 2. Configurable quick-pick increments (app-level setting)

**Where config lives: app-level, in a new Dexie `settings` table.**

Decision rationale (per-game rejected):

- The MVP PLAN's own wording is "configurable **per app**, applied via a
  single tap" — this refinement delivers exactly that.
- Quick-pick values are a **thumb-ergonomics preference of the user/device,
  not game state**: the same hand taps every game. Per-game config would force
  re-entry on every new game (friction in the core loop) and buy nothing for
  v1's generic scorekeeping — per-game scoring modes arrive with templates
  (out of scope here).
- App-level needs one small key-value table; per-game would mean a field on
  `Game` *plus* editor UI in SetupScreen, doubling the surface.

Schema (`ScoreEventsDb`, `app/src/db/scoreEvents.ts`) — new Dexie version.
List the **full** schema (all four tables) in v3, repeating the v1/v2 index
definitions verbatim plus `settings`:

```ts
this.version(3).stores({
  score_events: "id, game_id, player_id, seq",
  games: "id, created_at",
  players: "id, game_id",
  settings: "key", // key-value app settings; value is JSON-serialized
});
```

Note (plan-review B1, verified 2026-12-10): Dexie does **not** drop tables
omitted from a new version — an empirical fake-indexeddb test confirmed
`score_events` survives the existing v1→v2 upgrade (which omits it) with rows
intact; only `stores({ table: null })` drops. Listing all four tables is
defensive practice for explicit migration control, not a data-loss fix.
A unit test must still prove the v2→v3 path: seed a DB at the old schema,
reopen at v3, assert all three original tables exist with rows intact.

New type in `domain/types.ts`:

```ts
export interface Setting {
  key: string;
  /** JSON-serialized value (e.g. [1,5,10] for quick_picks). */
  value: string;
}
```

Repository — new file `app/src/db/settings.ts` with `SettingsRepository`
(constructed from the shared db via `getSharedDb`, exported alongside the
other repos in `state/repos.ts` as `settingsRepo`):

- `async getQuickPicks(): Promise<number[]>` — reads key `"quick_picks"`;
  returns parsed value if it is a valid array (per validation below), else
  falls back to `QUICK_PICK_INCREMENT_DEFAULTS`.
- `async setQuickPicks(values: number[]): Promise<void>` — upserts
  `{ key: "quick_picks", value: JSON.stringify(values) }` (Dexie `put`).

**Validation (pure domain helper, unit-tested):** extend
`app/src/domain/quickPick.ts`:

```ts
/** Parse user input like "1, 5, 10" into validated increments.
 * Returns { ok: true, values } or { ok: false, error }. Rules:
 * - split on commas and/or whitespace; every token must be a positive integer
 *   (no zero, no negatives, no non-integers);
 * - duplicates are removed; result is sorted ascending;
 * - at least 1 and at most 4 values (4 chips is the max that fits one row
 *   in the 390px viewport). */
export function parseQuickPicks(input: string):
  | { ok: true; values: number[] }
  | { ok: false; error: string };
```

`QUICK_PICK_INCREMENT_DEFAULTS` stays as the fallback/default.

**UI behavior (HomeScreen — no new screen):** a compact settings card below
the create-game card, `data-testid="quick-picks-card"`:

- Display mode: label "Quick picks" + the current chips rendered read-only
  (`+1 +5 +10`, styled like scoring chips but disabled) + an **Edit** button
  (`data-testid="edit-quick-picks-button"`).
- Edit mode: a single text input (`data-testid="quick-picks-input"`)
  pre-filled with the current values comma-separated, placeholder "e.g. 1, 5,
  10", plus **Save** / **Cancel**. Save runs `parseQuickPicks`; on failure it
  shows an inline error cue (`data-testid="quick-picks-error"`, same pattern
  as the clamp cue) and stays in edit mode; on success it calls
  `settingsRepo.setQuickPicks(values)` and returns to display mode.

**Consumption (GameScreen):** replace the direct import of
`QUICK_PICK_INCREMENT_DEFAULTS` with a one-time read: fetch
`settingsRepo.getQuickPicks()` **once on mount** into state — do NOT add it
to `refresh()`, which re-runs after every mutation. Render chips from state.
Chips keep their existing
testid scheme (`chip-{player}-{increment}`) so e2e selectors adapt naturally.

### 3. History timestamps show the date for non-today events

Pure presentation change; no data model impact (events already carry `ts`).

New pure helper in a new file `app/src/domain/timeFormat.ts`:

```ts
/** Same local day as now → "2:14 PM"; otherwise "Jan 5, 2:14 PM"
 * (toLocaleDateString + toLocaleTimeString). */
export function formatEventTime(ts: number): string;
```

Implementation: compare `new Date(ts)` against `new Date()` on local
year/month/day (`getFullYear/getMonth/getDate`); same day →
`toLocaleTimeString()`, else `` `${d.toLocaleDateString()} ${d.toLocaleTimeString()}` ``.

HistoryScreen swaps `new Date(event.ts).toLocaleTimeString()` for
`formatEventTime(event.ts)` (same testid, `event-ts-{seq}`). HomeScreen and
other screens are untouched — m10 was scoped to the history view.

## Out of scope

- **Archive mode** for finished games (v1 offers delete only; "archive" can be
  a later flag if users want non-destructive hiding).
- Deleting in-progress or setup-phase games (only `finished` games are
  deletable — deliberate safety boundary).
- Per-game quick-pick increments, per-player chip sets, or any template /
  scoring-mode system (D-4's later layer).
- Any settings beyond quick picks (no general settings screen; the key-value
  table is simply extensible when a second setting appears).
- Date display on Home list rows, relative timestamps ("2 days ago"), or
  timezone handling.
- Sync, sharing, dark mode, icon work — all previously deferred (D-3/D-5/
  D-12/D-13) and untouched here.

## Acceptance criteria

Each criterion is verified by the `Verify` command of its TASKS.md entry; the
final gate for every task chain is `cd app && npm run check`.

1. **Finish a game.** In an active started game, tapping "Finish game" shows
   the inline confirm row; confirming sets `finished: true` (persisted —
   survives reload), removes all scoring controls from GameScreen, and shows
   the Finished tag with totals intact. Cancel leaves the game fully
   interactive. *(e2e: new `game-lifecycle.spec.ts`; unit: games repo test.)*
2. **Finished games are not resume targets.** Deterministic scenario:
   create two active games, finish the second (last-started) one; Home's
   resume card names the *other* game by testid (`resume-card` +
   "In progress: {name}"), and the finished game's list row reads "Finished".
   *(e2e: `game-lifecycle.spec.ts`.)*
3. **Delete a finished game.** A finished game's Home row has a Delete button;
   confirming deletes the game, its players, and all its score_events in one
   transaction (asserted via repository state after delete), and the row is
   gone from the list. In-progress and setup rows expose no delete control.
   *(e2e: `game-lifecycle.spec.ts`; unit: games repo test incl. cascade +
   transactional behavior.)*
4. **Append-only contract intact.** `ScoreEventsRepository` still exposes no
   update/delete/put/bulkDelete/clear surface (existing unit test passes
   unmodified), and all pre-existing e2e specs (scoring, corrections,
   rapid-taps, sessions, offline) pass unchanged. *(unit + full check.)*
5. **Quick picks default.** With no stored setting, GameScreen renders the
   `+1 +5 +10` chips exactly as before. *(existing e2e scoring spec passes;
   unit: settings repo fallback test.)*
6. **Quick picks configurable and persistent.** Setting "2, 3" from the Home
   quick-picks card makes GameScreen render `+2 +3` chips that score correctly
   (tapping appends an add event with delta 2/3), and the choice survives a
   full page reload. *(e2e: new `quick-picks.spec.ts`; unit: settings repo
   round-trip test.)*
7. **Quick picks validation.** Saving "0, -1", "abc", or five values shows the
   inline error cue, keeps edit mode open, and leaves the previously stored
   value unchanged; saving a valid list with duplicates ("5, 1, 5") stores the
   deduped sorted result `[1, 5]`. *(unit: `parseQuickPicks` table test; e2e:
   one invalid-input case in `quick-picks.spec.ts`.)*
8. **History dates.** `formatEventTime` returns time-only for a timestamp on
   the current local day and date+time for any other day (unit-tested with
   fixed timestamps, including yesterday and an earlier month); HistoryScreen
   renders via this helper — today's events look exactly as before, and a
   backdated event (seeded in e2e by appending one with an old `ts` via
   `page.evaluate`) displays its date. *(unit: timeFormat test; e2e: extended
   `history.spec.ts`.)*
