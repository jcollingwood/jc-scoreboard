# Game templates — configurable game-format library

## Why
D-4 promised game templates as "a later layer built by composing game-config
primitives"; D-21 shipped the first slice (the Classic/Custom game-type card)
and deferred "more templates, template-name storage". Today a recurring game
format costs the user a chip-toggling ritual every game (or editing the
app-wide quick-picks setting, which only seeds new games and is shared by all
formats). The user asked for configurable game templates: per-user, local,
with a few shipped presets as examples, acting as the library game formats are
chosen from — expected to REPLACE the app-level quick-picks setting. This
feature delivers that library and retires the setting.

## What

A named, reusable **game-format library**: each template captures exactly the
two per-game config primitives a game varies at creation — quick picks (incl.
negatives) and the leader rule. Templates live in a new Dexie `templates`
table; a few presets ship in code; the New Game screen gains a template picker
(replacing the Classic/Custom game-type card, which the library absorbs); a
dedicated `#/templates` screen manages user templates; the app-level
`quick_picks` setting is migrated into a user template and removed.

### 1. Template data model

```ts
export interface GameTemplate {
  id: string;            // crypto.randomUUID() — table keyPath
  name: string;          // non-empty after trim; NOT unique (ids are)
  quick_picks: number[]; // non-zero ints incl. negatives (isValidPickList)
  leader_rule: LeaderRule; // "high" | "low" | "off"
  created_at: number;
  updated_at: number;    // set on every edit; initialized to created_at
}
```

- **Nothing else now.** A template is exactly the set of things a game can
  vary at creation today. Roster defaults, target-score/win modes, tags, and
  categories are future additive fields (see Future considerations) — adding
  them later needs no migration because optional non-indexed fields are the
  established pattern (D-16/D-21/D-23).
- **No `source` column.** DB rows are user-created by construction; presets
  never enter the table (below). The UI distinguishes origins by where a row
  came from (catalog vs. repo), not by a stored field.
- **Presets: code-shipped and immutable.** `domain/templates.ts` exports a
  `BUILT_IN_TEMPLATES` catalog (const array, ordered; Classic first). Presets
  are never written to Dexie, so they cannot be edited, deleted, or drifted by
  user data — and app updates can add/adjust presets with zero migration or
  seed-flag logic. **Editing a preset = duplicate**: a "Duplicate" action
  creates a user template pre-filled with the preset's values (new id, user
  renames it). The duplicate is fully editable and deletable. Rejected:
  seeding presets into the DB on first run — requires a seeded-version marker,
  "restore deleted presets" logic, and makes preset evolution across updates a
  migration problem.
- **Provenance:** `games.template_id?: string` — optional, non-indexed, no
  schema bump (D-16 precedent). Written once at creation when the game started
  from an untouched template selection; **never used for resolution** (games
  resolve from their own snapshot fields only), so deleting a template can
  never corrupt a game's meaning. It enables future per-template grouping/
  stats without a later schema conversation.
- **Naming collision:** `NewGameScreen.tsx:19` defines a local
  `type GameTemplate = "classic" | "custom"` (the game-type-card state).
  It collides with this interface and is **removed in task 4**, where the
  picker replaces the card that used the union.

### 2. Storage — new Dexie `templates` table (version-4 bump)

A new table requires a version bump — exactly what v3 did for `settings`.
Per the v3 precedent in `db/scoreEvents.ts`, version 4 **restates the full
schema verbatim**:

```ts
this.version(4).stores({
  score_events: "id, game_id, player_id, seq",
  games: "id, created_at",
  players: "id, game_id",
  settings: "key",
  templates: "id, updated_at",
});
```

- `updated_at` is indexed (not merely `id`) so future "recently edited"
  ordering and sync-delta scans need no second bump. The index is **unused in
  v1** — the library sorts in memory (user templates alphabetically by name —
  small N, predictable) — but it is harmless on a brand-new table, so it is
  kept rather than dropped.
- Rejected: storing templates as a JSON array under a `settings` key —
  templates are entities (per-row CRUD, future sync mapping), not one app
  setting; a blob forces whole-array read-modify-write and has no row
  semantics to sync or query against.
