# Game config — New Game page refinement

## Why
The shipped New Game page has three friction points the `game-config`
exploration (2026-12-15/16) resolved: adding a player is an inline input
row above the roster (the user chose a modal sheet instead, with the "+"
at the END of the list); there is no way to choose a player's crayon color
at naming time (colors are index-cycled in `GameScreen`); and the leader is
hard-coded to the highest scorer (D-19) with no way to play "lowest wins"
or hide the mark. The page also renders card labels flush against their
inputs (~0px gap). Prototype 04 fuses the two flows the user liked (02's
sheet composer + 03's template card, trimmed to Classic/Custom) and was
approved 2026-12-16.

## What
- **New Game page restructure** (`#/new`): Name card → **Game type** card
  (Classic default / Custom, segmented pills) → **Scoring** card → Players
  → Start.
  - Classic: read-only summary (mini chips for the seeded quick picks +
    "Leader: highest score" + star glyph). No manual controls.
  - Custom: manual controls — quick-pick toggle chips + custom-value
    add-row (validated by the existing `parsePickValue` contract) +
    Highest/Lowest/Off segmented control + hint line.
  - Name card: label above input with a ≥ 12px (`--space-3`) gap.
- **Leader rule** — `games.leader_rule?: "high" | "low" | "off"`,
  non-indexed, no schema version bump (D-16 precedent); absent/legacy →
  `"high"` (today's behavior). GameScreen's leader computation, the
  avatar-corner star badge, and the sheet's "Leader!" tag all follow the
  rule; ties mark every tied player (as today); `"off"` hides the mark
  entirely. Written once at creation: Classic stores `"high"` regardless
  of any Custom-mode state; Custom stores the chosen rule (same mutation
  surface as `quick_picks`).
- **Player color** — chosen at add time via the swatch picker in the add
  sheet (default: first unused crayon; repeats allowed — only 4 crayons).
  Stored as `players.color?` (`"red" | "blue" | "green" | "purple"`,
  non-indexed); absent/legacy → index-cycle `crayonFor` fallback. The
  roster shows each draft player's color avatar pre-game; GameScreen uses
  the stored color.
- **Add-player flow** — the inline input + Add row is replaced by a dashed
  "+" card at the END of the roster (user feedback) opening a bottom sheet
  (D-18 adjustment-sheet mechanics: scrim, sticker card, translateY with
  `--ease-standard`) containing the swatch picker + name input +
  Add/Cancel. Added players land above the "+" card.
- **Start** — guard unchanged (name + ≥ 1 player); `createStartedGame`
  extended to persist per-player colors + the leader rule.

## Design reference
- Approved: `design/04-consolidated.html` (canonical; review hooks
  `#custom` = Custom preselected, `#open` = sheet open on load)
- Must conform to `docs/design/DESIGN.md` (v1.4, D-21)
- Exploration record: `docs/design/explore/game-config/` (notes.md carries
  the full decision log incl. the rejected 01–03 variants, which stay
  frozen there as references)

## Out of scope
- More templates (Classic/Custom only — Penalty and the full template
  layer stay deferred per D-4/D-16; no template-name storage — the
  resulting `quick_picks` + `leader_rule` carry the config)
- Post-start editing of colors, leader rule, or picks (written once at
  creation — D-16 mutation rule)
- More than 4 crayons; color-usage enforcement
- Settings/History screens, sync, dark mode (unchanged)

## Acceptance criteria
- [ ] Matches the approved prototype in `design/` and conforms to DESIGN.md.
- [ ] Game type: Classic (default) shows the read-only summary seeded from
      app-default picks + "Leader: highest score"; Custom reveals the
      quick-pick chips + add-row + leader control; switching back to
      Classic restores the summary (draft edits are retained, not reset).
- [ ] Quick picks under Custom: chips toggle; the add-row rejects invalid
      or "0" values with a danger cue and adds nothing; `-5` renders a
      danger-filled selected chip; duplicates are silent no-ops; picks are
      persisted at creation (D-16 behavior unchanged).
- [ ] Leader rule: high/low/off all work in-game — star badge + "Leader!"
      tag follow the rule; ties mark all tied players; `"off"` shows no
      mark; legacy games (no field) behave as highest.
- [ ] Color: the swatch picker defaults to the first unused crayon; color
      is stored per player and shown in the pre-game roster; GameScreen
      uses the stored color; legacy players fall back to index-cycling.
- [ ] The "+" card sits at the END of the roster and opens/closes the
      sheet (scrim click / Cancel / Escape all close); an added player
      lands above it; Start remains guarded (name + ≥ 1 player).
- [ ] Name card label → input gap ≥ 12px.
- [ ] e2e: existing suite passes + new specs for template seeding, leader
      rule (incl. legacy games), colors, and the sheet flow; `npm run
      check` green in `app/`.