# Scoring-flow flattening — PLAN

Status: APPROACHED for implementation (design 01 selected by user 2026-12-24).
Decision: D-28. Language: DESIGN.md v1.9.

## Why

The D-18 adjustment sheet + D-27 dial work, but the scoring flow accumulated
friction: a custom-delta game needs a "+/−" chip tap before the dial appears;
Undo / Edit Score occupy permanent sheet space; and in landscape the docked
sheet pushes the dial and Apply below the fold (overflow scroll). User: too
many clicks to record a score; landscape scrolling is unacceptable; portrait
is fine but must not regress.

## What (approved design 01 — flat sheet)

- **Auto-shown dial.** When `effectiveCustomDelta(game)` is on, the dial
  picker renders in the adjustment sheet immediately on open — the D-27
  "+/−" chip toggle is retired (chip + `customPickerOpen` state removed).
  Quick-picks stay beside the dial (coexist; no config-model change — the
  "Free scoring" preset remains dial-only with its explicit empty picks).
- **More options disclosure.** Undo + Edit Score collapse behind a
  "More options" row (collapsed by default, `aria-expanded`, reset on every
  sheet open). Portrait fits 390×844 with no scroll even expanded
  (prototype-measured: sheet 666px, top y=164; ~726px expanded).
- **Two-column landscape.** The landscape sheet becomes a two-column grid on
  the docked card — left: head/score/chips/More/cue; right: direction seg +
  180px dial + Apply. The dial is never below the fold; no orientation
  scrolls.
- **Portrait dial 210px** (was 240px) to fit the auto-shown picker.
- **Clamp semantics (D-26 gate refinement, per approved prototype).** A
  subtract that would push the total below 0 (negatives off) clamps at the
  player's total and COMMITS the clamped amount + the standard clamp cue —
  previously the whole delta was rejected with no event. A clamped-to-zero
  delta appends no event. Shared by quick-pick chips and the dial
  (`applyDelta`).
- Sheet conforms to the prototype's controls and head (Done in head; no
  Cancel per prototype — Done closes).

## Out of scope

- Release-to-score (03 — REJECTED: commit-on-release "tricky to use") and
  instrument dock (02 — not selected; stays an explored alternative).
- New Game flow, domain/db schema, templates, event schema (custom deltas
  remain plain signed `add` events — D-27).
- Per-player quick-pick customization; mid-game custom_delta toggle
  (deferred under D-27).

## Acceptance criteria

- Matches the approved prototype `design/01-flat-sheet.html` and conforms to
  DESIGN.md v1.9.
- Dial visible immediately when a custom-delta game's sheet opens (no
  intermediate tap); no `chip-custom-*` testids remain.
- Undo/Edit hidden behind More options by default; expanded state still
  fits portrait with no scroll.
- No vertical overflow of the sheet at 390×844 or 844×390; landscape dial in
  its own column, fully visible.
- Clamp: subtract-below-0 (negatives off) commits the clamped amount (total
  lands at 0) + cue; a clamped-to-zero delta appends no event.
- e2e specs updated to the new flow (adapted, never weakened/deleted).
- Full green: typecheck, lint, vitest (≥187), full playwright suite, build.

## Design reference

- Approved prototype: `design/01-flat-sheet.html` (ADOPTED 2026-12-24, D-28).
- Exploration topic: `docs/design/explore/scoring-flow/` — `notes.md`
  (variant questions, measured fits, 39/39 check results, feedback log),
  `check-layout.mjs` (prototype verification, playwright via app/node_modules).
- Baseline reworked: `docs/features/responsive-scoring/design/01-slim-sheet.html`
  (D-18) + dial language from `docs/design/explore/custom-delta/02-dial.html` (D-27).