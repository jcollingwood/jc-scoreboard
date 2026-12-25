# scoring-flow — fewer clicks to record a score

Iteration log for the scoring-sheet rework exploration. Baseline being reworked:
the approved adjustment sheet (`docs/features/responsive-scoring/design/01-slim-sheet.html`,
D-18) + the approved custom-delta dial (`docs/design/explore/custom-delta/02-dial.html`, D-27).

Product desires driving this topic (verbatim intent):

- Too many clicks to record a score; optimize for clicks AND screen real estate.
- Click-to-open-the-modal is fine, but when custom delta is enabled for a game the dial
  must display AUTOMATICALLY in the sheet — no intermediate chip tap (the "+/−" chip
  disappears from that flow).
- Undo / Edit Score collapsed by default behind a "More options" disclosure.
- No scrolling in the scoring sheet in most situations. Portrait (390×844) must not
  scroll; landscape (844×390) must not scroll either — the dial gets its own column.

Mock (all variants): game "Friday Night", round 3, players Alice 42 / Bob 37 / Cy 28,
custom-delta ON, sheet open over the dimmed game screen (Alice). Dial geometry, tick
ring (21 ticks, 270° sweep), direction seg, and `--dial-track` are reused verbatim from
the approved `custom-delta/02-dial.html`. Landscape rendering uses the established
viewport mechanism (`@media (orientation: landscape)` + `.phone` 100vw/100vh) — same as
`02-dial.html` / `01-slim-sheet.html`; no new mechanism invented.

Shared decisions across all three variants:

- **Quick-picks stay in custom-delta games.** Today a custom-delta game empties the
  quick-pick row; here +1/+5/+10/−5 remain next to the dial (they are the fewest-click
  path for common values; the dial is the catch-all). ⚠️ Deviates from today's behavior —
  flag for review.
- **"More options" disclosure** — a flat dashed-ghost full-width row (48px, muted,
  caret ▾, `aria-expanded`) revealing the existing dashed Undo / Edit Score ghosts.
  Styling derived from the corrections convention (D-18); no new token values.
- **Clamp semantics (D-26).** A subtract that would go below 0 now CLAMPS at the
  player's total (commits 0) and shows the standard clamp cue — rather than rejecting
  the whole delta (02-dial's behavior). Represented in 01 (via Apply) and 03 (via
  release). ⚠️ Behavior change vs the D-27 implementation — flag for review.
- Sign legibility: signed glyph + color on every readout (accent +, danger −), never
  color alone. All touch targets ≥48px; ≥12px clear space below every shadowed element.

## 01 — flat sheet (conservative)

**Question:** "How little can we change the approved sheet while killing the chip tap,
the corrections bulk, and landscape scroll?"

**Changes vs the approved sheet:**

1. custom-delta ON → direction seg + dial render automatically under the chips
   (no "+/−" chip, no toggle state to track).
2. Undo / Edit Score live behind a collapsed "More options" row.
3. Portrait sheet is one fixed-height stack — never scrolls. Landscape is a
   two-column sheet (CSS grid on the docked card): left = head/score/chips/More/cue,
   right = seg + 180px dial + Apply/Cancel. The dial is never pushed below the fold.

**Fit (measured):** portrait sheet 666px tall (top edge at y=164, bottom 10px) — 210px
dial, Done in the head, score at `--text-3xl`; More-options expanded (666→~726px) still
fits. Landscape sheet 312px in a 316px region (top 64, bottom 10), 180px dial, chips at
48px. Check: `01 portrait` sheet top 164 ≥ 0; expanded state `scrolls:false`.

**Clicks to score:** tap row → tap chip (1) or drag dial → Apply (2). Cancel/Done close.

**Trade-offs:** most faithful to the approved sheet, but keeps the modal and the
Apply tap; the sheet is tall in portrait (starts at ~20% height).

## 02 — instrument dock (aggressive)

**Question:** "What if landscape scoring never needed a modal at all?"

**Changes:** landscape gets a permanent right-hand scoring dock (344px, top 64 →
bottom 10): selected player avatar+name+total, ⋯ button, quick chips (2×2), direction
seg, 180px dial, Apply. Tapping a player card SELECTS it (accent ring via box-shadow
spread layers + ✓ blob badge, D-25 selection language) and the dock readout updates —
scoring never opens a modal in landscape. The grid keeps its place (2-column, right
padding reserves the dock lane — cards end at x≈477, dock starts at x≈490). A ⋯
button opens a collapsed corrections card (Undo / Edit score) over the scrim — hidden
by default. Portrait keeps 01's flat sheet verbatim (portrait is declared fine).

