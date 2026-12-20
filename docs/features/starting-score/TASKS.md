# Tasks — starting-score

Work top-down. A task is DONE only when its verify command passes.
No design gate: the UI reuses existing DESIGN.md conventions (label-above-
input ≥ 12px gap, `.hint` lines, fail-fast cues) — no prototype pass (PLAN §6).

- [x] 1. Domain: types + resolution + validation. `app/src/domain/types.ts`:
       optional `starting_score?: number` on `Game` and `GameTemplate` (doc
       comments in house style — non-indexed, D-16 precedent, legacy → 0,
       fixed at creation for games). `app/src/domain/gameConfig.ts`:
       `effectiveStartingScore` (unknown-tolerant, mirrors
       `effectiveAllowNegative`) + `isValidStartingScore(value)` (integer
       only — locked D-b: negatives allowed everywhere, no cap). `app/src/domain/templates.ts`:
       `TemplateInput.starting_score?`; `isValidTemplateInput` validates it
       (integer only); `PickerRow` preset/user kinds carry `starting_score?`,
       `buildPickerRows` conditional-spreads it (absent stays absent, D-26
       pattern). Unit tests: `src/domain/gameConfig.test.ts`
       (valid/invalid/missing; non-integers rejected; negatives accepted —
       D-b), `src/domain/templates.test.ts` (input validation incl.
       negative-accepted cases; picker-row carry).
  Verify: cd app && npx vitest run src/domain/gameConfig.test.ts src/domain/templates.test.ts

- [x] 2. Persistence: repositories persist the snapshot. `app/src/db/templates.ts`
       `save()`: persist `starting_score` explicitly on create AND update
       (input omitted → 0, mirroring the `allow_negative` explicit-boolean
       treatment); extend the fail-fast backstop + thrown error message with
       the new field (integer rule only — D-b). `app/src/db/games.ts`
       `createStartedGame`: OPTIONAL 7th param `startingScore?: number`
       (after `templateId` — keeps existing callers tsc-green, the D-25
       `template_id` move); persisted explicitly when given (even 0), absent
       when omitted (conditional spread like `template_id`). NO schema
       change — the v4 stores in `db/scoreEvents.ts` are untouched. Unit
       tests: `src/db/templates.test.ts` (given / omitted → 0 / update path /
       non-integer rejected / negative accepted — D-b), `src/db/games.test.ts`
       (persisted-when-given incl. 0, absent-when-omitted).
  Verify: cd app && npx vitest run src/db/templates.test.ts src/db/games.test.ts

- [x] 3. Template editor UI (`app/src/screens/TemplatesScreen.tsx`):
       "Starting score" field in the editor sheet — label above input,
       ≥ 12px gap (D-21), integer text input, hint line "Score every player
       starts at."; `EditorDraft.starting_score: number` (explicit, seeded
       resolved via `effectiveStartingScore` on edit/duplicate; 0 for fresh
       creates). Fail-fast save validation with `editorError` cue (integer
       required only — locked D-b, negatives accepted; input testid
       `template-editor-starting-score-input`) — nothing written on invalid.
       `saveEditor` + duplicate prefill + Save-as carry the value. NO
       list-row or picker-sheet chrome (D-26 deferral stays).
  Verify: cd app && npm run build

- [x] 4. New Game UI (`app/src/screens/NewGameScreen.tsx`): per-game
       "Starting score" field in the Template card BELOW the viewing section
       (uniform across preset/user/Custom selections). State: controlled
       `startingScore` draft (initial 0) + `startingScoreTouched` flag.
       Seeding: untouched selection re-seeds from
       `effectiveStartingScore(selectedRow)`; a manual edit sticks across
       template switches; Custom selection never re-seeds. Quiet `.hint`
       line "Template default: N" when touched && differs from the selected
       row's default (hidden for Custom). Start validation:
       `isValidStartingScore(draft)` (integer only — locked D-b; no
       `allow_negative` gating) — inline cue
       `data-testid="starting-score-error"`, input testid
       `starting-score-input`, nothing created on invalid.
       `startGame` passes the draft to `createStartedGame`;
       `saveAsTemplate` carries it into the `TemplateInput`.
  Verify: cd app && npm run build

- [x] 5. Display surfaces + leader gate (locked D-a, the BLOCKER fix):
       `app/src/screens/GameScreen.tsx` `refresh()` —
       `startingScore = effectiveStartingScore(row)`; `RowState.total =
       startingScore + (result.totals[player.id] ?? 0)` (ABSOLUTE totals —
       clamp gates, correction diffs, undo operate on them unchanged).
       LEADER GATE: `refresh()` computes `someoneScored` from the
       replay-DERIVED totals (`result.totals`, pre-offset) + the game's
       leader rule — high: maxDerived > 0; low: maxDerived > 0 || minDerived
       < 0 (the existing rule-relative semantics) — stored in state (the
       `latestRound` pattern); render replaces the sign-of-absolute-total
       expression at `GameScreen.tsx:566-576` with that state and updates
       the comment block above it. Leader SELECTION (target/ties over
       absolute totals) unchanged — a uniform offset preserves order/ties.
       No other logic touched. `app/src/screens/HistoryScreen.tsx` — hold
       `startingScore` from the already-loaded game row; render `total
       {startingScore + totalAfter}`. `domain/replay.ts` and `historyFilter`
       untouched.
  Verify: cd app && npm run test && npm run build

