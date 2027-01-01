# Design Language — JC Scoreboard

**Status:** v1 — "Crayon Box" adopted 2026-12-05 from the approved
`visual-foundation` exploration (canonical prototype:
`docs/features/design-overhaul/design/01d-crayon-box.html`). Kid-oriented,
hand-drawn whimsy expressed through shape, color, and rotation — not
letterforms. All values below are canonical; prototypes and implementations
conform to them.

## How to use this file

- This is the **single source of truth** for the app's look and feel. Every design
  prototype and every implementation conforms to it.
- Prototypes are **self-contained HTML** — they copy token values into inline CSS
  (no external stylesheets, no build step). If a prototype needs a value that isn't
  in a table below, it's a proposal: add it here when the design is approved.
- Changes here are **durable, language-level decisions** → mirror a one-line entry
  in `docs/DECISIONS.md`.
- Approved screen/flow designs live with their feature
  (`docs/features/<slug>/design/`); this file holds only cross-feature language.

## Principles

- **Playful but legible.** Whimsy comes from wobbly shapes, sticker shadows,
  crayon colors, and slight rotations — never from decorative letterforms.
  Body and display type are both the system stack; legibility is never traded
  for character.
- **Legible at arm's length, in sunlight, at a glance.** High-contrast text,
  big tabular numerals, state signaled by shape/label as well as color.
- **One thumb, anywhere.** Every interactive target ≥ 48px; primary actions
  (score chips) sit in the lower half of each card.
- **Instant feedback, safe corrections.** Every tap re-derives and repaints
  totals immediately; Undo/Edit stay one tap away but never in the thumb path
  of the score chips.
- **Friendly copy.** Small touches ("Leader!", a star) are welcome; the tool
  still reads as a scoreboard first.

## Color

| Token | Value | Usage |
|---|---|---|
| `--color-bg` | `#eef6fc` | app background (sky paper, with faint notebook lines) |
| `--color-surface` | `#ffffff` | cards, panels |
| `--color-text` | `#2b3138` | primary text / ink outlines |
| `--color-text-muted` | `#5c6672` | secondary text |
| `--color-accent` | `#1864ab` | primary action / links (crayon blue) |
| `--color-danger` | `#e03131` | destructive / corrections (−) |
| `--color-success` | `#2b8a3e` | confirmation |
| `--color-border` | `#2b3138` | ink outlines (2.5px on cards/buttons) |
| `--scrim` | `rgba(43, 49, 56, 0.35)` | translucent ink behind modal panels (adjustment sheet) |
| `--star` | `#ffd43b` | leader star fill (avatar-corner sticker badge, D-19) |
| `--dial-track` | `rgba(43, 49, 56, 0.14)` | unfilled custom-delta dial arc — the track behind the progress sweep (D-27) |

Decorative per-player crayon palette — **decorative only**: identifies a
player's avatar/name/total; state meaning must never ride on color alone, and
every usage passes ≥ 4.5:1 on white:

| Token | Value |
|---|---|
| `--crayon-red` | `#e03131` |
| `--crayon-blue` | `#1971c2` |
| `--crayon-green` | `#2f7a33` |
| `--crayon-purple` | `#9c36b5` |

## Typography

| Token | Value | Usage |
|---|---|---|
| `--font-body` | `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif` | UI text (offline-first: system stack only) |
| `--font-display` | same system stack | scores / hero numbers (character comes from weight + size, not family) |
| `--text-xs` | 11px | tags, meta |
| `--text-sm` | 13px | secondary labels |
| `--text-md` | 15px | body |
| `--text-lg` | 18px | names, buttons |
| `--text-xl` | 24px | section headers |
| `--text-2xl` | 32px | screen titles |
| `--text-3xl` | 42px | player totals / hero numbers |
| `--weight-regular` | 400 | body |
| `--weight-bold` | 700 | labels, buttons |
| `--weight-display` | 800 | totals, titles |

Scores and totals always use `font-variant-numeric: tabular-nums`.

## Spacing & layout

| Token | Value | Usage |
|---|---|---|
| `--space-1` … `--space-6` | 4 / 8 / 12 / 16 / 24 / 32px (base 4) | spacing scale |
| `--radius-sm` | `10px 14px 11px 15px / 14px 10px 15px 11px` | small wobbly corners (tags, chips) |
| `--radius-md` | `16px 20px 17px 21px / 20px 16px 21px 17px` | buttons |
| `--radius-lg` | `20px 26px 22px 27px / 26px 20px 27px 22px` | cards |
| `--tap-target` | 48px | minimum touch target (D-6) |