- A `TemplatesRepository` (`db/templates.ts`) exposes list/get/save/remove —
  no other mutation paths. Unit tests follow the fake-indexeddb pattern; the
  **v3→v4 migration test lives in `db/migrate.test.ts`** (named explicitly so
  it is not stranded in a file a later task deletes): seed a DB at the v3
  schema using the V2Db seeding pattern of the existing v2→v3 test in
  `db/settings.test.ts`, with rows in all four existing tables, reopen under
  `ScoreEventsDb`, assert every row survives and `templates` is usable. When
  `db/settings.test.ts` is deleted (task 6), its v2→v3 upgrade test **moves
  into `db/migrate.test.ts`** — upgrade-path coverage is preserved, not lost.
- **Snapshot invariant (states the compat contract):** games already snapshot
  `quick_picks` + `leader_rule` at creation (`createStartedGame`). Templates
  are a config INPUT, not a live reference — editing or deleting a template
  NEVER rewrites, re-resolves, or breaks any existing game. Games resolve
  from their own stored fields forever.

### 3. Replacing the app-level quick-picks setting

The user expects templates to replace the quick-picks setting. Concretely:

**Surfaces**
- `SettingsScreen` + the `#/settings` route: **removed**. The screen had
  exactly one card (default quick picks); with it gone, an empty Settings
  stub pointing at templates would be chrome without content. Templates get
  the dedicated screen in §5 instead. The `settings` TABLE stays (migration
  source; D-15 anticipated a future general settings screen — the route can
  return later if ever needed).
- `HomeScreen` quick-picks summary card: **removed**. Its job — "what will
  seed my game" + a path to configure it — is now expressed by the New Game
  template picker. Home stays a launcher (new-game / resume / list).
- `SettingsRepository.getQuickPicks/setQuickPicks` + their tests: **removed
  in the surface-cleanup task (task 6), together with their last call sites**
  (SettingsScreen + HomeScreen card; NewGameScreen's read goes in task 4,
  GameScreen's in task 3). Ordering rule: call sites must die before the
  methods, or an intermediate task's `build` verify (tsc) fails on stale
  references. `GameScreen`'s legacy fallback stops reading settings and
  resolves to the built-in Classic default instead (§4 chain). After
  migration, NOTHING reads the settings table at runtime.

**One-time boot migration** (idempotent, single Dexie transaction over
`settings` + `templates`, awaited in app bootstrap before first render):
if the `settings.quick_picks` row exists → parse it → valid list: create user
template **"My picks"** with the stored picks + leader `"high"` → delete the
row. Malformed/invalid value: delete the row, create nothing (today's
`getQuickPicks` already treats malformed as "use defaults" — same semantics).
Row absent: no-op. Always-seed (rather than seeding only when ≠ [1,5,10])
because a row exists only if the user once touched Settings — silently
dropping it would lose data; a "My picks" duplicate of Classic is harmless
and deletable. The row deletion makes re-runs no-ops.

**Failure handling & code home:** the migration lives in a new `db/migrate.ts`
(exporting `migrateLegacyQuickPicks`; tests in `db/migrate.test.ts`). The app
bootstrap gains an async step in **`main.tsx`** (which currently renders
synchronously) that awaits the migration before first render — but a throwing
migration is **caught and logged so the app still renders** (no brick): the
settings row remains and the idempotent migration retries on the next boot.
A unit test covers the throw path. StrictMode's double-mount is safe for the
same idempotency reason, and offline boot stays covered by `offline.spec.ts`
(D-3). Disposition of the settings code: once `getQuickPicks/setQuickPicks`
are removed (task 6), `db/settings.ts` is an empty shell — it and the
`settingsRepo` export in `state/repos.ts` are **deleted** (the `settings`
TABLE itself stays — migration source; D-15), and `db/settings.test.ts` is
deleted after its v2→v3 upgrade test moves into `db/migrate.test.ts`.

**Resolution chain (concrete)**
- **New game creation:** a template is selected → the game snapshots that
  template's `quick_picks` + `leader_rule` and records `template_id`.
  "Custom" is chosen → the game snapshots the draft values, no `template_id`.
  The initial draft is the built-in Classic values ([1,5,10], `"high"`) —
  identical to today's default behavior on a fresh install.
- **Existing games (display, replay, summary chips):**
  `games.quick_picks` when valid → else built-in Classic `[1,5,10]`
  (`effectiveQuickPicks(game, QUICK_PICK_INCREMENT_DEFAULTS)` — the fallback
  constant is already exported; Classic's preset picks reference the SAME
  constant, one source of truth). Leader rule: `effectiveLeaderRule`
  unchanged (legacy → `"high"`).
- **Legacy games without `quick_picks`:** they resolve to `[1,5,10]` going
  forward. **Accepted consequence (flagged):** a game created before D-16
  while the app setting was customized (e.g. [1,5,−5]) will show [1,5,10]
  instead of the old custom set. Rejected alternative: backfilling legacy
  rows from the migrated setting at boot — every legacy-field precedent in
  this repo (D-16 quick_picks, D-21 color/leader_rule, D-23 round) resolves
  via fallback and NEVER backfills; mutating history rows for a ~1-week-old
  family install isn't worth breaking that.
- **Affected e2e (migrated in TASKS.md task 7):** `quick-picks.spec.ts`
  (Settings/Home behavior → rewritten as migration + legacy-resolution
  tests), `per-game-picks.spec.ts` + `game-config.spec.ts` (game-type-card
  driving → template-picker driving), `new-game.spec.ts` (card-order test +
  `template_id` provenance assertions in the "Atomic Start" test),
  `game-lifecycle.spec.ts` (home card-order assertion includes
  `quick-picks-card`), `offline.spec.ts` (verify only).

### 4. New Game flow — template picker replaces the game-type card

**Decision: option (a) — the template picker REPLACES the Classic/Custom
game-type card.** Rationale: "Classic" IS a built-in preset ([1,5,10]/high)
and "Custom" IS free-form composition — keeping both concepts alongside the
library is redundant vocabulary. The library absorbs both: built-in presets
are the one-tap formats, and **Custom survives as the sheet's LAST row**
(same selectable treatment as the other templates) whose viewing state
reveals today's manual controls verbatim (PickSelector + Highest/Lowest/Off
segmented control + hint line).

