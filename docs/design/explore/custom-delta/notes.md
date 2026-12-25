# custom-delta — a generic "+/−" chip that opens an arbitrary add/subtract picker

## The question

The adjustment sheet's chip row covers FIXED quick-picks (+1 +5 +10 −5 …) and
"Edit score" sets an ABSOLUTE value. Nothing covers "add/subtract an arbitrary
X" (e.g. +37 for a one-off yard-game value, −12 for a non-preset penalty).
This exploration: a special **configurable** scoring chip ("+/−") that opens a
picker for a generic delta. Three genuinely different input metaphors.

- **01** — does a continuous control (direction + slider + exact entry) feel
  right, and is it precise enough at arm's length?
- **02** — does a playful rotary dial survive touch drag, or do precision and
  reach kill it?
- **03** — is a grid of common values + typed entry faster than a continuous
  control — and does it still cover arbitrary X?

## Shared decisions (all variants)

- **Chip**: "+/−" glyph in the chip row (label decided 2026-12-24 — cleaner
  and more recognizable than "±"); aria-label "Custom delta — add or
  subtract any amount"; `aria-pressed` mirrors the picker's open state;
  re-tap reopens.
- **Placement**: the picker expands INSIDE the adjustment sheet, below the
  chip row (12px gap per the D-14 sticker-shadow clear-space rule).
- **Sign legibility**: signed glyph + color together (+ accent ink / − danger),
  never color alone (DESIGN.md principle).
- **Clamp invariant** (described, not all drawn): when the game disallows
  negative totals, a − delta clamps at the player's current total with the
  standard clamp cue — the same gate as the app's `applyDelta`.
- **Event model**: a plain `add` event with the signed delta — no new event
  kind, no schema change; history shows "+37"/"−12" like any other event.

## Variants

### 01-slider.html — explored alternative (interactive; not selected)

Direction segmented control (+ / −, flat treatment per the D-21 segmented
convention) → large signed tabular readout → magnitude slider 1–100 (native
`<input type=range>` restyled Crayon Box, ≥48px thumb) → quiet exact-amount
numeric input (1–999) for values past slider granularity → Apply (label
mirrors the sign, e.g. "Apply −20") + Cancel; actions in the lower half of
the sheet ("one thumb, anywhere").

Verified headlessly (`check-layout.mjs`): slider/toggle/exact-input keep
readout + apply label in live sync; −80 at a total of 52 is blocked with the
clamp cue and the picker stays open; a valid apply updates sheet + grid card,
closes the picker, resets the chip's pressed state; quick-pick chips keep
working alongside.

### 02-dial.html — **SELECTED 2026-12-24** (interactive; drag verified headlessly; landscape composed)

Rotary dial: 21 ticks (minor every 5, major every 25), progress arc,
draggable/tappable handle, signed value centered; same direction segmented
control as 01; a bottom dead-zone snaps to the nearest end (no wrap-around
surprises).

Ergonomics observed (for the record): precise values need a careful drag on
a small arc; the ring eats the sheet's vertical space; reading an exact value
off a dial at arm's length in sunlight is harder than reading a numeric
readout. The user preferred the dial anyway ("I'm a sucker for dials") and
selected it 2026-12-24; the landscape instrument mode (below) mitigates the
vertical-space cost by giving the dial a focused view.

Token introduced by 02 (defined in the prototype `:root`): `--dial-track:
rgba(43, 49, 56, 0.14)` — the unfilled arc. Add to DESIGN.md in the feature plan.

### 03-valuepad.html — the fast path (static comp + light interaction)

8-tile grid (+10 / +25 / +50 / +100, −10 / −25 / −50 / −100); tapping a tile
fills the entry row (single selection, ink ring); typed entry validates
1–999 with an inline cue; Apply mirrors the signed value. No direction
control — sign rides on the tiles and the entry.

Observations: fastest for repeated standard values; the typed path covers
arbitrary X but then overlaps "Edit score" ergonomically; the grid is
opinionated about which values matter per game.

## Landscape composition (02, SELECTED)

Geometry at 844×390 (all verified headlessly — see `02L` assertions):

- **Frame/dock**: phone frame fills the viewport; background grid goes 2-column
  (matches the app); sheet side-docks `right:10px; top:64px` (clears the 56px
  bar); `bottom:10px`; `width:min(560px, 100vw−20px)`. Measured: right=834,
  top=64, w=560.
- **Picker closed → two-column scoring view** (mirrors the app's landscape
  dock): `minmax(0,1.2fr) minmax(0,1fr)`, 12px gap — score + quick-picks left,
  corrections + Edit score + cue right. Measured: chips.r=571 < corr.l=583;
  all 5 chips fit one row at ≥48px.
- **Picker open → "instrument mode"**: head + compact score strip on top;
  **dial left (180px)**; direction seg + Apply + Cancel stacked right;
  chips / corrections / editrow / hint hidden for focus; clamp cue stays
  visible. Vertical budget: 292px content = head 48 + score 24 + control row
  65 + actions 124 + cue 26 → dial area 189 ≥ 180.