Wobbly radii are asymmetric slash-syntax pairs — the hand-drawn corner trick.
Use the exact pairs above; don't invent new wobble values ad hoc.

**Sticker-shadow clear space:** `--shadow-1` extends 4px past the element's
border-box, so anything stacked below a shadowed element (buttons, cards,
list items) needs **≥ 12px layout gap** (≥ 8px visibly clear). 4–8px gaps
read as "no padding" once the shadow overlaps them.

## Elevation & motion

| Token | Value | Usage |
|---|---|---|
| `--shadow-1` | `3px 4px 0 rgba(43, 49, 56, 0.85)` | offset "sticker" shadow on cards & buttons (no soft/blurred shadows) |
| `--motion-fast` / `--motion-base` | 120ms / 240ms | hover/press vs. state changes |
| `--ease-standard` | `cubic-bezier(0.34, 1.4, 0.64, 1)` | bouncy overshoot easing |

## Component conventions

- **Background:** app canvas is `--color-bg` with faint notebook rules —
  `repeating-linear-gradient(to bottom, transparent 0 27px, rgba(28,126,214,.10) 27px 28px)`.
- **Player card ("sticker card"):** white surface, 2.5px ink border,
  `--radius-lg`, `--shadow-1`, alternating rotation ±0.5–0.6°
  (`:nth-child(odd) rotate(-0.6deg)`, even `+0.5deg`); ≥ 12px gap between
  cards. Card layout (D-19): one row — wobbly
  blob avatar (initial, crayon color, −4° tilt, 44px) · name in ink at
  `--text-xl` (ellipsis) · total right-aligned in the player's crayon color.
  Leader mark (D-19): a 20px hand-drawn star sticker badge
  (`--star` fill, 1.6 stroke `--color-text`) pinned to the avatar's top-right
  corner, rotated 12° with a soft drop shadow. The tilted "Leader!" tag
  (`#6f5900` on `#fff3bf`, 2px `#e6b800` border) survives only in the
  adjustment-card header — cards carry no leader text.
- **Score buttons:** ink-outlined wobbly pills with `--shadow-1`; `+1/+5/+10`
  filled `--color-accent` with white text; `−` ghost with `--color-danger`
  glyph; all ≥ `--tap-target`.
- **Slim in-game header (D-18):** ~56px bar — back button (≥ `--tap-target`)
  · game name inline at `--text-md` weight 800 (slight −1° tilt, ellipsis when
  long) · right-aligned compact action pills (`History`, `End Game`). No hero
  title on in-game screens; the finished tag replaces the End Game pill when
  the game is finished.
- **Score grid + adjustment card (D-18, grid updated by D-19):** the game
  screen shows score-only sticker cards — portrait: one full-width row per
  player; landscape: 2-column grid. Rows grow to fill the available height,
  capped: `grid-auto-rows: minmax(96px, 250px)`, leftover space top-aligned;
  the grid scrolls when content exceeds it. Card internals (D-19): 44px
  avatar · name at `--text-xl` (ellipsis) · score right-aligned at
  `--text-3xl` (`--text-2xl` in landscape). The whole card is the tap target.
  Tapping opens the adjustment card — a full
  `--radius-lg` sticker card floating 10px above the bottom edge (portrait)
  or docked 10px off the right edge under the header (landscape) — over
  `--scrim`, entering via translateY/translateX with `--motion-base` +
  `--ease-standard`. Chip rows stay pure scoring; corrections sit ≥ 12px
  below them (D-14).
- **Corrections (Undo / Edit):** dashed-border ghost buttons in
  `--color-text-muted` — deliberately quiet, never in the chip row; ≥ 12px
  below the chip row (sticker-shadow rule).
- **Crayon color assignment:** per player, stable for the game's lifetime
  (e.g. assigned at setup); decorative only, per the Color table.
- **Card label → input gap:** field labels sit ABOVE their input with a
  ≥ 12px (`--space-3`) gap — never flush against the field (D-21).