**One pattern for all sizes: the sheet picker (D-25).** The original ≤6
inline-grid / ≥7 sheet threshold was **RETIRED during design review**
(2026-12-18): the approved 02 sheet pattern is canonical for ALL library
sizes (the inline grid, prototype 01, is a frozen reference in the explore
folder). The flow: a collapsed **"Choose template…" row** (the current
selection's name + caret only) opens a **bottom sheet** (D-18 mechanics:
scrim, sticker card, translateY + `--ease-standard`) with a name-filter
**search input** (label above, ≥ 12px gap) + **name-only rows** ≥ 56px —
presets first (quiet "Preset" tag), user templates alphabetical, **Custom
LAST** — and a "No templates match" hint when the filter empties the list.
Search wins over scrolling once the library outgrows a sheetful. DESIGN.md
conventions apply: selection is never color-alone (2.5px ink ring + ✓ blob
badge + `aria-pressed`, the swatch/segmented precedent), targets ≥ 48px,
≥ 12px gaps below shadowed elements (sticker-shadow rule).

**Flow states**
- On mount: built-in **Classic is preselected**; the collapsed row shows its
  name, and the **bottom viewing section** under the row shows the selected
  template's config.
- The viewing section is the single place a template's config appears (row
  names are identity, not config): **preset** = read-only summary (name +
  mini chips + leader line with star glyph) — today's Classic summary,
  generalized; **Custom** = the existing manual controls + a contextual
  **"Save as template…"** ghost opening a name-input sheet (D-18 mechanics)
  → creates a user template from the current draft. Save-as is contextual
  to the Custom state, not persistent chrome. This is the primary creation
  path ("what I'm doing now is a format I'll repeat").
- Tapping a sheet row selects it (ring + ✓) and the viewing section updates
  live. There is no "Customize" ghost — Custom is selected like any other
  template (draft-retention rule preserved: switching never resets edits).
- **Edit/delete are NOT offered inside the New Game flow** — they live on
  the management screen (§5), reached from the Home-screen "Game templates"
  entry (prototype 05). No management link inside the New Game flow.
