# responsive-scoring — tighter header + landscape-friendly scoring layout

**Question:** how much screen real estate can we reclaim by de-emphasizing the
game title, and what is the best way to separate score *display* from score
*controls* on a phone — especially in landscape?

**User direction (2026-12-13):** tighten the game title + header buttons; the
game name doesn't need to be as prominent — it can live near the top, inline
with the breadcrumb back button. Explore separating player name+score display
from the scoring buttons: a grid of cards, tap → adjustment options on their
own card, animated in from the bottom (portrait) or the side (landscape).

## Variants

| File | Direction | Question it answers |
|---|---|---|
| `01-slim-sheet.html` | Slim bar (← + inline game name + History/End Game text pills) · 2-col score grid · tap card → adjustment sticker-card: bottom sheet portrait / right-side panel landscape. Interactive: chips update score + leader live, Undo, Edit score, clamp cue. | Does the user's proposed model work end-to-end, and does the sheet feel out of place? |
| `02-inline-expand.html` | Same slim bar + grid, but tap expands the card **in place** (spans the row; controls inline; Done collapses). Static comp, first card pre-expanded. | Is an in-place expansion less jarring than a sheet — or does it feel cramped / lose grid context? |
| `03-landscape-split.html` | Landscape = grid left + adjustment **dock permanently right** (tap card to switch selection, tinted selected state); portrait falls back to 01's sheet (noted on canvas). Static comp. | In landscape, should controls be persistent (zero taps to start scoring) instead of on-demand? |

All three share the same slim header: `←` (48px) · game name as `--text-md`
bold inline (was: rotated `--text-2xl` centered h1 block ≈ 90px tall) ·
`History` / `End Game` as compact bordered text pills. Header bar ≈ 56px vs
the current ~150px title + actions stack.

## Proposed new tokens / conventions (not yet in DESIGN.md)

- `--scrim: rgba(43, 49, 56, 0.35)` — translucent ink behind 01's adjustment
  card (portrait sheet + landscape panel).
- `--surface-selected: #f0f6fd` — faint accent tint marking the selected card
  in 03's landscape dock model (selection is double-signaled: dock shows that
  player's controls, so color is not the only cue).
- Sheet placement convention: the adjustment card is a full `--radius-lg`
  sticker card floating 10px above the screen edge (shadow visible below),
  rather than a flush-edge sheet — keeps the Crayon Box language; alternative
  is a flush bottom sheet with top-only wobble radii (new radius values).

## Convention deviations (proposal)

- **Frame convention:** these prototypes fill the real viewport and switch
  layout via `@media (orientation: landscape)` instead of the fixed 390×844
  phone frame, because the question *is* the landscape behavior. Review:
  open in a browser and resize, or open on a phone and rotate. Gallery shows
  both orientations as side-by-side frames.
- **Verification:** `check-layout.mjs` (playwright) asserts no horizontal
  overflow, all tap targets ≥ 44px (design target 48), and panel geometry per
  orientation/open-state; run from `app/` with the prototype dir resolved via
  cwd. Visual/aesthetic review is pending (headless image inspection not
  available this session) — shots in `shots/` for human review.

## Log

- 2026-12-13 — Created: three variants per user direction above; header
  buttons initially 40px tall, raised to `--tap-target` (48px) after
  D-6/tap-target check. Check script false-flagged closed (parked) sheets as
  offscreen — fixed to only flag panels meant to be visible. All 8 viewport
  checks pass.