- **Dashed add card:** the "add to list" affordance is a full-width dashed
  card — 2.5px dashed `--color-text-muted` border, no fill, no shadow,
  ≥ 56px, muted label + accent plus glyph — and it sits at the END of the
  list it adds to (D-21).
- **Segmented control:** a row of wobbly pills (`--radius-md`, gap
  `--space-2`), each ≥ `--tap-target`, `flex: 1`; selected =
  `--color-accent` fill + white text, unselected = `--color-surface` +
  2.5px solid `--color-border`. Flat — no sticker shadow (it reads as one
  control, so the clear-space rule does not apply); an optional muted hint
  line (`--text-sm`) sits below it (D-21).
- **Color swatch picker:** `--tap-target` blob swatches (wobbly avatar
  radius) from the crayon palette, 2.5px solid `--color-border`; selected =
  2.5px ink outline ring (offset 2.5px) + white ✓ — selection is never
  conveyed by color alone; default selection = first unused color (D-21).
- **Quick-pick chips:** toggle pills ≥ `--tap-target`; unselected = 2.5px
  dashed `--color-text-muted` ghost (no fill, no shadow); selected = solid
  `--color-border` + `--color-accent` fill + white text + `--shadow-1`;
  negative values fill `--color-danger` instead. Custom values come from an
  input + Add row validated by `parsePickValue` (non-zero whole number,
  |v| ≤ 999); duplicates are silent no-ops (D-16, D-21).
- **Read-only mini chips:** compact non-tappable value chips for summaries
  — min 40×32px, 2px `--color-border`, `--radius-sm`, display-font
  `--text-sm`; positive = `--color-accent` fill + white text; negative
  values fill `--color-danger` + white text instead — same border/radius/
  size/tabular numerals (D-21, negative variant D-25).
- **History player filter (D-22):** filtering the history timeline is
  modal-first. A slim **Filter pill** in the header carries a 22px
  **active-count badge** (accent fill, white tabular number, 2px ink
  border, pinned top-right as a decorative overlay — not a separate
  target; hidden at 0). Tapping raises a **filter sheet** (D-18
  adjustment-sheet mechanics): multi-select **player filter-chips** —
  quick-pick states (D-16/D-21) plus a 26px initials blob (wobble radius
  `47% 53% 45% 55% / 52% 46% 54% 48%`, crayon fill, white initial, 2px
  ink border) — under a labeled group, with a **reserved filter group**
  (dashed ghost placeholder chip + muted hint, ≥24px between groups)
  pre-placing future dimensions. Chips edit a **draft**; **Apply**
  commits + closes, **Clear** resets the draft (sheet stays open),
  scrim-tap cancels. A committed filter surfaces in a pinned
  **active-filter strip** visible only when ≥1 filter is active:
  **removable chips** (selected-state chip + ✕ glyph in place of the ✓;
  the whole chip is the tap target; tapping removes that player
  immediately, no confirmation) + a dashed **Clear ✕** ghost + a
  plural-aware **result-hint row** (`--text-sm` muted, "N players · M
  events", ≥12px below shadowed chips). Chip-group rows use `--space-3`
  (12px) gaps — the sticker-shadow clear-space rule applies (shadowed
  chips; the flat-control exemption does not cover them). A 10px
  decorative **crayon dot** precedes each player name on history cards
  (identity only, no state meaning). Default = no filter = full
  timeline, strip hidden.
- **Rounds (D-23):** every game scores within a round — ALWAYS ON, no
  toggle (a game that never advances simply stays on Round 1). **In-header
  round chip:** a compact "R3 ▾" pill in the slim game header (tabular
  numerals, header-pill language); it opens the **game lifecycle sheet** —
  round rows (≥48px, selected = accent fill + white ✓ + "— current"
  label; rows scroll past ~6 rounds via max-height) for jumping to ANY
  round (backward allowed, NO confirmation), the primary
  **"Start next round →"** button, and a quiet **"End game"** danger ghost
  that keeps the app's two-step finish confirmation INSIDE the sheet
  (message + danger-filled "Confirm end" + flat "Cancel"; only Confirm
  ends the game). **Back-recording** (active round older than the latest):
  the chip drops to a dashed ghost (flat, muted, no shadow) + a slim muted
  hint line under the bar ("Back-recording — new scores land in Round N."),
  visible only in that state. **Finished:** the chip swaps for a quiet
  "Finished" tag (flat muted outline, slight tilt) in the chip's slot; the
  lifecycle sheet is unreachable and scoring locks. History groups the
  timeline **by round**: newest-first groups, events newest-first within a
  group, compact sticker **round headers** ("Round 3 · 4 events"); groups
  with no visible events are omitted (filters never leave empty groups).
  The filter sheet's second group is live: multi-select **round
  filter-chips** (compact "R1/R2/R3" labels, quick-pick states) AND-ed
  with the player filter and shown together in the removable-chip strip;
  the result hint is dimension-aware ("1 player · 1 round · 3 events").
- **Template picker (D-25):** the game-template library surfaces as a
  **"Choose template…" collapsed row** — a full-width sticker row
  (min-height 56px, 2.5px ink border, `--radius-md`, `--shadow-1`) showing
  the current selection's NAME + a muted caret `▾` (pushed right with
  `margin-left: auto`) and nothing else; its sole expansion is the **picker
  sheet** (D-18 mechanics): a name-filter search input (label above, ≥ 12px
  gap — D-21), then single-line **name-only rows** — presets first with a
  quiet "Preset" tag, user templates alphabetical, **Custom LAST** — each
  min-height 56px, `--radius-md`, `--shadow-1`, 12px row gaps
  (sticker-shadow rule), plus a muted "No templates match." hint when the
  search empties the list. The sheet is the single pattern for ALL library
  sizes (an inline card-grid variant for small libraries was retired in
  review — approved prototypes:
  `docs/features/game-templates/design/02-sheet-picker.html`,
  `05-home-entry.html`). The selected template's config shows in a **bottom
  viewing section** under the collapsed row: preset = read-only summary
  (name + mini chips + leader line); Custom = the manual controls + a
  contextual "Save as template…". No management link inside the New Game
  flow — management is reached from the Home entry below.
