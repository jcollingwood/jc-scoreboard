# Tasks — game-templates

Work top-down. A task is DONE only when its verify command passes.
Design gate: tasks 4–5 (UI) must not start before task 1's prototype is
approved and adopted (PLAN.md, Design reference).

- [x] 1. Design exploration (design-iterate skill, D-12): new topic
       `docs/design/explore/template-picker/` — 390×844 prototypes for the
       New Game template picker (inline ≤6 card grid vs. ≥7 searchable sheet,
       selected-template summary + Customize, pinned dashed "Custom" card),
       the `#/templates` management list (preset tag, row actions), and the
       template editor / save-as sheet. Gallery review, human approval, then
       adopt: canonical prototype into `docs/features/game-templates/design/`,
       new conventions into DESIGN.md (v1.7) + DECISIONS line, update
       PLAN.md's Design reference section.
  Verify: manual — prototypes exist under `docs/design/explore/template-picker/`
       and the adopted canonical prototype exists in
       `docs/features/game-templates/design/`; approval recorded in the
       explore folder's `notes.md`
  DONE 2026-12-18 — approved: 02 sheet picker canonical for ALL library
       sizes (the ≤6/≥7 inline-grid threshold was retired), 03/04 adopted
       as-is, 05 Home "Game templates" entry adopted (option A), 01 frozen
       as reference in explore/. Adopted into `design/`; conventions in
       DESIGN.md v1.7 + D-25 recorded.

- [x] 2. Domain + data layer: `GameTemplate` type in `domain/types.ts`;
       `domain/templates.ts` with the `BUILT_IN_TEMPLATES` catalog (Classic
       first, picks referencing `QUICK_PICK_INCREMENT_DEFAULTS`) + template
       validation helpers; Dexie version 4 adding `templates: "id,
       updated_at"` with the FULL schema restated (v3 precedent in
       `db/scoreEvents.ts`); `TemplatesRepository` (`db/templates.ts`:
       list/get/save/remove); unit tests — catalog validity, validation,
       CRUD against fake-indexeddb, and a v3→v4 migration test in
       `db/migrate.test.ts` (named explicitly so it is not stranded in a file
       a later task deletes): seed v3 rows in all four tables via the V2Db
       seeding pattern of the existing v2→v3 test in `db/settings.test.ts`,
       reopen, assert intact + `templates` usable.
  Verify: `cd app && npm run test`
  DONE 2026-12-18 — GameTemplate type + BUILT_IN_TEMPLATES catalog (Classic
       first, picks reference QUICK_PICK_INCREMENT_DEFAULTS) + validation
       helpers in domain/templates.ts; Dexie v4 `templates: "id, updated_at"`
       store with the full schema restated (v3 comment style); TemplatesRepository
       (list/get/save/remove, fail-fast save validation). 20 new unit tests:
       catalog validity + validation, repo CRUD against fake-indexeddb, and the
       v3→v4 upgrade-survival test in db/migrate.test.ts. `npm run test` green
       (13 files / 133 tests).