**Fit (measured):** dock 312px content in a 316px region; dial column 180px + 18px cue
line; control column 216px (chips 104 + seg 48 + Apply 48 + gaps). No scroll, no modal.

**Clicks to score (landscape):** tap card (select, 1) → tap chip (2) or drag → Apply (3).
Steady-state scoring for one player: chip/dial taps only — zero navigation.

**Trade-offs:** fastest landscape flow and the board stays visible while scoring, but
it's a real layout paradigm shift (a permanent dock = new landscape IA), the dock eats
~40% of landscape width (grid gets 2 narrow columns), and portrait/landscape are now
two different interaction models to learn.

## 03 — release-to-score (interaction-minimal)

**Question:** "Can we get to 2 actions (tap row → drag → release) without losing safety
(clamp + toast Undo)?"

**Changes:** layout identical to 01 (auto-shown dial, collapsed More options, two-column
landscape, dial in its own column) BUT no Apply/Cancel: releasing the dial — or a quick
tap on the ring — commits immediately. A bold accent "Release to score" hint sits under
the dial (replaces the muted drag hint). Commit raises a toast: "Added +12 to Alice ·
Undo" (sticker card, top-center, auto-dismiss 5s; inline Undo reverts silently). A
clamped subtract commits 0 + the standard clamp cue instead of a toast. Direction seg
stays. Hash `#committed` shows the post-release state.

**Fit (measured):** portrait sheet 598px (top 232) — shorter than 01 (no actions row).
Landscape 312px in a 316px region; dial 180px + hint visible in the right column.

**Clicks to score:** tap row → drag → release (2 actions, 0 extra taps). Quick chips
still one tap.

**Trade-offs:** fewest actions, but commit-on-release removes the "preview then
confirm" beat — a stray drag scores immediately (mitigated only by toast Undo, which
is one tap AFTER the fact). Ring-tap-to-commit can surprise. Safety depends on the
toast being noticed; clamp cue covers the destructive direction.

## Check results (`check-layout.mjs`, playwright via app/node_modules)

Run: `cd app && node ../docs/design/explore/scoring-flow/check-layout.mjs`

**39/39 assertions PASS** (all three variants × portrait 390×844 + landscape 844×390):

- No vertical overflow anywhere (sheet/dock `scrollHeight ≤ clientHeight + 1px`; phone
  frame never scrolls) — the headline constraint.
- No horizontal overflow; every visible control ≥48px tall / ≥44px wide (chips, seg
  buttons, Apply, More options, Done, dial hit areas, ⋯, toast Undo).
- 01/03 landscape: dial bounding box in a separate column from the chips
  (dial.left 623 ≥ chips.right 594), 180px dial.
- 02 landscape: no modal (sheet hidden), dock visible alongside the grid without
  overlap (cards.r 477 ≤ dock.l 490), dial fully inside the viewport, card tap selects
  (ring + ✓ badge, dock readout updates), ⋯ opens collapsed corrections.
- Behavior: 01 clamp-on-Apply → 0 + cue (D-26); 03 release commits + toast + toast Undo
  reverts + clamp-on-release (no toast); 01 More-options-expanded still fits.

PNGs in `shots/` (portrait + landscape per variant, plus 03 committed state).

## Proposed values (not yet in DESIGN.md)

No new token VALUES are proposed — everything derives from v1.8 tokens. New component
conventions, pending review:

- **"More options" disclosure row** (01/03): flat dashed-ghost full-width row, 48px,
  muted `--text-sm` bold + caret, `aria-expanded`; reveals the D-18 corrections ghosts.
- **Commit toast** (03): sticker card (`--radius-md`, `--shadow-1`, −0.5° tilt) with
  signed/colored message + dashed-ghost Undo; top-center over the scrim, 5s auto-dismiss.
- **Release-to-score hint**: `--dial-hint` restyled bold accent (vs muted regular).
- **⋯ dock button** (02): 48px dashed-ghost square, same family as corrections ghosts.

## Feedback

<!-- feedback goes here BEFORE the next iteration (date + feedback + what changed) -->
- 2026-12-24 — User reviewed all three variants: **chose 01 (flat sheet) for implementation** ("solves all of the problems I had"); **03 release-to-score rejected** — "tricky to use" (commit-on-release). 02 instrument dock not selected; kept in the gallery as an explored alternative. The two flagged deviations (quick-picks beside the dial in custom-delta games; clamp commits the clamped amount + cue instead of rejecting the whole delta) shipped inside approved 01 → adopted as spec (D-28); called out in the adoption hand-off so either can be reverted independently.