- **Selection language for selectable cards/rows (D-25):** selection is a
  2.5px ink ring PLUS a 24px **✓ blob badge** (accent fill, white ✓, 2px
  ink border, wobble-circle radius `47% 53% 45% 55% / 52% 46% 54% 48%`)
  pinned top-right — shape + glyph, never color alone (extends the swatch /
  segmented-control precedent). Implementation note: Chrome snaps
  fractional `outline` widths to integers (2.5px renders as 2px), so the
  ring is drawn as box-shadow spread layers — `0 0 0 2.5px` surface gap +
  `0 0 0 5px` ink — for an exact 2.5px ring at 2.5px offset.
- **"Preset" tag (D-25):** flat quiet tag — transparent fill, 2px
  `--color-text-muted` border, muted `--text-xs` bold text, `--radius-sm`,
  no shadow, min-height 20px; marks built-in presets (identity, not config)
  on picker rows and management rows.
- **Delete-confirm overlay (D-25):** centered sticker card (312px,
  `--radius-lg`, `--shadow-1`, −0.5° tilt) over `--scrim` — message +
  danger-filled confirm (`--color-danger` fill, white text, 2.5px ink
  border, `--shadow-1`) + ghost Cancel; the app's two-step destructive
  confirmation (Home delete-game / End-game pattern) verbatim in structure.
- **Home menu entry row (D-25):** a peer sticker row in the Home launcher
  stack — label left, muted caret `▾` right (`margin-left: auto`, "opens
  something"), min-height 56px, the WHOLE row the tap surface; ≥ 12px gaps
  in the stack (sticker-shadow rule). Carries the "Game templates" entry
  into `#/templates`.
- **Scoring sheet flattening (D-28):** the adjustment sheet AUTO-SHOWS the
  custom-delta dial picker (direction segment + 270° rotary with
  `--dial-track` arc) directly below the quick-pick chips when the game opts
  in — the "+/−" chip toggle (D-27) is retired. Undo / Edit Score live behind
  a **"More options" disclosure row**: flat dashed-ghost full-width row, 48px
  min-height, muted `--text-sm` bold + caret `▾`, `aria-expanded`, collapsed
  by default and reset on every sheet open; expanded reveals the D-18
  corrections ghosts. The landscape sheet is a TWO-COLUMN grid on the docked
  card — left: head/score/chips/More/cue, right: direction segment + 180px
  dial + Apply — the dial never sits below the fold and no orientation
  scrolls. Dial sizes: 210px portrait / 180px landscape. Clamp refinement
  (D-26 gate): a below-zero subtract COMMITS the clamped amount at the
  player's total + the standard clamp cue (was: reject the whole delta; a
  clamped-to-zero delta appends no event).
