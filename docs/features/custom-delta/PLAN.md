# custom-delta — opt-in "+/−" dial chip for arbitrary add/subtract scoring

## Why
The adjustment sheet offers fixed quick-pick chips (+1 +5 +10 −5) and an
absolute "Edit score" control, but nothing in between for adding/subtracting an
arbitrary amount (e.g. +37). "Edit score" requires knowing/typing the new total;
quick picks can't express a one-off increment. Custom delta fills that gap: a
configurable **"+/−" chip** that opens a rotary dial to add or subtract any
value, recorded as a plain signed `add` event (history shows "+37"/"−12").

## What
- New opt-in per-game option `custom_delta?` (boolean, default OFF) on the
  games + templates rows — non-indexed, D-16 precedent (no Dexie version bump);
  legacy rows resolve to OFF via `effectiveCustomDelta`.
- When ON, a "+/−" chip appears in the adjustment sheet's chip row; tapping it
  expands a dial picker INSIDE the sheet: add/subtract direction segment + a
  270° rotary dial (1–100, signed glyph+color readout, Apply/Cancel). Apply
  routes the signed delta through the existing `applyDelta` — the clamp-at-0
  gate + clamp cue (D-26) apply unchanged. No EventKind/schema change.
- A code-shipped "custom-only" preset (`custom_delta` ON + explicit empty
  `quick_picks: []`) so a game can use the dial as its sole scoring control.
  Requires `effectiveQuickPicks` to preserve an explicit `[]` (absent/invalid
  still → Classic fallback; no pre-existing row carries `[]`, so additive).
- Portrait + landscape composition per the approved prototype (side-docked
  sheet; picker closed = two-column scoring view; picker open = focused
  "instrument" view).
- Per-game opt-in toggle in the New Game Custom draft; carried from the selected
  template (snapshotted at creation, like the other options).

## Design reference
- Approved: `docs/design/explore/custom-delta/02-dial.html` (rotary dial,
  SELECTED 2026-12-24). Landscape previews: `#open` / `#picker` hash hooks.
- Must conform to `docs/design/DESIGN.md` ("Crayon Box" v1); folds in the new
  `--dial-track` token (v1.8).
- Exploration + locked design: `docs/design/explore/custom-delta/notes.md`.

## Decisions (locked during exploration — see notes.md feedback log)
- Dial over slider/value-pad; "+/−" label (not "±"); landscape instrument-mode
  focus (chips/corrections hidden while the dial is open); 180px landscape dial;
  range 1–100.
- Config surface: opt-in per game (this feature). A fuller per-template "which
  scoring controls" config is deferred.
- "Custom-only" preset uses an explicit empty `quick_picks`; `effectiveQuickPicks`
  is extended to preserve an explicit `[]`.

## Out of scope
- Per-template "which scoring controls" config UI (the fuller option B).
- Retiring/deprioritizing "Edit score" (user noted it becomes less useful; kept).
- Exact-amount typed entry in the dial (dial is 1–100; Edit score covers large values).
- Mid-game toggling of `custom_delta` (fixed at creation, like the other options).

## Acceptance criteria
- [ ] `custom_delta` resolves OFF for legacy rows; ON games/templates show the "+/−" chip.
- [ ] Tapping "+/−" opens the dial picker inside the sheet; Apply records a signed `add` event; history shows the signed delta.
- [ ] A − delta that would push the total below 0 (negatives off) is rejected with the clamp cue (no event appended).
- [ ] The "custom-only" preset starts a game whose chip row shows only "+/−" (no quick chips).
- [ ] Portrait + landscape layouts match the approved prototype (layout harness green).
- [ ] Domain + db unit tests cover `effectiveCustomDelta`, empty-quick-picks preservation, `custom_delta` validation + snapshot.
- [ ] `npm test` + `npm run build` green; DESIGN.md carries `--dial-track`.