# Tasks — minor-refinements

Work top-down. A task is DONE only when its verify command passes.
Baseline before starting: 145 unit tests green; Playwright chromium installed.
Do NOT git commit/push — the user reviews and commits.

- [x] 1. Data layer: add `position?: number` to `Player` and
       `allow_negative?: boolean` to `Game` and `GameTemplate` (all optional,
       non-indexed — no Dexie version bump, D-16 precedent; conditional
       spreads so absent fields stay absent). Add `effectiveAllowNegative(row)`
       resolver in domain/gameConfig.ts (missing/invalid → true, mirroring
       `effectiveLeaderRule`'s unknown-tolerant shape) + unit tests.
       `createStartedGame`: assign `position` from the roster array index and
       persist the resolved `allow_negative` on the game row (written once at
       creation, like quick_picks/leader_rule). `playersForGame`: sort by
       position with alphabetical tiebreak; players lacking position sort
       after positioned ones by name (an all-legacy game keeps today's
       alphabetical behavior). Unit tests: position assignment + ordering
       incl. legacy fallback (games.test.ts).
  Verify: cd app && npx vitest run src/db/games.test.ts src/domain/gameConfig.test.ts src/domain/templates.test.ts
- [x] 2. GameScreen clamp gating: resolve allowNegative from the game row via
       `effectiveAllowNegative`; when allowed, skip the clamp-at-0 in BOTH
       `applyDelta` (chips/−1 penalty path) and `saveEdit` (free-form edit);
       clamp cue text/behavior unchanged when off. Update affected e2e:
       scoring.spec.ts + per-game-picks.spec.ts clamp tests and the
       game-config.spec.ts "clamps totals at 0" assumptions must create games
       with the option OFF (extend e2e/helpers.ts game-creation helper as
       needed) to preserve clamp coverage; ADD coverage for the allowed path
       (negative total via chip tap AND via free-form edit).
  Verify: cd app && npm run test:e2e -- e2e/scoring.spec.ts e2e/per-game-picks.spec.ts e2e/game-config.spec.ts
- [x] 3. Setting UI: NewGameScreen — an "allow negative scores" toggle in the
       Custom draft scoring config (near the leader rule; conform to
       DESIGN.md control conventions; stable data-testid), the setting shown
       in the read-only template viewing section, and the resolved value
       passed at creation (Custom → draft value; preset/user template →
       `effectiveAllowNegative(template)`). TemplatesScreen — toggle in the
       editor sheet; the draft carries it; save persists an explicit boolean;
       duplicating a template carries it.
  Verify: cd app && npm run test:e2e -- e2e/new-game.spec.ts e2e/templates.spec.ts
- [x] 4. HomeScreen top menu card: consolidate the New Game card + templates
       card-button into ONE card containing two full-width block buttons —
       "New Game" (primary) + "Game templates" (secondary, NO caret). Keep
       `new-game-button` and `templates-entry` testids + aria-labels (e2e
       depends on them). Resume card stays separate/unchanged. CSS: stacked
       block buttons need ≥12px gap (sticker-shadow clear-space rule); the
       landscape `.home-menu` grid must still lay out correctly.
  Verify: cd app && npm run test:e2e -- e2e/new-game.spec.ts e2e/game-lifecycle.spec.ts e2e/offline.spec.ts
- [x] 5. Full check + decisions: run the full suite and append the D-26 line
       to docs/DECISIONS.md (drafted below, verbatim unless implementation
       forced a wording change — then note the change in the session log).
  Verify: cd app && npm run check && grep -c "D-26" ../docs/DECISIONS.md

Draft D-26 text:
> - D-26 2026-12-18 — Minor refinements batch (minor-refinements): (a) roster
> order preserved from the create-game screen add order — `players.position?`
> assigned at creation, `playersForGame` sorts by position with alphabetical
> fallback for legacy rows; (b) `allow_negative?` option on games and
> templates, DEFAULT ALLOW (resolved via `effectiveAllowNegative`,
> missing → true; reverses D-16's "allowing negative totals" rejection) —
> gates GameScreen's clamp-at-0 on both the chip/penalty path and the
> free-form edit path, snapshotted at game creation from the Custom draft or
> selected template, making the built-in Penalty preset usable for the first
> time; (c) Home top menu consolidated into one card with two block buttons
> (New Game primary + Game templates, caret row rejected by the user).
> Rejected: caret menu row for templates (user: "I don't like the caret"),
> roster reorder UI (scope), post-start editing of the option (consistent
> with D-21's deferred post-start editing). Deferred: roster reorder,
> negative-scores indicator on template list rows.

## Session log

<!-- Subagent tool `feature: "docs/features/minor-refinements"` appends result blocks here. -->

### reviewer — 2026-12-19T01:22:47.199Z

Review complete. All evidence gathered — here are the findings.

# Code review: minor-refinements (working tree, branch `minor-adjustments`)

**Verification run:** `npm run typecheck` ✓ · `npm run lint` ✓ · `npx vitest run` → **151/151 passed** ✓ (e2e not re-run per instructions; 95 passed per task brief).

## BLOCKER
**None.** No blockers found.

## SHOULD-FIX
**None.**

## NIT

1. **`app/e2e/helpers.ts:54-55` — stale future-tense comment.** The `setGameAllowNegative` doc says *"(The creation-time toggle UI lands with the minor-refinements task 3; this helper stays valid either way.)"* — task 3 (the Custom-draft toggle) already landed in this same changeset (`NewGameScreen.tsx:338-365`). Reads as if the UI doesn't exist yet; cosmetic only.

2. **`app/e2e/rapid-taps.spec.ts:80-81` — stale clamp rationale.** Comment *"Derived totals never dip below the clamp"* + `>= 0` assertion: games are now born ALLOW, so the test's total stays at 0 because the race guard appends exactly one −1 from a total of 1 — not because of any clamp. The test remains meaningful (a stale-snapshot double-append would yield −1 and fail the length/delta assertions), but the stated mechanism is no longer what protects it. Cosmetic.

3. **Coverage granularity (observation, not a defect).** No single e2e drives "Clamped at 0" through the Custom-draft UI toggle end-to-end into a scoring clamp; the two halves are covered separately (`new-game.spec.ts:150-194`: toggle → stored snapshot `false`; `scoring.spec.ts:32-49` + `per-game-picks.spec.ts:187-211` via `setGameAllowNegative` IDB flip: stored `false` → clamp cue). Since the stored row value is the gate's only input, composition covers the path — acceptable as-is.

## Focus-area confirmations

- **(a) Clamp gating — correct.** `GameScreen.tsx:97` resolves `allowNegative` per render from the game row; both paths gated identically: `applyDelta` (`:406`, `!allowNegative && current + delta < 0`) and `saveEdit` (`:428`, `!allowNegative && desired < 0`), with the edit input's `min` mirrored (`:798`). **Undo needs no gate and has none**: in a clamped game every historical total is ≥ 0 (invariant maintained by the two gates), and undo restores the pre-event total, so it cannot go below 0; in ALLOW mode negatives are intended. No bypass, no double-application. No stale-gate window: `setGame(row)` and `setRows(...)` land in the same batched update (`GameScreen.tsx:153-186`), so no mutation can run before the gate resolves.
- **(b) Sort — correct.** `games.ts:169-183` comparator is a consistent total order: positioned players by `position` (name tiebreak), then position-less players alphabetical. All-legacy rosters keep pre-D-26 alphabetical behavior; unit tests cover positioned/mixed/all-legacy (`games.test.ts:134-177`). `position` = roster-array index at creation; the draft array appends in add order (`NewGameScreen.tsx:194-201`) and `removePlayer` filters pre-creation, so no gap issues. `HistoryScreen.tsx:96` also consumes `playersForGame`, so history lists get add order too (per PLAN).
- **(c) DEFAULT-ALLOW — as designed.** `effectiveAllowNegative` (`gameConfig.ts:35-44`) mirrors `effectiveLeaderRule`'s unknown-tolerant shape; missing/invalid/undefined-row → `true` (unit-tested, `gameConfig.test.ts:32-54`). Legacy games now allow negatives — intended per D-26. Nothing else silently changes for legacy rows: quick-picks/leader-rule resolvers untouched, legacy players stay alphabetical, seeded e2e rows carry no field and resolve ALLOW (comment in `game-config.spec.ts:76-78` verified accurate against the seed code).
- **(d) D-16 conventions — held.** All three fields optional + non-indexed (`types.ts`); **no Dexie version bump** (`scoreEvents.ts` untouched, still `version(4)`); conditional spreads keep absent absent in `buildPickerRows` (`domain/templates.ts:120-146`); `undefined` is never written (repo always persists an explicit boolean, documented in `db/templates.ts:36-40`). The always-written `allow_negative`/`position` at creation follows the `quick_picks`/`leader_rule` "written once at creation" pattern — consistent, not a violation.
- **(e) Home consolidation — legitimate.** Testids `new-game-card`/`new-game-button`/`templates-entry` and their aria-labels preserved (`HomeScreen.tsx:44-70`); the changed section `aria-label` ("Create a game" → "Common actions") has zero references in src/e2e. The landscape test's 3-card → 2-card update (`game-lifecycle.spec.ts:229-245`) matches the genuine design change (two sibling elements became one card); it still asserts same-row alignment, left-to-right order, viewport fit, and no horizontal overflow — not masking a regression. The new `.card > button.block + button.block` rule (`index.css:958-960`) honors the D-14 ≥12px shadow clear-space.
- **(f) Dead code / artifacts — clean.** `.tentry` CSS removed with all its markup; no orphaned `.row-name` rules (they were scoped under `.tentry`); the remaining `caret` class belongs to the pre-existing chooserow. `tsconfig.tsbuildinfo` is gone from the tree, was never tracked, and needs no `.gitignore` entry. No `console.*`/`debugger`/`TODO` in the diff. TASKS.md follows the handoff convention (checked tasks + Verify commands + D-26 draft + Session log section); DECISIONS.md D-26 line matches format.

**Verdict: SHIP-WITH-NITS**