- [x] 6. E2E: new `app/e2e/starting-score.spec.ts` — (a) Custom game with
       starting score 20 → game screen shows 20 from first render; +5 chip →
       25; free-form edit to 30 lands as a `correct` diff vs the absolute
       total; History shows absolute totals; (b) template default → editor
       sets it, New Game seeds the field, override sticks across a template
       switch + "Template default: N" hint; (c) leader star (D-a): with
       starting score 20, `star-badge` count 0 on first render; after the
       first +5 chip the star sits on the scoring player; (d) editor
       validation (reviewer S2): non-integer in
       `template-editor-starting-score-input` → `template-editor-error`
       visible + nothing written on save; a valid integer (incl. negative —
       D-b) saves; (e) negative start (D-b): allowed in a clamp-at-0 game
       (Custom + "Clamped at 0"), −5 shown from first render, a +1 chip
       rejected with `clamp-cue` and the total stays −5 (accepted freeze);
       an allow-negatives game scores freely from a negative start; (f)
       legacy game via raw-IDB seed without the field (the `seedLegacyGame`
       pattern of `per-game-picks.spec.ts`) behaves as 0; (g) snapshot
       invariant — template edited/deleted after creation, game's starting
       score unchanged. `app/e2e/helpers.ts`: extend `createStartedGame`
       opts with `startingScore?` — fills the Template-card
       `starting-score-input` (screen-level state, uniform across selection
       kinds; no Custom switch). Existing specs stay green (new games persist
       0; +0 display; row assertions are `toMatchObject`/field-level; the
       pinned leader specs in `game-config.spec.ts` pass unchanged — the
       gate repoint is behavior-preserving for zero-start games).
  Verify: cd app && npm run test:e2e -- e2e/starting-score.spec.ts

- [x] 7. Final gate: full check (typecheck + lint + unit + full e2e suite,
       incl. the untouched replay/history/corrections specs proving the
       offset is display-only).
  Verify: cd app && npm run check

## Session log

<!-- Subagent tool `feature: "docs/features/starting-score"` appends result blocks here. -->

### coder — 2026-12-19T23:15:52.553Z

# Starting-score feature — implementation complete

All 7 TASKS.md boxes checked; every Verify command passed; final gate green.

## Files changed (git status verified — only expected files)

**Domain** — `src/domain/types.ts` (documented `starting_score?: number` on `Game`/`GameTemplate`), `src/domain/gameConfig.ts` (+ `isValidStartingScore`, `effectiveStartingScore`), `src/domain/templates.ts` (input validation + picker-row carry)
**Persistence** — `src/db/templates.ts` (explicit persist on create/update), `src/db/games.ts` (optional 7th param `startingScore`, conditional spread)
**UI** — `src/screens/TemplatesScreen.tsx` (editor field + fail-fast validation), `src/screens/NewGameScreen.tsx` (per-game field, template-default seeding, override-sticks, hint, validation), `src/screens/GameScreen.tsx` (absolute totals + pre-offset leader gate, empty-totals fallback preserved), `src/screens/HistoryScreen.tsx` (absolute timeline totals)
**E2E** — new `e2e/starting-score.spec.ts` (8 tests), `e2e/helpers.ts` (`createStartedGame` opts extended with `startingScore?`)
**Tests** — 4 unit test files extended (+15 tests)
**Docs** — `docs/features/starting-score/TASKS.md` (checkboxes only; session log left tool-managed; `docs/DECISIONS.md` untouched; keep-screen-on untouched)

## Verify results per task

| Task | Verify | Result |
|---|---|---|
| 1 Domain | `vitest run gameConfig.test.ts templates.test.ts` | 36 passed |
| 2 Persistence | `vitest run db/templates.test.ts db/games.test.ts` | 36 passed |
| 3 Template editor UI | `npm run build` | green |
| 4 New Game UI | `npm run build` | green |
| 5 Display + leader gate | `npx vitest run` + `npm run build` | 166 passed; green |
| 6 E2E | `npx playwright test e2e/starting-score.spec.ts` | 8 passed (21.8s) |
| 7 Final gate | `npm run check` | **exit 0** — typecheck + lint clean, 166/166 unit, 103/103 e2e (95 pre-existing all green, no regressions) |

Unit baseline correction: pre-change baseline was 151 tests (not 166 as earlier noted); +15 new = 166.

## Deviations (all minor)

1. **Test (a) uses the default Classic selection, not a Custom switch** — the starting-score field is screen-level and uniform across selection kinds (the helpers.ts extension note itself says "no Custom switch needed"). The Custom + clamp-at-0 combination is covered by test (e).
2. **One extra e2e test** beyond (a)–(g): "Start with a non-integer starting score fails fast" — proves task 4's "nothing created on invalid" cue path end-to-end (cue visible, no navigation, error clears on edit, valid value starts).
3. **E2E coverage notes**: test (c) also asserts the sheet "Leader!" tag gating (per PLAN text); test (e) additionally asserts +5-from-−5 resuming scoring at 0 (PLAN Known-limitations example); test (b) additionally asserts untouched re-seed (Cornhole → 0 → back).

## Left for manual verification

- **Visual/UX eyeball**: the two new inputs (`template-editor-starting-score-input`, `starting-score-input`), their `.field-label`/`.hint`/`clamp-cue` styling, and the "Template default: N" hint placement follow existing conventions but haven't been human-reviewed on a real viewport.
- Everything else is covered by automated tests; nothing committed (per your rules — review and commit are yours).

