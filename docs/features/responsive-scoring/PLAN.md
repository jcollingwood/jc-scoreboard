# responsive-scoring — game screen: slim header + score grid + adjustment sheet

## Why
The game screen spends ~150px of vertical space on a hero title block plus a
separate actions row, and every player card permanently shows its scoring
chips — cramped on a phone, worse in landscape (D-6 target: one phone,
portrait; landscape is the common rotation at the table). The user asked to
de-emphasize the game title, tighten the header, and separate score *display*
from score *controls*.

## What
Redesign the game screen (and its shared in-game header) per the approved
prototype:
- **Slim header bar (~56px):** `←` back · game name inline as plain text ·
  `History` / `End Game` compact action pills (finished tag replaces End Game
  when the game is finished).
- **Score grid:** 2-column grid (landscape: auto-fill ≥140px) of score-only
  sticker cards (avatar + name + big score + leader star/tag); whole card is
  the tap target.
- **Adjustment card:** tapping a card opens the scoring controls on their own
  sticker card — bottom sheet in portrait, right-side panel in landscape —
  over a translucent ink scrim, animated with `--motion-base`/`--ease-standard`.
  Contains: player identity + Done · score · chip row (pure scoring) · quiet
  corrections (Undo / Edit score) ≥12px below the chips (D-14).
- Score taps update the grid card and the sheet instantly; leader recomputes.

## Design reference
- Approved: `design/01-slim-sheet.html` (canonical — adopted 2026-12-13;
  see DESIGN.md v1.2 and D-18).
- Must conform to `docs/design/DESIGN.md`; the prototype is the spec for
  layout, behavior, and copy.

## Out of scope
- Home / New Game / History / Settings screens (unchanged).
- Variants 02 (inline-expand) and 03 (persistent landscape dock) — explored,
  not adopted; stay in `docs/design/explore/responsive-scoring/`.
- New tokens beyond `--scrim` (already adopted into DESIGN.md v1.2).
- Finish-confirm flow redesign (keep the existing inline confirm row, restyled
  to fit the slim layout).

## Acceptance criteria
- [ ] Game screen matches `design/01-slim-sheet.html` and conforms to DESIGN.md.
- [ ] Slim header: back + inline game name + History/End Game pills; finished
      tag shows in the header when the game is finished; no hero title anywhere.
- [ ] Score grid: 2 columns portrait / auto-fill landscape; cards show only
      name + score (+ leader star/tag); card tap opens the adjustment card.
- [ ] Adjustment card: bottom sheet portrait, right side panel landscape,
      scrim + slide animation; chips (game quick-picks + −), Undo, Edit score
      with input + Save; "can't go below 0" clamp cue.
- [ ] All existing behavior preserved: increment resolution (game `quick_picks`
      → app-level default), clamp-at-0, undo, free-form score edit, finish
      flow with confirm, history navigation, loading state.
- [ ] e2e suite updated for the new interaction model (open card → adjust) and
      passing; `npm run check` green.
- [ ] No changes outside the game screen + shared header/CSS.