- **Composed scoring sheet (D-29, refined by D-30):** the adjustment sheet
  becomes a SINGLE FORM — quick-pick chips, the revolve dial, and a ↺ reset
  all feed ONE signed draft number; nothing commits until **Apply ±N** (one
  composed signed `add` event per submit). The REVOLVE DIAL supersedes the
  D-27/D-28 dial picker (direction segment + 270° + own Apply): a full 360°
  ring with the `--dial-track` arc, dragged RELATIVELY — CW = add, CCW =
  subtract (no direction segment), `PER_TURN = 20` points per revolution
  accumulating past 12 o'clock (odometer-style: the progress arc shows the
  within-lap position; a completed lap renders a full ring), float accumulator
  + 1-point integer snap, UNBOUNDED draft (no session cap — the only gate is
  the D-26 below-zero floor on COMMIT). Idle sub-caption "spin to score"
  shows at 0 only (no "per turn" caption). The hero shows `current →
  projected` with a signed delta badge; Apply is disabled when the draft OR
  the composed delta clamps to 0, and while a mutation is in flight; the sheet
  closes + the toast raises only on a committed append. ↺ reset = dashed ghost
  chip (disabled at 0). COMMIT TOAST (new convention — no toast existed):
  top-center under the header, sticker styling + D-14 clear space, `role="status"`,
  "✓ +17 applied to Alice · Undo", 5s auto-dismiss, inline Undo =
  latest-event semantics, replaced by a new submit. The composed model applies
  to ALL games; the dial stays custom-delta-gated (user-facing label:
  "Dial scoring", D-30); the chip row is the game's quick picks (D-16/D-25)
  UNION the default −1/+1, deduplicated and ascending (D-30 — the ±1 stepper
  is gone; chips are the scoring options for every format). The clamp cue
  carries over from D-28; the More-options disclosure (Undo/Edit), round
  cue/stamp, and Done-in-head are REMOVED (D-30) — the actions row is now
  **Cancel** (discard, left) + **Apply ±N** (commit, right). Every `.sheet`
  button carries `touch-action: manipulation` + `user-select: none`
  (double-tap guard, D-30 — rapid taps dispatch exactly one click per tap;
  the dial svg keeps `touch-action: none`). Landscape keeps the D-28
  two-column dock (right column = dial + composed Apply; segment removed);
  its grid is 5 rows (stepper/more/cue rows gone). Dial sizes unchanged:
  210px portrait / 180px landscape.

## Iconography

No icon system yet (deferred, D-12). The only sanctioned pictograph is the
hand-drawn leader star (inline SVG, `--star` fill, `1.6` stroke
`--color-text`). Decorative squiggle underlines were removed 2026-12-06
(D-14) — do not reintroduce without a DESIGN.md update.

## Change log

- 2027-01-01 — v1.11 (D-30): scoring-sheet refinements (user-driven, post
  adoption): ±1 stepper REPLACED by always-present default −1/+1 chips
  (deduped ascending union with the game's quick picks, all formats); Done-in-
  head replaced by Cancel beside Apply; More-options disclosure (Undo/Edit) +
  both round cues REMOVED (toast Undo is the surviving undo surface);
  "Custom ± scoring" renamed "Dial scoring"; double-tap guard on all
  `.sheet` buttons (`touch-action: manipulation` + `user-select: none`).
- 2026-12-31 — v1.10 (D-29): `batch-scoring` exploration adopted (prototype 05
  revolve dial) — composed single-form scoring sheet: chips + revolve dial +
  ±1 stepper + ↺ reset feed ONE signed draft; single Apply commits one composed
  `add` event; the D-27/D-28 dial picker is SUPERSEDED by the revolve dial
  (360°, relative drag, spin direction = sign, PER_TURN = 20/revolution
  odometer accumulation, unbounded draft); composed hero + delta badge;
  commit toast with inline Undo (new convention); composed model for all
  games, dial custom-delta-gated. Approved prototype:
  `docs/features/batch-scoring/design/05-odometer.html`.
- 2026-12-24 — v1.9 (D-28): `scoring-flow` exploration adopted (prototype 01
  flat sheet) — scoring-sheet conventions: the custom-delta dial auto-shows
  in the adjustment sheet (the "+/−" chip toggle is RETIRED); Undo / Edit
  Score collapse behind a "More options" disclosure row; the landscape sheet
  becomes two-column (dial in its own column — no scrolling at 390×844 or
  844×390); portrait dial 210px (landscape 180px); the D-26 clamp gate now
  COMMITS the clamped amount at the player's total + cue (was: reject the
  whole delta). Approved prototype:
  `docs/features/scoring-flow/design/01-flat-sheet.html`.
