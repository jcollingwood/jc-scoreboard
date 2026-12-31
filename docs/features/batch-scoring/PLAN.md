# Batch scoring — composed single-form sheet — PLAN

Status: DRAFT — pending user approval (2026-12-26).
Design of record: `docs/design/explore/batch-scoring/05-odometer.html` (user-approved 2026-12-26; adoption stamp pending plan approval).
Refines: D-27 (custom-delta dial) + D-28 (flat sheet) — both stay valid as the baseline this feature reworks.

## Why

The user's scoring ask: tap a player → revolve a dial → tap chips → fine-tune,
in any order → see ONE composed total change → ONE submit with visible
confirmation. The D-28 sheet commits per action (every chip tap appends an
event immediately; the dial carries its own Apply) and has no session-level
preview or undoable bundle. Prototype 05 unifies every control into one signed
draft number — spin direction is the sign — with a composed "current →
projected" hero and a single Apply. User verdicts: 02-composed was "the most
complete solution while being the least confusing"; 05 with the restored ±1
stepper and no per-turn caption "will complete what we want for this design."

## What (user-visible)

- **Single-form sheet.** Quick-pick chips, the revolve dial, the ±1 stepper,
  and a ↺ reset all feed ONE signed draft number. The sheet head hero shows
  `current → projected` with a signed delta badge; Apply is disabled at 0.
- **Revolve dial.** 360°, RELATIVE drag (where the finger starts doesn't
  matter; a tap without movement changes nothing), CW = add / CCW = subtract
  (no direction segment), `PER_TURN = 20` points per revolution with odometer
  accumulation past 12 o'clock (float accumulator + 1-point integer snap),
  progress arc = within-lap position (full ring on completed laps), center
  number is the source of truth, idle hint "spin to score" at 0 only (no
  "20 per turn" caption).
- **Composed submit.** Preview respects the D-26/D-28 clamp gate ("42 → 0"
  cue when negatives are off); submit appends ONE signed `add` event, closes
  the sheet, updates the score, and raises a toast
  "✓ +17 applied to Alice · Undo" (5s auto-dismiss; inline Undo reverts).
- **Unchanged carry-overs:** More options (Undo / Edit score, D-28), round
  cue + stamp (D-23), Done-in-head, clamp cue styling, leader mark.
- **Both orientations:** portrait single column; landscape two-column dock
  (D-28 layout — left: head/score/chips/stepper/More/cue; right: dial +
  composed Apply; direction segment gone). No sheet scroll in either.

## What (technical)

- **New `src/domain/revolve.ts`** — pure, unit-tested math ported from the
  prototype: `PER_TURN`, `MAX_ABS`, `posOf`, `thetaOf`, spin accumulation
  (float accumulator + integer snap + clamp), composed clamp preview.
- **New `src/components/RevolveDial.tsx`** — SVG rendering + relative pointer
  drag; emits spin deltas into the sheet's draft (no `onApply` — the sheet
  owns submit); slider aria semantics keyed to the composed value.
- **`GameScreen.tsx`** — draft state (`draftDelta`) living with the sheet
  lifecycle (reset on open/close); chips feed the draft instead of committing
  immediately; stepper + ↺ reset ghost chip; composed hero/badge/submit
  replacing per-action commits; submit routes through the EXISTING
  `applyDelta` (keeps the D-26 `allow_negative` gate + D-28 clamp-at-total +
  cue verbatim).
- **New minimal `Toast`** — top-center under the header, sticker styling
  (D-14 clear-space rule), `role="status"`, 5s auto-dismiss, inline Undo
  wired to the existing `undo(player)` (compensating event, D-23 round
  stamping).
- **Remove `CustomDeltaPicker.tsx`** (direction segment + 270° dial + own
  Apply — superseded). KEEP the shared `.seg`/`.seg-btn` CSS (TemplatesScreen
  leader rule + allow-negative use it) and the `--dial-track` token (D-27);
  drop `delta-picker`/`dial-hint`/`delta-actions` CSS.
- **Gating preserved:** the dial renders only when `effectiveCustomDelta(game)`
  (D-27 opt-in untouched). The composed model, stepper, reset, and toast apply
  to ALL games (Decision 1).
- **No schema/event-kind changes:** a composed submit is one plain signed
  `add` event (D-27 precedent); undo stays compensating-append (D-28 log).
- **Chip-row adaptation:** the prototype's fixed +1/+5/+10/−5 chips are mock
  data — in the app the chip row stays the game's quick picks
  (`effectiveQuickPicks`, D-16/D-25); ↺ reset (dashed ghost chip) is the only
  new chip.

## Decisions (pending user approval)

1. **Composed-model scope.** Recommend: ALL games get draft + single submit +
   stepper + toast; the revolve dial stays custom-delta-gated. Alternative:
   new flow only for custom-delta games (smaller diff, but quick-picks-only
   games keep per-tap commits and no undo bundle). Rationale: one mental
   model everywhere; per-tap commits were exactly the friction the user
   called out; the undo bundle benefits every game.
2. **History event model.** Recommend: ONE composed `add` event per submit
   (history renders "+17" exactly like a single tap today; Undo cancels the
   whole bundle). Alternative: itemized events appended at submit (richer
   timeline, but Undo would cancel only the last item — contradicts the
   prototype's Undo semantics and the sheet's single Undo affordance).
