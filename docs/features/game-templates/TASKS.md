# Tasks — game-templates

Work top-down. A task is DONE only when its verify command passes.
Design gate: tasks 4–5 (UI) must not start before task 1's prototype is
approved and adopted (PLAN.md, Design reference).

- [ ] 1. Design exploration (design-iterate skill, D-12): new topic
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

- [ ] 2. Domain + data layer: `GameTemplate` type in `domain/types.ts`;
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

- [ ] 3. Legacy migration: boot-time idempotent `migrateLegacyQuickPicks` in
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

- [ ] 4. New Game flow: replace the game-type card with the template picker
       (inline 2-column grid ≤ 6 library templates / "Choose template…" sheet
       with name filter ≥ 7, per the approved prototype); Classic preselected
       with read-only summary; "Customize" copies a template into the manual
       draft; pinned dashed "Custom" choice reveals the existing manual
       controls + "Save as template…" (name sheet → user template); "Manage
       templates" link to `#/templates`; remove the local
       `type GameTemplate = "classic" | "custom"` union in `NewGameScreen.tsx`
       (collides with the new domain interface — PLAN §1) and its settings
       read (the picker replaces it); `createStartedGame` persists
       `template_id` for untouched template selections — as a new OPTIONAL
       5th param so existing 4-arg callers (several in `games.test.ts`) stay
       tsc-green, with field coverage added there (persisted when given,
       absent otherwise); unit tests for the picker/draft helpers (threshold
       selection, save-as validation).
  Verify: `cd app && npm run test && npm run build`

- [ ] 5. Management screen: `#/templates` route (new branch in the `App.tsx`
       route matcher) + screen (router + nav from the picker); list rows (name + mini chips + leader line; "Preset" tag,
       Duplicate-only for built-ins; Edit/Duplicate/Delete for user
       templates); template editor sheet reused for create/edit (name +
       PickSelector + leader segmented control, validated save); two-step
       delete confirmation (Home delete-game pattern); dashed "New template"
       add card at the END of the list (D-21).
  Verify: `cd app && npm run build`

- [ ] 6. Surface cleanup + settings-code retirement: remove `SettingsScreen`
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

- [ ] 7. e2e: update affected specs — `quick-picks.spec.ts` (rewritten as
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
       invariant — game unaffected by template edit/delete, picker threshold
       with ≥7 seeded templates via raw-IDB seeding with `page.evaluate` —
       the `seedLegacyUnstartedGame` pattern in `new-game.spec.ts` /
       `seedLegacyGame` in `per-game-picks.spec.ts`; there is no `seedGame`
       helper). Full suite green.
  Verify: `cd app && npm run check`

- [ ] 8. Visual comparison vs the canonical prototype (390×844: picker inline
       grid, sheet picker + search, management list, editor sheet) — human
       check.
  Verify: manual — run `cd app && npm run dev`, open
       `docs/features/game-templates/design/<canonical>.html` side by side,
       confirm they match in all four states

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

