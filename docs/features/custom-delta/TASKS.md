# Tasks — custom-delta

Work top-down. A task is DONE only when its verify command passes.
Targeted tests: `cd app && npx vitest run <path>`. Build: `cd app && npm run build`.

- [x] 1. `domain/types.ts` — add `custom_delta?: boolean` to `Game`, `GameTemplate`, `TemplateInput` (D-16 non-indexed pattern; doc comment notes the legacy OFF fallback).
  Verify: `cd app && npm run typecheck`
- [x] 2. `domain/gameConfig.ts` — `effectiveCustomDelta` resolver (stored boolean when valid, else false) + unit tests (absent/legacy → false; true → true).
  Verify: `cd app && npx vitest run src/domain/gameConfig.test.ts`
- [x] 3. `domain/quickPick.ts` — `effectiveQuickPicks` preserves an explicit `[]` (returns `[]`); absent/invalid still → fallback. Update the `[]` test to expect `[]`.
  Verify: `cd app && npx vitest run src/domain/quickPick.test.ts`
- [x] 4. `domain/templates.ts` — `isValidTemplateInput` accepts empty `quick_picks` when `custom_delta === true`; unknown-tolerant `custom_delta` validation.
  Verify: `cd app && npx vitest run src/domain/templates.test.ts`
- [x] 5. `domain/templates.ts` — code-shipped "custom-only" preset (`custom_delta: true`, `quick_picks: []`); `buildPickerRows` carries `custom_delta` on preset + user rows.
  Verify: `cd app && npx vitest run src/domain/templates.test.ts`
- [x] 6. `db/games.ts` — `createStartedGame` accepts + snapshots `custom_delta` (optional tail param, explicit when provided). `db/templates.ts` — `save` persists `custom_delta` (explicit boolean, omitted → false).
  Verify: `cd app && npx vitest run src/db`
- [x] 7. `screens/NewGameScreen.tsx` — `custom_delta` toggle in the Custom draft; re-seed from the selected template (draft retention); pass to `createStartedGame`.
  Verify: `cd app && npm run build`
- [x] 8. `screens/GameScreen.tsx` — "+/−" chip (shown when `effectiveCustomDelta`) opens an in-sheet dial picker (direction add/subtract, rotary 1–100, signed readout, Apply/Cancel); Apply routes the signed delta via `applyDelta` (clamp gate + cue).
  Verify: `cd app && npm run build`
- [x] 9. `index.css` — port the prototype's chip/dial/picker styles (portrait + landscape instrument view); `--dial-track` token.
  Verify: `cd app && npm run build`
- [x] 10. `docs/design/DESIGN.md` — fold in `--dial-track` (v1.8 change-log entry). *(DECISIONS.md D-27 + this feature folder added at design lock, 2026-12-24.)*
  Verify: manual review
- [x] 11. Full green: `cd app && npm test && npm run build`; visual/harness check of the sheet portrait + landscape.
  Verify: `cd app && npm test && npm run build`
  Note: green — 187 unit, 116 e2e, build OK. Landscape trade-off: the in-sheet picker pushes the dial/Apply below the docked sheet's fold (reached via the sheet's overflow scroll); portrait unaffected.

## Session log

<!-- Subagent tool `feature: "docs/features/custom-delta"` appends result blocks here. -->

### coder — 2026-12-25T00:56:39.696Z

Done. All done-criteria met; nothing committed or staged (the other modified files in `git status` are your own uncommitted D-27 work — I touched only the spec).

## Root cause (per failure)

Both failures were **stale test expectations** from the intentional 5th preset — no implementation bug:

1. **`templates.spec.ts:115` (picker sheet order)** — The picker's ordering logic is correct: presets in catalog order → users alphabetical → Custom last. The rendered rows were exactly right, just including the new "Free scoring" after "Penalty". The expected array still hard-coded 4 presets.
2. **`templates.spec.ts:211` (duplicate preset)** — `TemplatesScreen.tsx:231` renders one `.tag` "Preset" span per `BUILT_IN_TEMPLATES` entry, so tagged rows went 4 → 5. The duplicate flow itself was fully correct (prefill, rename, chip drop, leader rule all passed); only the trailing count assertion was outdated. Verified no `custom_delta` leakage and no empty-`quick_picks` mishandling — the duplicate path spreads `quick_picks` generically and your 4 custom-delta tests pass untouched.

## Changes (1 file, `app/e2e/templates.spec.ts`, 3 surgical edits)

- **L137:** comment `4 presets` → `5 presets`
- **L150:** added `"Free scoring"` after `"Penalty"` in the expected row-name array
- **L251-253:** `.mgmt-row .tag` count `4` → `5`, with the stale "Golf removed" comment replaced by a D-27 note

No assertions deleted or weakened — coverage is identical, just updated to the intentional new state.

## Final counts

| Check | Result |
|---|---|
| `npx playwright test` | **116 passed, 0 failed** (59.8s) |
| `npm test` (vitest) | **187 passed** (13 files), exit 0 |
| `npm run build` | **succeeds** (tsc + vite, 107ms) |