- [x] 3. Legacy migration: boot-time idempotent `migrateLegacyQuickPicks` in
       new `db/migrate.ts` (single transaction over settings+templates: valid
       stored list → "My picks" user template + row deleted; malformed → row
       deleted, nothing created; absent → no-op). Awaited in a new async
       bootstrap step in `main.tsx` (which currently renders synchronously)
       before first render; a throwing migration is caught + logged so the app
       still renders (no brick) — the settings row remains and the idempotent
       migration retries next boot (StrictMode double-mount is safe for the
       same reason; offline boot stays covered by `offline.spec.ts`, D-3).
       `GameScreen`'s legacy fallback resolves to
       `QUICK_PICK_INCREMENT_DEFAULTS` instead of reading settings (this also
       removes its `getQuickPicks` call site). Unit tests in
       `db/migrate.test.ts` (idempotent re-run, malformed case, throw path:
       app still renders, row left for retry). NOTE: `SettingsRepository.
       getQuickPicks/setQuickPicks` are NOT removed here — SettingsScreen /
       HomeScreen call sites survive until task 6, where the methods die
       together with their last call sites (a removal here would break this
       task's own `build` verify).
  Verify: `cd app && npm run test && npm run build`

- [x] 4. New Game flow: replace the game-type card with the template picker
       (the approved 02 sheet pattern for ALL library sizes — the ≤6/≥7
       threshold is retired: collapsed "Choose template…" row → searchable
       sheet with name-only rows, presets first + "Preset" tag, user
       templates alphabetical, Custom last); Classic preselected; bottom
       viewing section under the collapsed row shows the selection's config
       (preset: read-only summary; Custom: existing manual controls +
       contextual "Save as template…" name sheet → user template); no
       Customize ghost, no management link in the flow; remove the local
       `type GameTemplate = "classic" | "custom"` union in `NewGameScreen.tsx`
       (collides with the new domain interface — PLAN §1) and its settings
       read (the picker replaces it); `createStartedGame` persists
       `template_id` for untouched template selections — as a new OPTIONAL
       5th param so existing 4-arg callers (several in `games.test.ts`) stay
       tsc-green, with field coverage added there (persisted when given,
       absent otherwise); unit tests for the picker/draft helpers (row
       ordering + Custom-last, selection, save-as validation).
  Verify: `cd app && npm run test && npm run build`

- [x] 5. Management screen: `#/templates` route (new branch in the `App.tsx`
       route matcher) + screen (router + a "Game templates" entry row on the
       Home screen per prototype 05 — label left, muted caret right,
       full-row tap surface, second card in the Home menu stack); list rows (name + mini chips + leader line; "Preset" tag,
       Duplicate-only for built-ins; Edit/Duplicate/Delete for user
       templates); template editor sheet reused for create/edit (name +
       PickSelector + leader segmented control, validated save); two-step
       delete confirmation (Home delete-game pattern); dashed "New template"
       add card at the END of the list (D-21).
  Verify: `cd app && npm run build`

- [x] 6. Surface cleanup + settings-code retirement: remove `SettingsScreen`
       + the `#/settings` branch in the `App.tsx` route matcher; remove the
       HomeScreen quick-picks summary card (and its settings read); NOW remove
       `SettingsRepository.getQuickPicks/setQuickPicks` + their tests (all
       call sites are gone by this point — SettingsScreen/HomeScreen here,
       NewGameScreen in task 4, GameScreen in task 3 — so `build` stays
       green); delete the now-empty `db/settings.ts` + the `settingsRepo`
       export in `state/repos.ts` (the `settings` TABLE stays — migration
       source; D-15); move the existing v2→v3 upgrade test from
       `db/settings.test.ts` into `db/migrate.test.ts`, then delete
       `db/settings.test.ts` (upgrade-path coverage preserved, not lost);
       sweep stale comments — `domain/quickPick.ts` header ("Configurable per
       app via the settings table…"), `domain/types.ts` `Setting` doc ("e.g.
       [1,5,10] for quick_picks"), NewGameScreen's "seeded from the app-level
       default"; confirm no runtime code path reads the settings table after
       migration.
  Verify: `cd app && npm run test && npm run build`

- [x] 7. e2e: update affected specs — `quick-picks.spec.ts` (rewritten as
       migration + legacy-resolution tests: seeded setting → "My picks"
       template + row deleted, idempotent reload, legacy game shows [1,5,10],
       Home card/settings route gone), `per-game-picks.spec.ts` +
       `game-config.spec.ts` (game-type-* driving → template picker;
       Classic-summary → preset-selection summary), `new-game.spec.ts`
       (card-order test; "Atomic Start" test: fix the now-wrong "Untouched
       draft = app-level default" comment and assert `template_id`
       provenance — present when started from the Classic preset, absent for
       Custom), `game-lifecycle.spec.ts` (home card-order assertion),
       `offline.spec.ts` (verify); update `helpers.ts` `createStartedGame`
       docstring ("Quick picks are left at the app default…" → template-based
       wording); NEW `templates.spec.ts` (save-as flow, duplicate preset →
       editable copy, edit persists across reload, two-step delete, snapshot
       invariant — game unaffected by template edit/delete, picker sheet:
       collapsed row opens the sheet, name-filter search with the "no match"
       hint, selection ring + ✓, Custom last; if library seeding is needed,
       raw-IDB seeding with `page.evaluate` — the `seedLegacyUnstartedGame`
       pattern in `new-game.spec.ts` / `seedLegacyGame` in
       `per-game-picks.spec.ts`; there is no `seedGame` helper). Full suite
       green.
  Verify: `cd app && npm run check` — PASSED (typecheck + lint + 145 unit +
       91 e2e). Two task-text claims resolved against PLAN.md/implementation:
       (a) `template_id` provenance is recorded for USER templates only
       (presets/Custom store none — PLAN.md §4 + D-25): new-game.spec.ts
       asserts `undefined` for a preset start, templates.spec.ts asserts
       truthy for a user-template game; (b) picker selection is asserted via
       `aria-pressed` — the ring + ✓ badge are CSS and compared visually in
       task 8.

- [ ] 8. Visual comparison vs the adopted prototypes (390×844: collapsed
       "Choose template…" row + sheet picker with search, management list,
       editor sheet, Home "Game templates" entry) — human check.
  Verify: manual — run `cd app && npm run dev`, open the adopted files in
       `docs/features/game-templates/design/` side by side, confirm they
       match in all states

## Session log

<!-- Subagent tool `feature: "docs/features/game-templates"` appends result blocks here. -->

### designer — 2026-12-18T04:12:08.529Z

Done. `docs/features/game-templates/PLAN.md` + `TASKS.md` are written (design docs only — `git status` confirms nothing else touched, DECISIONS.md untouched).

## Final report

**Recommended data model (Q1)**
`GameTemplate { id, name, quick_picks (incl. negatives), leader_rule, created_at, updated_at }` — exactly the two game-config primitives a game varies at creation; nothing else now. **Presets are code-shipped immutable** (`domain/templates.ts` catalog, never written to Dexie); editing a preset = **duplicate → user copy** (copy-on-edit). No `source` column (DB rows are user-only by construction). Plus `games.template_id?` — non-indexed provenance only, **never used for resolution**, so template edits/deletes can never corrupt games.

**Resolution / migration chain (Q2–Q3)**
- New `templates` table via **Dexie version-4 bump**, full schema restated per the v3 precedent (`templates: "id, updated_at"`), with a v3→v4 migration unit test. Settings key-value rejected (no per-row CRUD/sync semantics).
- **Boot migration** (idempotent, single transaction): stored `settings.quick_picks` row → "My picks" user template + row deleted; malformed → row dropped; absent → no-op.
- **New games:** selected template → snapshot picks + leader_rule + `template_id`; "Custom" → draft snapshot, no id. **Existing games:** `games.quick_picks` valid → use; else built-in Classic `[1,5,10]`. Leader rule unchanged (`effectiveLeaderRule`).
- **Surfaces:** SettingsScreen + `#/settings` route removed; Home quick-picks card removed; `get/setQuickPicks` removed — nothing reads the settings table at runtime after migration. Snapshot invariant stated explicitly: games carry their own values forever.

**New Game flow decision (Q4–Q5)**
Template picker **replaces** the Classic/Custom game-type card (option a — Classic *is* a preset, Custom *is* free-form; keeping both is redundant vocabulary). Threshold: **≤ 6 library templates → inline 2-column card grid; ≥ 7 → bottom-sheet picker with name-filter search** ("Custom" pinned as a dashed card, never counted). Summary + "Customize" (copies template into draft); "Save as template…" lives in Custom mode; **no edit/delete inside the flow** — a dedicated `#/templates` screen handles CRUD with two-step delete; presets are duplicate-only by construction. Five placeholder presets proposed: Classic, Cornhole [1,3], Basketball [1,2,3], Golf [1,2,3]/low, Penalty [−1,−5,−10].

**Design gate:** a **design-iterate prototype pass is REQUIRED** (task 1) — the selectable template card, selected state, searchable sheet, and editor sheet are new vocabulary beyond DESIGN.md conventions, matching the repo's precedent of gating New Game redesigns on exploration.

**Flagged for user decision** (PLAN.md "Open questions", defaults stated):
1. Removing `#/settings` + SettingsScreen entirely (vs. keeping a stub with a templates link)
2. Removing the Home quick-picks card (vs. repurposing it to show the default template)
3. Accepted legacy regression: pre-D-16 games with a customized setting will show [1,5,10] (no backfill, per repo precedent)
4. Threshold N = 6
5. Migrated template name "My picks"

A draft **D-25** one-liner is in PLAN.md for later approval. TASKS.md has 8 top-down tasks, each with a runnable verify command (`npm run test` / `build` / `check`; two manual human-check tasks per the game-config precedent), ending with the `## Session log` heading.

### designer — 2026-12-18T04:51:42.716Z

Done. Both files updated; only `docs/features/game-templates/PLAN.md` and `TASKS.md` touched (git confirms nothing else). Task numbering 1–8 is unchanged — B1 was resolved by moving the method removal from task 3 into task 6, so no renumbering was needed.

**Changes per finding:**

- **B1** — `getQuickPicks/setQuickPicks` removal moved out of task 3 into task 6 ("Surface cleanup + settings-code retirement"), where SettingsScreen/HomeScreen call sites die in the same task (NewGameScreen's in task 4, GameScreen's in task 3); task 3 carries an explicit NOTE why the removal can't happen earlier; PLAN §3 states the call-sites-before-methods ordering rule. No task's verify can fail on stale refs.
- **S1** — PLAN §3 + task 3: migration throw is caught + logged, app still renders, row remains → idempotent retry next boot; unit test for the throw path required.
- **S2** — Task 3 + PLAN §3 name `main.tsx` (async bootstrap step added to its current synchronous render); StrictMode double-mount covered by idempotency, offline boot by `offline.spec.ts` (D-3).
- **S3** — `migrateLegacyQuickPicks` lives in new `db/migrate.ts` (PLAN §3 + task 3); `db/settings.ts` + the `settingsRepo` export in `state/repos.ts` are deleted in task 6 (verified: only the 4 screens use it; all reworked by then); `settings` table stays.
- **S4** — v3→v4 migration test named in `db/migrate.test.ts` (task 2 + PLAN §2); the existing v2→v3 test in `db/settings.test.ts` moves into `db/migrate.test.ts` before that file is deleted in task 6.
- **S5** — Task 7: "Atomic Start" comment fix + `template_id` provenance assertions (present from Classic preset, absent for Custom); `helpers.ts` `createStartedGame` docstring update included; PLAN §3 e2e list updated to match.
- **N1** — PLAN §1 naming-collision bullet + task 4 removes the local `type GameTemplate` union in NewGameScreen.tsx.
- **N2** — Task 6 sweeps the three stale comments (quickPick.ts header, types.ts `Setting` doc, NewGameScreen "app-level default").
- **N3** — Task 7 now cites the real patterns: raw-IDB `page.evaluate` seeding (`seedLegacyUnstartedGame` / `seedLegacyGame`); notes no `seedGame` helper exists.
- **N4** — Task 4: `template_id` via optional 5th param keeps `games.test.ts` 4-arg callers tsc-green; field coverage (persisted/absent) added there.
- **N5** — PLAN §2: index explicitly noted as unused in v1, kept as harmless on a brand-new table (one line).
- **N6** — D-25 draft date changed to 2026-12-18 with a note that it's the actual approval/recording date, to be updated if recording slips.
- **N7** — `App.tsx` named as the route-matcher file in task 5 (add `#/templates` branch), task 6 (remove `#/settings` branch), and PLAN §5.

**Design decisions unchanged:** data model, code-shipped immutable presets + duplicate-to-edit, picker-vs-card decision, ≤6/≥7 threshold, resolution chain, no-backfill legacy handling, "My picks" migration name, provenance-only `template_id` — all untouched; every edit traces to a review finding.

### designer — 2026-12-18T18:34:00.521Z

## Final report

**Files changed** (git confirms nothing else touched; `app/`, `docs/design/explore/`, gallery untouched):
- `docs/design/DESIGN.md` — v1.7: 5 new component bullets tagged (D-25) — Template picker (collapsed row + name-only sheet rows + viewing section), Selection language (box-shadow ring + ✓ blob badge, incl. the Chrome fractional-outline note), "Preset" tag, Delete-confirm overlay, Home menu entry row; negative mini-chip variant folded into the Read-only mini chips bullet; dated v1.7 change-log entry cross-referencing the 4 adopted prototypes.
- `docs/DECISIONS.md` — D-25 appended in the exact one-line format, dated 2026-12-18, revised from PLAN's draft (sheet for all sizes/threshold retired, name-only rows, bottom viewing section, Custom last, Save-as in Custom state, Home entry option A, 01 frozen; added "inline grid as small-library alternative" + "management link inside the flow" to Rejected).
- `docs/features/game-templates/design/` — NEW: `02-sheet-picker.html`, `03-manage.html`, `04-editor-sheet.html`, `05-home-entry.html`, each prefixed with the rounds-style `<!-- ADOPTED by game-templates 2026-12-18 (DESIGN.md v1.7, D-25) — ... -->` header.
- `docs/features/game-templates/PLAN.md` — Design reference filled (4 approved files + v1.7 conformance + 01 frozen note); §4 rewritten (sheet for all sizes, threshold retired, name-only rows, viewing-section semantics, Custom last, no Customize ghost, no management link in flow); §5 gains the Home-entry bullet; criteria: threshold criterion replaced with sheet-pattern criterion, Save-as criterion reworded to "Custom viewing state", new Home-entry criterion added, DESIGN.md v1.7 pinned; draft D-25 block replaced with a recorded-as-D-25 pointer + revision summary.
- `docs/features/game-templates/TASKS.md` — task 1 marked `[x]` with a DONE note; tasks 4, 5, 7, 8 synced to sheet-picker-only design (no renumbering).

**Final task list (TASKS.md):**
1. **[x]** Design exploration (design-iterate skill, D-12) — DONE 2026-12-18
2. **[ ]** Domain + data layer — GameTemplate type, BUILT_IN_TEMPLATES catalog, Dexie v4 `templates` table, TemplatesRepository, unit + v3→v4 migration tests
3. **[ ]** Legacy migration — boot-time idempotent `migrateLegacyQuickPicks` + async `main.tsx` bootstrap; GameScreen fallback
4. **[ ]** New Game flow — replace game-type card with the 02 sheet picker (all sizes), viewing section, Custom-last, remove local `GameTemplate` union, `template_id` via optional 5th param
5. **[ ]** Management screen — `#/templates` route + screen + Home "Game templates" entry row (prototype 05)
6. **[ ]** Surface cleanup + settings-code retirement — remove SettingsScreen/`#/settings`, Home quick-picks card, settings repo/tests
7. **[ ]** e2e — update affected specs + new `templates.spec.ts`; full suite green
8. **[ ]** Visual comparison vs the adopted prototypes (390×844) — human check

**Deviations / flags (all minor, justified):**
1. **Version header:** DESIGN.md's `**Status:** v1` line was left as-is — git history shows v1.1–v1.6 adoptions never touched it; the file's convention records versions solely in the change log, which now carries the v1.7 entry.
2. **No renaming / no shots copied:** `explore/README.md` dictates no rename rule and the established adopted dirs (`rounds/design/`, `card-fill/design/`) keep original filenames and contain no shots — filenames preserved, shots stay in explore/.
3. **02 prototype still shows a "Manage templates" bottom row inside the sheet** (HTML was approved as-is and not modified). The approved decision (option A + no management link in the New Game flow) is what PLAN §4/§5 and D-25 now state — implementers should follow the docs and not build that sheet row.
4. **Left stale but out of named scope:** PLAN "Open questions" #4 ("Threshold N = 6") and §3's "Home stays a launcher (new-game / resume / list)" line are now historical/slightly outdated; TASKS task-1's original body text and Session-log entries were preserved as historical record.

### coder — 2026-12-18T19:31:54.881Z

### reviewer — 2026-12-18T22:30:11.592Z

# Code Review — game-templates (remaining scope)

Read-only review completed. All four areas covered. Check suite not re-run (per instructions).

---

## Area (1) — React correctness: TemplatesScreen / NewGameScreen / useDialogSheet — ✅ PASS (3 minor, 5 nit)

**What's solid (verified, not assumed):**
- **Stale closures:** all async handlers (`saveEditor`, `confirmDelete`, `saveAsTemplate`, `startGame`) are re-created per render and only called from inline handlers; state reads are fresh. The one persistent closure — the hook's keydown listener capturing the initial `closeSheet` — only touches stable refs/setters (documented, `useDialogSheet.ts:86-89`); harmless.
- **Effect deps:** both screens' load effects use the `cancelled` flag pattern (`TemplatesScreen.tsx:63-71`, `NewGameScreen.tsx:83-91`); focus effects keyed on `[mounted, token]` (`TemplatesScreen.tsx:88-90`, `NewGameScreen.tsx:102-118`) correctly re-fire on reopen-inside-close-window.
- **List keys:** `template.id` (`TemplatesScreen.tsx:202`), `player.id` (`NewGameScreen.tsx:377`), `row.key` (`NewGameScreen.tsx:505`); PickSelector dedupes via `Set` so toggle keys are unique.
- **Sheet races:** `openSheet` clears the pending close-unmount timer and bumps `token` (`useDialogSheet.ts:92-99`), which re-triggers the slide-in effect (`:30-45`) even when `mounted` never went false — the reopen case the interface comment calls out is handled.
- **Selection re-derivation:** `selectionKey` state + `findPickerRow(...) ?? rows[0]` (`NewGameScreen.tsx:76`) makes stale keys safe; `rows[0]` is always the Classic preset.

**Issues:**

| Sev | Location | Issue → Fix |
|---|---|---|
| **minor** | `TemplatesScreen.tsx:94,417`; `NewGameScreen.tsx:145,209,447` | **Double-submit race.** Save (create mode → fresh UUID each call) and Start have no in-flight guard and stay enabled during the `await`; a double-tap creates two templates / two games. → Disable the button via a local pending flag (or in-flight ref) for the duration of the save/start. |
| **minor** | `TemplatesScreen.tsx:438-478` (state `:55`) | **Delete-confirm overlay has no focus management** despite `role="alertdialog" aria-modal="true"`: no initial focus, no Escape-to-close, no Tab trap, no focus return to the arming Delete button. The app's own sheet mechanics (`useDialogSheet`) exist for exactly this. → Reuse the hook, or add focus-Cancel-on-open + Escape + focus-restore. |
| **minor** | `TemplatesScreen.tsx:122-128` | **`confirmDelete` has no error handling** — called via `void`, a rejected `remove()` becomes an unhandled rejection and `refreshList` is skipped. (Dexie delete on missing key won't reject, so low risk.) → try/catch with `setEditorError`-style cue, mirroring `saveEditor`. |
| nit | `TemplatesScreen.tsx:152,213`; `NewGameScreen.tsx:337` | Chip `key={value}` collides if a stored template has duplicate picks — unreachable via UI (PickSelector dedupes) but `isValidPickList` permits `[5,5]` and `migrate.ts` stores any valid list verbatim. → `key={`${value}-${index}`}`. |
| nit | `TemplatesScreen.tsx:70-72` | `refreshList` sets state with no unmount guard (the initial-load effect has one). Harmless on React 18; mirror the cancelled flag for symmetry. |
| nit | `useDialogSheet.ts:30-45,101-110` | Two sub-300ms edge races: (a) Escape inside the 2-frame slide-in window leaves the pending rAF that re-sets `open=true` → sheet flashes open before the deferred unmount; (b) the Tab trap stays armed during the 260ms unmount window after focus already returned to the opener, so a Tab yanks focus back into the closing sheet. → Guard the inner rAF on the current token; detach the trap when `open` flips false. |
| nit | `NewGameScreen.tsx:382` | Rename input has no accessible name (every other input in the feature has one). → `aria-label={`Rename ${player.name}`}`. |
| nit | `NewGameScreen.tsx:377-405` | Name-based testids (`player-item-<name>`, `rename-<name>`, `remove-<name>`) collide on duplicate player names; e2e only uses unique names. Optional: index suffix. |

**Conventions:** tap targets all ≥48px on new interactive elements (`.act`/`.qbtn`/`.seg-btn` 48, `.trow`/`.add-prompt`/`.tentry` 56, `.swatch`/`.closebtn`/`.dangerbtn`/`.ghostbtn` 48 — `index.css:970-972,1037-1038,1116-1123,1736-1737,1763-1766,1897-1899,1974-1992`). Selection never color-alone on new controls: `.trow[aria-pressed]` = ink ring + ✓ blob (`index.css:1793-1816`), `.swatch.sel` = outline + ✓ (`:1174-181`), `.pick-toggle` selected = dashed→solid border + fill (`:986-1001`). Testids consistent between screens and specs (every testid used in the three specs exists on the screens); the `template-row-<key:→->` naming is deviation #6, not flagged. Two hex observations, both **nit**: star `stroke="#2b3138"` (`TemplatesScreen.tsx:171,232`; `NewGameScreen.tsx:357`) equals `--color-text` but is a presentation attribute (var() can't ride there), matches the pre-existing pattern (`GameScreen.tsx:44,70`) and is documented as intentional in `index.css:469-472`; `.seg-btn.sel` (`index.css:1048-1051`) is background-color-only selection, but that CSS pre-dates this feature (game-config) and carries `aria-pressed` — noted for the record, not attributable here.

## Area (2) — migrate.ts boot migration — ✅ PASS (no issues)

- **Idempotency:** row absent → early return inside the transaction (`migrate.ts:38`); the row deletion happens in the same transaction (`:48`), so every re-run — including StrictMode double-mount and repeated boots — is a no-op. E2E-proven across two reloads (`quick-picks.spec.ts:145-153`).
- **Failure containment:** single `rw` transaction over `settings`+`templates` (`:37-63`) → a throw rolls back, the settings row survives for retry; `runBootMigration` catches + logs and never throws (`:70-77`); `main.tsx:15-21` awaits it before render but the runner cannot reject, so boot cannot be bricked. Malformed JSON / non-list values (`null`, `"5"`) fail `isValidPickList` → row deleted, no template (`:40-50`) — matches the retired accessor's "use defaults" semantics minus the silent fallback.
- **Legacy-game fallback:** resolution is `effectiveQuickPicks(game, QUICK_PICK_INCREMENT_DEFAULTS)` (`GameScreen.tsx:196`, helper at `domain/quickPick.ts`) → built-in Classic `[1,5,10]`, never the retired setting. Grep confirms zero `settings` references in `src` outside `migrate.ts` (comments only) — the table survives purely as migration source (D-15, deviation #4). E2E proves isolation: a legacy game renders Classic chips even while a `[2,-4]` setting was migrated (`quick-picks.spec.ts:156-181`).

## Area (3) — e2e quality — ✅ PASS (1 nit)

- **No sleeps/arbitrary waits:** grep for `waitForTimeout|sleep|setTimeout|networkidle|waitForLoadState` across all six specs + `helpers.ts` = **zero matches**. Sheet close is asserted via `toHaveCount(0)` (unmount), everything else via auto-retrying `expect`.
- **`templates.spec.ts`** (new, 405 lines): strong coverage — picker ordering incl. case-insensitive user sort and Custom-last, search filter + empty hint, `aria-pressed` + Preset-tag selection language, duplicate prefill, edit persistence across reload, two-step delete arming, save-as flow, and a full snapshot-invariant e2e (template edited *and* deleted → game chips unchanged, `template_id` provenance asserted both ways). Assertions are user-visible-behavior-first; raw-IDB seeding/reads used only where the UI flow isn't under test (accepted pattern).

