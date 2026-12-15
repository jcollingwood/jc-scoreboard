# Card fill — player cards fill the screen

## Why
The current game screen's 2-column card grid (~180px cards) crams avatar +
name + star + "Leader!" tag into one head row, so long names ("Alexander")
ellipsis to nothing, and content-height rows leave the lower viewport empty.
The `card-fill` exploration (2026-12-14) fixed both and the user approved
option 2 of the cap comparison (250px).

## What
- Portrait: one full-width row per player; landscape: 2×2 grid.
- Rows grow to fill the available height, capped: `grid-auto-rows:
  minmax(96px, 250px)`, leftover top-aligned; the grid scrolls when content
  exceeds it (5–8 players).
- Card internals: 44px avatar · name at `--text-xl` (ellipsis) · score
  right-aligned at `--text-3xl` (`--text-2xl` in landscape).
- Leader mark: 20px star sticker badge pinned to the avatar's top-right
  corner (rotate 12°, drop shadow, `--star` fill); the "Leader!" text tag is
  removed from cards (it stays in the adjustment-card header).
- Add `--star: #ffd43b` to the app's `:root` (DESIGN.md v1.3 token table).

## Design reference
- Approved: `design/01-corner-sticker.html` (canonical; 250px cap is the
  default there, review hooks `#solo`/`#duo`/`#full` kept for comparison)
- Must conform to `docs/design/DESIGN.md` (v1.3, D-19)
- Exploration record: `docs/design/explore/card-fill/` (notes.md carries the
  full decision log incl. the rejected cap options)

## Out of scope
- Header / adjustment-sheet changes (D-18 conventions unchanged)
- Data + mutation layer, corrections flow, history
- Empty-state (0 players) treatment; per-orientation cap tuning
- Pre-existing 44px tap targets on non-game screens (`button.back`, install
  hint) — separate D-6 cleanup

## Acceptance criteria
- [ ] Matches the approved prototype in `design/` and conforms to DESIGN.md.
- [ ] Portrait: one full-width row per player; names up to ~14 chars fully
      visible at 390px (no ellipsis); longer names ellipsis gracefully — the
      score is never clipped or pushed off-card.
- [ ] Rows fill the viewport height for 3–4 players; 1–2 players cap at 250px
      rows, top-aligned; 5+ players scroll with rows ≥ 96px.
- [ ] Landscape (844×390): 2×2 grid, rows fill to the same cap; the sheet
      dock geometry is unchanged.
- [ ] Leader = star badge on the avatar corner only (no "Leader!" text on
      cards); the sheet header still shows "Leader!".
- [ ] `--star` token added; no hardcoded `#ffd43b` left in card CSS.
- [ ] e2e: existing suite passes (update `scoring.spec.ts` geometry
      assertions if the grid change moves them) + new checks for row fill and
      badge presence.
- [ ] `npm run check` green in `app/`.