- **Start:** guards unchanged (name + ≥ 1 player); `createStartedGame`
  additionally persists `template_id` when the game started from an
  untouched template selection.

### 5. Template management — dedicated `#/templates` screen

A list screen in the Home-screen family (new `#/templates` branch in the
`App.tsx` route matcher; Settings route removed per §3):
- **Entry point (option A, prototype 05):** a "Game templates" row in the
  Home-screen menu stack (second card — New Game → Game templates → Resume;
  the removed Quick-picks card's slot) — label left + muted caret right,
  full-row tap surface (DESIGN.md v1.7 Home menu entry row).
- **Rows:** name (`--text-md` weight 800) + mini-chip pick summary + leader
  line. Built-ins carry a quiet "Preset" tag and offer ONLY "Duplicate" — no
  edit/delete by construction (they are code; there is no row to mutate).
- **User templates:** "Edit" opens the **template editor sheet** (name input
  + PickSelector + Highest/Lowest/Off segmented control — the same sheet
  component as Save-as, reused for create/edit), "Duplicate" (user copy),
  and "Delete" with the app's established **two-step confirmation** (Home
  delete-game / End-game pattern: message + danger-filled confirm).
- **"New template" dashed add card** at the END of the list (D-21
  convention) opens the editor sheet empty.
- Validation on save: non-empty name; picks via `isValidPickList` (fail-fast
  cue, never a silent bad row).

### 6. Shipped presets (placeholder content — user-editable via duplicate)

Ordered catalog in `domain/templates.ts`; Classic is pinned first because it
is the default selection AND the legacy fallback:

| # | Name | Quick picks | Leader | Note |
|---|------|-------------|--------|------|
| 1 | Classic | `[1, 5, 10]` | high | Built-in default; picks === `QUICK_PICK_INCREMENT_DEFAULTS` (single source of truth) |
| 2 | Cornhole | `[1, 3]` | high | Real cornhole bag values (1-pt / 3-pt) |
| 3 | Basketball | `[1, 2, 3]` | high | Free throw / field goal / three |
| 4 | Golf | `[1, 2, 3]` | low | Stroke play — lowest wins; demonstrates the "low" rule |
| 5 | Penalty | `[-1, -5, -10]` | high | All-negative counting, closest to zero leads; demonstrates negative picks (revives D-21's deferred "Penalty template") |

All except Classic are explicitly example/placeholder content (per the
feature request) — users duplicate and tune them into their own.

## Design reference
The design-iterate pass (TASKS.md task 1) is DONE — explored, approved, and
adopted 2026-12-18 (DESIGN.md v1.7, D-25). Approved prototypes (this
folder's `design/`):
- `design/02-sheet-picker.html` — CANONICAL template picker: the sheet
  pattern is the single flow for ALL library sizes (the ≤6/≥7 inline-grid
  threshold was retired during review)
- `design/03-manage.html` — `#/templates` management list + two-step delete
- `design/04-editor-sheet.html` — template editor / save-as sheet
- `design/05-home-entry.html` — Home-screen "Game templates" entry (option A)
All must conform to `docs/design/DESIGN.md` v1.7. `01-inline-grid.html` is a
frozen reference (not adopted — superseded by the sheet pattern) and stays
in `docs/design/explore/template-picker/` with the exploration record.

## Out of scope
- Sharing/exporting templates (file export, share links) and any server sync
  or multi-device template sync (D-3/D-7 layering stays untouched)
- Categories/tags and any search beyond the picker's name filter
- Per-template roster defaults (default players/colors) and target-score /
  win-condition / round-structure modes (rounds stay always-on global, D-23)
- A configurable app-level default template (v1 default = built-in Classic)
- Template usage stats ("used in N games") beyond the stored `template_id`
- Editing/deleting templates mid-game or after start (games are snapshots)
- In-place editing or deletion of built-in presets (duplicate-only)
- Player crayon colors inside templates (roster is per-game; D-21 scope)
- Backfilling `quick_picks`/`leader_rule` onto legacy game rows (§3)
- Resurrecting a general settings hub (route removed; can return later)
- Any new npm dependencies (D-8)

## Acceptance criteria
- [ ] Matches the approved prototype in `design/` and conforms to DESIGN.md
      v1.7 (incl. conventions added by the task-1 adoption pass).
- [ ] Picker (single sheet pattern, all library sizes): the collapsed
      "Choose template…" row opens the sheet with a working name filter
      (empty result shows the "no match" hint); rows are name-only;
      selection is ring + ✓ (never color-alone); Custom is the last row and
      its viewing state carries the manual controls + contextual Save-as.
- [ ] Presets are immutable: no edit/delete affordance exists for built-ins;
      Duplicate produces an editable, deletable user copy pre-filled with the
      preset's values; preset content is code-shipped (survives any DB state).
- [ ] Save as template: from the Custom viewing state, "Save as template…"
      with a name creates a user template persisted in the `templates`
      table; it appears in the picker and on `#/templates` and survives
      reload.
- [ ] Management screen: create (dashed add card), edit (sheet), duplicate,
      and delete (two-step confirm) work for user templates; invalid names or
      empty pick lists are rejected with a visible cue and persist nothing.
- [ ] Home screen: a "Game templates" entry row (label left + muted caret
      right, full-row tap) opens `#/templates`, per prototype 05.
- [ ] Snapshot invariant: a game created from a template keeps its own
      picks/leader values after the source template is edited or deleted —
      replay, summary chips, and leader marks are unchanged (e2e-proven).
- [ ] Migration: a stored `quick_picks` setting becomes a "My picks" user
      template and the settings row is deleted in one transaction; the
      migration is idempotent across reloads; malformed stored values are
      dropped without creating a template.
- [ ] Legacy compat: games without `quick_picks` show [1,5,10] chips;
      legacy leader-rule games still resolve to "high"; the Home
      quick-picks card and the `#/settings` route are gone; no runtime code
      reads the settings table after migration.
- [ ] Dexie v4: the v3→v4 migration unit test proves all pre-existing rows
      survive intact and the `templates` table is usable after upgrade.
- [ ] `npm run check` green in `app/` (typecheck + lint + unit + full e2e
      suite incl. the updated legacy specs and new template specs).

## Future considerations (v1 must not preclude these)
- **Export/import + sharing:** templates are plain serializable rows
  (id/name/picks/rule/timestamps) — a JSON export or share-link payload
  needs no schema change; `id` is a stable UUID for cross-device identity.
- **Server sync (D-7):** rows with `updated_at` index map to last-write-wins
  entity sync; templates are mutable config (like the games row), NOT part
  of the append-only score-event contract — a sync engine attaches without
  touching event sourcing.
- **Categories/tags, roster defaults, target-score modes:** additive
  optional non-indexed fields on the template row (the D-16/D-21/D-23
  pattern) — no migration required.
- **Configurable default template / per-template stats:** `template_id` on
  games already records provenance; a default-template flag is one more
  optional field or settings key.

## DECISIONS.md entry — recorded as D-25 (2026-12-18)
The draft entry was revised to the final approved design and recorded in
`docs/DECISIONS.md` as **D-25**. Revisions from the draft: the sheet picker
is the canonical template-selection pattern for ALL library sizes (the
≤6/≥7 inline-grid threshold was retired during review — prototype 01 stays
a frozen reference); rows are name-only; the selected template's config
appears in a bottom viewing section (preset: read-only summary; Custom:
manual controls + contextual "Save as template…"); Custom is the sheet's
LAST row; management is reached from a Home-screen "Game templates" entry
(option A) instead of a link inside the New Game flow.

## Open questions (recommendations above are the defaults if unanswered)
1. **Settings route removal** — removing `#/settings` + SettingsScreen
   entirely (vs. keeping an empty stub with a "Game templates" link).
2. **Home quick-picks card removal** — vs. repurposing it to show the
   default/last-used template with a link into the picker.
3. **Legacy display regression** — pre-D-16 games with a customized setting
   show [1,5,10] after migration (§3); accepted, no backfill.
4. **Threshold N = 6** — inline grid up to 6 library templates, sheet above.
5. **Migrated template name "My picks"** — rename preference welcome.