3. **Draft discard.** Recommend: silent discard on Done/scrim (baseline
   convention; the approved prototype cancels silently even with a non-empty
   draft). Alternative: confirm dialog when the draft is non-empty (protects
   a long spin; adds a modal to the most common dismissal path).
4. **PER_TURN.** Recommend: code constant `20` in `domain/revolve.ts` now;
   per-game setting wiring OUT of scope (user intends to expose it later —
   separate feature).
5. **MAX_ABS session cap.** Recommend: keep ±100 (continuity with today's
   1–100 dial; guards fat-finger marathons). Alternative: unbounded (the ring
   no longer represents the total, but an unbounded draft has no backstop).
6. **Toast copy/duration.** Recommend: "✓ +17 applied to Alice · Undo", 5s
   (prototype-verified). Alternative: toast without Undo (More-menu Undo is
   behind a disclosure — the inline Undo is the point of the toast).
7. **Stepper exposure.** Recommend: ±1 only (prototype); long-press
   acceleration / ±5 step OUT of scope (explore notes OQ5).

## Out of scope

- PER_TURN / points-per-revolution settings UI; per-template scoring-options
  config (deferred under D-27).
- History UI redesign; New Game flow; Dexie schema/version changes.
- Other scoring entry points: scoring exists ONLY in the GameScreen sheet —
  the original "changes applying to all views" resolves to portrait +
  landscape orientations of that sheet (Home/History/Templates have no
  scoring). History stays read-only.
- Instrument-dock revisit (D-28 deferred); release-to-score (D-28 REJECTED).
- DESIGN.md conventions + adoption stamp — a separate step after plan
  approval (D-12 convention), listed as step 0 below.

## Acceptance criteria

Verification: `npm run check` (typecheck + lint + vitest) + full playwright
suite + build, from `app/`.

- Chips, dial spin, and stepper all feed ONE draft number; hero shows
  `current → projected` + signed badge; Apply disabled at 0; ↺ resets and is
  disabled at 0.
- Spin math: CW 1.5 revolutions = +30 (`PER_TURN` 20 → 18°/point); CCW
  negative; a tap without movement changes nothing; sub-tick movements stack
  (float accumulator); values snap to integers; clamp at ±`MAX_ABS`.
- No direction segment anywhere in the sheet; no "per turn" caption; idle
  "spin to score" sub-caption only at 0.
- Submit routes through `applyDelta`: negatives-off games clamp to the player
  total + cue (D-28), a clamped-to-zero submit appends no event;
  negatives-allowed games commit negative totals (D-26).
- One `add` event per submit, stamped with the active round (D-23); toast
  shows player + delta + Undo; Undo reverts via the compensating event and
  restores the previous total; toast auto-dismisses (~5s).
- Dial renders only for custom-delta games; quick-picks-only games get
  chips + stepper + composed submit.
- No sheet scroll at 390×844 or 844×390 (More-options expanded too);
  interactive targets ≥48h/≥44w; ≥12px clear space below shadowed elements
  (D-14).
- Unit tests for `domain/revolve.ts` (posOf/thetaOf/accumulator/snap/clamp/
  composed preview); existing vitest suite stays green (≥ current count).
- E2E adapted, never weakened/deleted (scoring-flow convention):
  `custom-delta.spec.ts` + `scoring.spec.ts` + `corrections.spec.ts` +
  `rapid-taps.spec.ts` migrated to the draft→submit flow; NEW e2e for the
  composed flow, toast + inline Undo, and revolve-spin accumulation.

## Implementation sketch

0. **Adoption stamp (after plan approval):** copy `05-odometer.html` →
   `docs/features/batch-scoring/design/05-odometer.html` with ADOPTED stamp;
   DESIGN.md v-next conventions (revolve dial replaces the dial picker;
   composed sheet; toast; reset ghost chip); new D-29 in DECISIONS.md — per
   the design-iterate skill + D-12.
1. `domain/revolve.ts` + unit tests (pure math ported from the prototype).
2. Draft state in GameScreen (reset on openSheet/closeSheet); quick-pick chips
   feed the draft (no immediate commit).
3. `RevolveDial` component (relative pointer drag, odometer arc); wire into
   the draft; delete `CustomDeltaPicker` + dead CSS (keep `.seg`,
   `--dial-track`).
4. Composed hero/badge/Apply + clamp preview (reuse `applyDelta` gate
   semantics); submit path.
5. Toast component + wiring (submit → toast → inline Undo → `undo(player)`).
6. Landscape dock rows (segment removed; stepper row; Apply in right column).
7. E2E migration + new specs; run the full check suite.
8. TASKS.md written at kickoff (top-down checklist with verify commands).

## Design reference

- Design of record: `docs/design/explore/batch-scoring/05-odometer.html` —
  exploration topic `notes.md` (variant questions, feedback log) +
  `check-layout.mjs` (110/110 prototype assertions).
- Baseline reworked: `docs/features/scoring-flow/design/01-flat-sheet.html`
  (D-28) + dial lineage from `docs/features/custom-delta/` (D-27).

## Blockers / assumptions

- None found — the implemented app matches the design's assumptions (sheet
  structure, `applyDelta` clamp gate, quick-pick chip row, round stamping).
- Assumption: chip row keeps per-game quick picks (prototype chips are mock
  data); if the user wants the fixed +1/+5/+10/−5 row instead, that reverses
  D-16/D-25 for this sheet — flag before implementing.