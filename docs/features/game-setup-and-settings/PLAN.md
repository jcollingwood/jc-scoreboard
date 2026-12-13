# game-setup-and-settings — dedicated New Game page, per-game quick picks (with penalties), Settings screen, History back

## Why

v1-refinements shipped app-level quick picks and the finish/delete lifecycle, but
four rough edges remain in real use:

1. **Game creation is split across two screens.** Home holds an inline
   name+Create card; tapping it lands on a *second* screen (SetupScreen) for
   players and Start. There is no single place where "set up this game" happens,
   and nowhere to configure how scoring feels *for this game*.
2. **Quick picks are app-global only, positive-only.** D-15 rejected per-game
   increments on re-entry-friction grounds — but the friction was *re-entering a
   text field every game*, which disappears if each new game is seeded from the
   app default and edited with one-tap toggles. Different games want different
   chips, and penalty-style scoring (darts "minus buttons") is impossible today:
   `parseQuickPicks` rejects negatives and GameScreen renders only `+N` chips.
3. **App configuration lives inline on Home.** The quick-picks card crowds the
   home screen and there is no home for future settings — a dedicated Settings
   screen ("model configuration form": one self-contained card per setting)
   keeps Home clean and makes each future setting a drop-in card.
4. **History dead-ends.** HistoryScreen's only nav is GameHeader's "← Games",
   which throws the user back to Home with no way back to the game they were
   scoring — jarring mid-session.

All four are local refinements on existing screens, tables, and the hash router;
none touches sync, templates, or the visual language beyond reusing Crayon Box
components (DESIGN.md v1.1). This is **step 1 toward game templates** (D-4's
later layer): per-game pick sets are the first per-game scoring primitive they
will compose — but no template system is built here.

## What

### 1. Dedicated New Game page (`#/new`) + SetupScreen reconciliation

**Route decision: new `#/new` route; SetupScreen and `/game/:id/setup` are
removed.** The user-approved form is one page, top-to-bottom: **Name → Quick
picks → Players → Start**. Keeping the old two-step flow (create-on-name on
Home, then a setup screen) cannot express that form without an artificial
split; a draft-then-create single page can.

- Home's inline create card is replaced by a single **"New Game" button**
  (`data-testid="new-game-button"`, primary, full-width per the block-button
  convention) navigating to `#/new`. No name input on Home anymore.
- New screen `app/src/screens/NewGameScreen.tsx` at route `#/new`:
  - **Name**: text input (`data-testid="new-game-name-input"`).
  - **Quick picks**: the shared `PickSelector` (§4), seeded once on mount from
    `settingsRepo.getQuickPicks()` (app-level default) into local draft state —
    so untouched = app default, exactly today's behavior.
  - **Players**: the add/rename/remove list moved verbatim from SetupScreen,
    keeping its name-keyed testids (`player-name-input`, `add-player-button`,
    `player-item-Alice`, `rename-Cara`, `remove-Bob` — keyed by player name, not
    index). Players live in local draft state until Start.
  - **Start game** (`data-testid="start-game-button"`, primary block): disabled
    until name is non-empty AND at least one player exists — the union of today's
    two guards (name check lives in Home's create card, ≥1-player check in
    SetupScreen). On tap: `gamesRepo.createStartedGame(name, quickPicks,
    playerNames)` (§2), then `navigate(`/game/${id}`)`.
- **Router stays the zero-dep hash router**: App.tsx gains two regex matches
  (`#/new`, `#/settings`) and drops the `/setup` match. No route params beyond
  the existing game-id pattern.
- **Behavior change (accepted):** drafts are ephemeral — a reload on `#/new`
  loses name/players/picks; a game row exists only once Start is tapped. This
  replaces today's mid-setup persistence (the old "persists games and rosters
  across reload" e2e case is rewritten, not preserved). Rationale: one atomic
  creation point, no orphaned unstarted rows, simpler lifecycle.
- **Legacy unstarted rows** (pre-existing DBs may contain `started: false`
  games): Home's list nav sends them straight to `/game/:id` — GameScreen
  already renders players + scoring for any game regardless of the flag; the
  row keeps its "Setup" meta. No dead setup route, no data migration.

### 2. Per-game quick picks with negative increments

**Data model — mutable `quick_picks?: number[]` field on the games table (not an
event), written once at creation.**

Add to `Game` in `app/src/domain/types.ts`:

```ts
/** This game's scoring chip values, incl. negatives for penalties (e.g.
 * [1, 5, -5]). Seeded from the app-level default at creation; optional —
 * legacy rows lack it and fall back to the app-level setting (same pattern
 * as finished/last_active_at). Mutable config on the games row, NOT an event:
 * the append-only contract applies only to score_events. */
quick_picks?: number[];
```

- **No Dexie schema change.** `quick_picks` is a non-indexed field on the
  existing `games` table — exactly the precedent set by `finished`,
  `finished_at`, and `last_active_at`. **No new `version()`** (unlike v3, which
  added a whole table). Stored as a plain array: Dexie structured-clones it;
  the JSON-string indirection exists only because the key-value `settings`
  table has no typed column.
- **Seeding at creation:** NewGameScreen's Start passes the draft selection to
  the new repository method (below); untouched draft = app-level default, so
  default behavior is unchanged.
- **Legacy fallback rule:** any game row without a valid `quick_picks` array
  resolves to the app-level setting, which itself falls back to
  `QUICK_PICK_INCREMENT_DEFAULTS`. Resolution is a pure helper (unit-tested):

```ts
// domain/quickPick.ts
/** A stored pick set is valid iff it is a non-empty array of non-zero ints. */
export function isValidPickList(value: unknown): value is number[];
/** Per-game resolution: the game's own set when valid, else the app-level
 * fallback (which callers pass in already-resolved). */
export function effectiveQuickPicks(
  game: { quick_picks?: unknown } | undefined,
  fallback: readonly number[],
): number[];
```