- 2026-12-24 — v1.8 (D-27): `custom-delta` exploration adopted (prototype 02
  rotary dial) — custom-delta scoring conventions: a "+/−" chip in the
  adjustment sheet's chip row (opt-in per game) opens an in-sheet dial picker —
  add/subtract direction segment + a 270° rotary dial (1–100, signed
  glyph+color readout, Apply/Cancel). New token `--dial-track` (unfilled dial
  arc); landscape "instrument" view (focused dial, chips/corrections hidden).
  Approved prototype: `docs/design/explore/custom-delta/02-dial.html`.
- 2026-12-18 — v1.7 (D-25): `template-picker` exploration adopted —
  template picker conventions: "Choose template…" collapsed row (name +
  caret) + picker sheet with name-only rows (presets tagged "Preset", user
  templates alphabetical, Custom last, 12px gaps), selection language
  (box-shadow ink ring + ✓ blob badge — Chrome snaps fractional outlines),
  negative mini-chip variant, delete-confirm overlay, Home "Game templates"
  entry row. The sheet picker is the single pattern for ALL library sizes
  (the ≤6/≥7 inline-grid threshold was retired in review; the inline grid
  stays a frozen reference in explore/). Approved prototypes:
  `docs/features/game-templates/design/{02-sheet-picker,03-manage,04-editor-sheet,05-home-entry}.html`.
- 2026-12-17 — v1.6 (D-23): `rounds` exploration adopted — in-header round
  chip + game lifecycle sheet (round-jump rows, "Start next round →",
  two-step "End game" confirmation kept in-sheet), back-recording
  dashed-ghost treatment + hint line, finished-tag swap, round-grouped
  history with sticker headers, live round filter-chip group +
  dimension-aware result hint.
- 2026-12-16 — v1.5 (D-22): `history-player-filter` exploration adopted —
  history player-filter conventions: Filter pill + active-count badge,
  draft/Apply/Clear filter sheet with a reserved second filter group,
  active-only removable-chip strip + result-hint row, player filter-chips
  with initials blobs, crayon dots on history cards. Chip-group rows use
  `--space-3` (12px) gaps (sticker-shadow ruling for shadowed chips).
- 2026-12-16 — v1.4 (D-21): `game-config` exploration adopted — New Game
  page conventions: card label → input gap ≥ 12px, dashed "+" add card at
  the end of the roster, flat segmented control, color swatch picker (ink
  ring + ✓, first-unused default), quick-pick chips (danger negatives,
  validated add-row), read-only mini chips for the template summary.
- 2026-12-14 — v1.3 (D-19): `card-fill` exploration adopted — player rows
  fill the viewport (capped at 250px), card internals reduced to avatar ·
  name · score, leader star becomes an avatar-corner sticker badge
  (`--star` token), "Leader!" tag moves to the sheet header; landscape
  settles on a 2×2 grid.
- 2026-12-13 — v1.2 (D-18): `responsive-scoring` game-screen design adopted —
  slim in-game header, score grid + adjustment card conventions, `--scrim`
  token.
- 2026-12-06 — v1.1 (D-14), post-implementation feedback: squiggle underlines
  removed from the language (iconography now: leader star only); new
  sticker-shadow clear-space rule (≥ 12px layout gap below shadowed elements).
- 2026-12-05 — v1 "Crayon Box" adopted (D-13): all placeholder values filled from the
  approved `visual-foundation` prototype; handwriting display stack dropped
  for legibility before adoption; per-player crayon palette and wobbly-radius
  conventions added.
- 2026-12-05 — v0 skeleton created (design-iterate workflow formalization, D-12).