- **`.seg` lift**: moved from inside `#picker` to a direct `.sheet` child (so
  the instrument grid can place it independently); margins compensated —
  chips→seg 12.0px, seg→dial 12.0px (portrait rhythm unchanged, measured);
  `.seg[hidden]{display:none}` added because the author `display:flex` would
  otherwise beat the UA hidden rule.
- **State via CSS `:has()`** (`.sheet:has(#picker[hidden])` / `:not([hidden])`)
  — no JS state class; Chromium 105+.
- **Dial scaling**: pointer math uses `getBoundingClientRect()` with a
  `rect.width/240` factor, so the 180px instrument dial drags/taps identically
  to the 240px portrait dial (verified: scaled tap sets +70; −100 clamp fires).
- **Hash hooks**: `#open` = sheet open/picker closed; `#picker` = sheet
  open/picker open; default load unchanged (picker open).

## Verification

`check-layout.mjs` (run from `app/` so playwright resolves): **56/59 pass**
(42 portrait + 17 new `02L` landscape/seg-lift assertions).
The 3 FAILs are the same inherited flag on all variants — the 4px
back/header→grid gaps and the 8px Done→score margin are byte-identical to the
approved canonical `01-slim-sheet.html` (D-18/D-19), not variant regressions.
Harness fix logged 2026-12-24: the 01 apply-path test clicked `#dir-add`
while expecting a subtract result; it now clicks `#dir-sub` (idempotent) and
keeps the −20 → 32 expectation, which also tests the negative-apply path.

## Open questions (for the user)

1. **Picker metaphor**: slider (01), dial (02), value pad (03)? — **ANSWERED
   2026-12-24: dial (02).**
2. **Chip label**: "±" as drawn, or "+/−" / "Custom"? — **ANSWERED
   2026-12-24: "+/−"** (cleaner, more recognizable); chip updated in 02.
3. **Ranges**: slider 1–100 + exact entry 1–999 — enough? — kept as proposed
   (no objection; the dial range is 1–100; typical scores sit well under 100).
4. **Config surface**: — **ANSWERED 2026-12-24: (b) opt-in toggle per game**,
   plus (likely) a **default template that uses only this scoring option**
   (the "+/−" chip as the sole scoring control). Feature-plan scope question:
   ship as a preset template (empty quick-picks + custom-delta ON) vs a
   fuller per-template scoring-options config.
5. **Exact input**: keep the typed exact-amount field in 01, or slider-only? —
   moot (01 not selected; the dial has no exact-entry field).
6. **Overlap**: custom delta is RELATIVE, "Edit score" is ABSOLUTE — keep
   both? — **keep both** (no removal requested). User observation: custom
   delta "will likely lead to almost not even needing the edit score
   functionality" — Edit score becomes much less useful; possible future
   cleanup, out of scope here.
7. **Instrument-mode focus** (landscape): chips + corrections hidden while the
   dial is open — **ANSWERED 2026-12-24: yes, keep the focus view** (Undo is
   one tap away after Apply).
8. **Dial size** (landscape): 180px — **ANSWERED 2026-12-24: fine.**
9. **Hint line** (landscape): hidden in instrument mode — kept as implemented
   (no objection).

## Feedback log

`- YYYY-MM-DD — feedback → what changed`

- 2026-12-24 — user chose the **dial** (02) as the picker metaphor; asked for a
  landscape-oriented composition with a clean layout/flow for all scoring options
  → landscape pass on 02-dial.html (portrait untouched). Decisions:
  side-docked sheet (right:10px, top:64px clearing the 56px bar, bottom:10px,
  width min(560px, 100vw−20px)) with two states — picker-closed: two-column
  scoring view (primary score+chips left; secondary corrections+editrow+cue
  right, mirroring the app's landscape dock); picker-open: "instrument mode"
  (dial left ~180px, direction + Apply + Cancel stacked right; chips /
  corrections / editrow / hint hidden for focus; clamp cue stays visible).
  No sheet slide animation (portrait has none either — same fidelity level).
  `.seg` lifted out of `#picker` to a direct `.sheet` child so instrument-mode
  grid can place it independently; margins compensated, portrait spacing
  unchanged. Hash hooks: `#open` = sheet open/picker closed, `#picker` = sheet
  open/picker open (default load unchanged: picker open).

- 2026-12-24 — user answered the remaining design questions → **design locked**:
  (1) config surface = opt-in toggle per game, plus (likely) a default template
  that uses only this scoring option (feature-plan scope question: preset
  template vs per-template scoring-options config); (2) instrument-mode focus
  confirmed — user noted this makes absolute "Edit score" much less useful
  (logged, not actioned); (3) landscape dial 180px = fine; (4) chip label =
  "+/−" (cleaner, more recognizable) → chip glyph updated in 02-dial.html +
  gallery/notes references. Ranges (1–100) and the hidden landscape hint kept
  as proposed (no objection).