**Repository — `GamesRepository` (`app/src/db/games.ts`).** Replace
`createGame(name)` (whose only caller was Home's inline card) with:

```ts
/** Create a started game + its roster in ONE Dexie transaction over
 * games+players (all-or-nothing). The row is born started:true with its
 * quick_picks set — there is no unstarted phase for new games. */
async createStartedGame(
  name: string,
  quickPicks: number[],
  playerNames: string[],
): Promise<Game>;
```

One `db.transaction("rw", this.db.games, this.db.players)`; appends the game row
(`{ id, name, started: true, created_at, quick_picks }`) then one players row per
name. No post-creation mutation surface for picks is added (a started game's
chips are fixed; legacy games fall back read-only).

**Dead-code disposition after SetupScreen removal:** `setStarted`'s only
production caller was `SetupScreen.startGame`; `addPlayer/renamePlayer/removePlayer`
become test-only surface once players live in draft state (no game row exists
before Start). **Keep all four methods** — they are unit-tested, harmless, and
remain the mutation path for legacy unstarted rows; note them as such in their
doc comments.

**Negative deltas — verified feasible against the actual code:**

- `replay()` (`domain/replay.ts`) is a **uniform sum over signed deltas with no
  clamping at any layer** — an `add` event with `delta: -5` replays fine;
  `totalAfter` in the timeline can even be negative if events were hand-crafted,
  but the UI never appends such a sequence (below). D-11/m6 already accepts that
  replay does not validate.
- **Clamp-at-0 is a UI-layer invariant in GameScreen only**, not domain:
  `subtract()` refuses to append when `current <= 0` (clamp cue), and
  `saveEdit()` rejects `desired < 0`. The event contract (`delta` + kind
  add/undo/correct) already carries signed values — `correct` stores a signed
  diff, `undo` stores the negation.
- **Decision: penalties are `add` events with negative delta, and the existing
  "totals never go below 0" invariant is preserved for them.** Generalize
  GameScreen's `subtract()` guard into `applyDelta(player, delta)`: if
  `total + delta < 0`, block with the existing clamp cue (no event appended),
  mirroring today's −1 behavior exactly. Tapping −5 at total 5 lands on 0;
  tapping −5 at total 3 is blocked ("{name} only has 3 — scores can't go below
  0."). Rejected: clamping the delta to land at 0 (appends a different value
  than tapped — surprising), and allowing negative totals (breaks the invariant
  the edit input already enforces).
- **Undo of a penalty works unchanged:** `buildUndoEvent` negates the delta, so
  undoing a −5 appends +5. HistoryScreen already renders signed deltas
  (`event.delta >= 0 ? "+n" : "n"`), so penalties show as "-5".

**Parser — replace `parseQuickPicks` with a single-value parser.** The comma-text
input it served is removed (both call sites move to the toggle-based
PickSelector); its positive-only rule was a constraint of that input, not domain
law. New contract in `domain/quickPick.ts`:

```ts
/** Parse one pick value: optional leading +/- , digits only, non-zero integer,
 * |value| <= 999 (chips are one-tap; keep them small). Returns
 * { ok: true, value } or { ok: false, error }. Rejects "0", "-0", "2.5",
 * "1e3", "abc". */
export function parsePickValue(input: string):
  | { ok: true; value: number }
  | { ok: false; error: string };
```

`parseQuickPicks` and its table tests are deleted (supersedes v1-refinements §2's
positive-only rule). `QUICK_PICK_INCREMENT_DEFAULTS` stays as the ultimate
fallback and PickSelector's default candidate set.

**Settings repository (`app/src/db/settings.ts`):** `isPositiveIntList` becomes a
non-zero-integer check (stored app-level picks may now include negatives);
`getQuickPicks()` fallback logic otherwise unchanged; unit tests updated.

**GameScreen consumption:** the one-time-on-mount effect (plan-review m1 pattern,
kept) fetches **both** `settingsRepo.getQuickPicks()` and `gamesRepo.getGame(id)`
and resolves via `effectiveQuickPicks(game, appLevel)` — still not in
`refresh()`. Chip rendering: label shows the sign explicitly —
`${v > 0 ? "+" : ""}${v}` → "+1", "-5"; testid stays `chip-{name}-{value}` with
the raw value (a −5 chip is `chip-Alice--5`). Positive chips keep the accent
fill; **negative chips use the same pill shape filled `--color-danger`** with
white text — danger already means decrement/correction in DESIGN.md's color
table, so penalties read as penalties at a glance. All chips ≥ 48px tap target.

### 3. Settings screen (`#/settings`)

New route + `app/src/screens/SettingsScreen.tsx` following the **model
configuration form pattern**: one self-contained card per setting, each loading
and persisting its own value; every future setting is another card (a later
history-config screen drops in here — none built now).

- Card 1: **"Default quick picks"** (`data-testid="settings-picks-card"`) — the
  shared `PickSelector` (§4) with `value` = stored app-level set (loaded once on
  mount), `candidates` = union of stored value and defaults. **Persists on every
  change** (each toggle/add calls `settingsRepo.setQuickPicks(newValues)`
  immediately — no Save/Cancel; per-tap persistence means no lost edits, unlike
  the old edit-mode text flow).
- Home's inline quick-picks card is reduced to a **summary row**: "Quick picks"
  label + current chips rendered read-only (keep `qp-chip-{value}` testids) + a
  **Change** button (`data-testid="settings-link"`) navigating to `#/settings`.
  The old edit-mode state machine (`quick-picks-input`, Save/Cancel, error cue)
  is deleted from HomeScreen.

### 4. Shared pick-selection component contract

One component used by both NewGameScreen and SettingsScreen — no improvisation:

New file `app/src/components/PickSelector.tsx` (new `components/` dir):

```ts
interface PickSelectorProps {
  /** Accessible section label, e.g. "Quick picks" / "Default quick picks". */
  label: string;
  /** Currently selected values (deduped; any order — display is sorted). */
  value: number[];
  /** Called with the NEW FULL selection on every change (toggle or add).
   * The parent owns persistence/draft state; the component never writes. */
  onChange(values: number[]): void;
  /** Candidate toggle buttons offered. Default [1,5,10]. Rendered set =
   * sorted union(candidates, value) — a selected value ALWAYS has a button. */
  candidates?: readonly number[];
  /** Max selectable values. Default 4 (one row at the 390px viewport). */
  maxValues?: number;
}
```

Behavior contract:

- **Button grid:** one toggle per rendered candidate, sorted ascending
  (negatives first), each ≥ 48px. Selected = filled by sign (accent for +,
  danger for −) with `aria-pressed="true"`; unselected = ghost. Tapping toggles
  membership and calls `onChange` with the new full array.
- **Invariants enforced in-component:** selection is never empty (the last
  remaining selected button is disabled) and never exceeds `maxValues`
  (unselected buttons + Add are disabled at the cap). These guards cover user
  actions; parents must pass a non-empty, ≤`maxValues` initial `value` — both
current parents seed from `getQuickPicks()`, which always returns a valid set,
so this cannot arise today.
- **Custom add row:** text input (`data-testid="pick-add-input"`, placeholder
  "e.g. -5 or 20") + **Add** button (`data-testid="pick-add-button"`), validated
  by `parsePickValue`. Invalid → inline cue `data-testid="pick-error"`
  (role=alert, clamp-cue styling), selection unchanged; valid duplicate →
  silent no-op.
- **Removal is toggle-off.** Because the rendered set always includes every
  selected value (union rule), there is no separate remove control — spec this
  so a coder doesn't add one.
- **Testids:** `pick-toggle-{value}` with the raw value (`pick-toggle--5` for −5),
  plus `pick-add-input`, `pick-add-button`, `pick-error`. Parents wrap it in
  their own card and carry parent-level testids (`new-game-picks-card`,
  `settings-picks-card`).
- **Controlled, zero I/O:** no repository access inside the component; plain
  React + existing CSS tokens (no new dependencies). No unit tests for the
  component — matching the repo convention that vitest covers domain/db only and
  Playwright covers UI.

### 5. History back button

HistoryScreen replaces GameHeader with its own top nav: a primary back button
`data-testid="history-back-button"` labeled **"← Back to {game name}"** linking
to `/game/{id}` (the scoring view), with the game title below in the existing
`.title-wrap` styling. GameHeader's "← Games" stays on GameScreen, where it is
correct. One tap back to scoring; one more tap home — no dead end.

## Out of scope

- **Game templates / scoring modes** (D-4's later layer). Per-game pick sets are
  the first primitive they will compose; nothing template-shaped is built here.
- **History configuration options.** The Settings card pattern makes a future
  history-config screen trivial, but no history options exist now.
- **Editing a started game's picks after start** (written once at creation;
  legacy games fall back to app-level read-only).
- **Mid-draft persistence on the New Game page** — drafts are ephemeral by
  design (§1 behavior change).
- Per-player chip sets, pick reordering UI, or more than 4 picks.
- Sync, sharing/backup/export, dark mode, icon work — all previously deferred
  (D-3/D-5/D-12/D-13) and untouched here.

## Acceptance criteria

Each criterion is verified by the `Verify` command of its TASKS.md entry; the
final gate for the chain is `cd app && npm run check`.

1. **New Game page.** Home shows a "New Game" button (no inline name input);
   tapping it opens `#/new` with sections in order Name → Quick picks → Players
   → Start, and the hash route survives reload. *(e2e: new-game.spec.ts.)*
2. **Atomic start.** Starting from New Game creates exactly one game row
   (`started: true`, `quick_picks` stored) plus all players in one transaction,
   and lands on the scoring view; Start is disabled until name + ≥1 player.
   *(unit: games.test.ts; e2e: new-game.spec.ts.)*
3. **Per-game picks with seeding.** With app-level [1,5,10]: a game created with
   10 toggled off and −5 added renders chips `+1 +5 -5` in GameScreen; a second
   game left untouched renders `+1 +5 +10`; a legacy row without the field
   (seeded via `page.evaluate`) renders the app-level set. *(unit:
   effectiveQuickPicks table test; e2e: per-game-picks.spec.ts.)*
4. **Penalty scoring.** Tapping −5 at total 8 → total 3, with an appended event
   of `delta: -5`, `kind: "add"` (asserted via raw IndexedDB read); History shows
   "-5"; Undo restores the total to 8 via a +5 undo event. *(e2e:
   per-game-picks.spec.ts.)*
5. **Clamp invariant for penalties.** Tapping −5 at total 3 is blocked with the
   clamp cue and appends no event (event count unchanged); tapping −5 at total 5
   lands exactly on 0. *(e2e: per-game-picks.spec.ts.)*
6. **Settings screen.** App-level defaults are edited from `#/settings` with the
   same PickSelector; changes persist across reload and seed subsequent new
   games; Home's summary row reflects the stored value and links into Settings.
   *(e2e: rewritten quick-picks.spec.ts.)*
7. **Signed pick parsing.** `parsePickValue` accepts "5", "-1", "+3"; rejects
   "0", "-0", "2.5", "1e3", "abc", and magnitudes > 999 (table test). *(unit:
   quickPick.test.ts.)*
8. **History back.** HistoryScreen shows "← Back to {name}"; tapping it returns
   to the game's scoring view with totals intact. *(e2e: extended
   history.spec.ts.)*
9. **Contracts intact.** `ScoreEventsRepository` still exposes append+reads only
   (existing unit test unmodified); all pre-existing e2e specs pass after their
   documented rewrites; full check green. *(unit + `npm run check`.)*
