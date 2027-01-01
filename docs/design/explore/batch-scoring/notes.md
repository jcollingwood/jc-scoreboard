# batch-scoring — the scoring sheet as a single form

Iteration log for the batch-scoring exploration. Baseline being reworked: the adopted
flat sheet (`docs/features/scoring-flow/design/01-flat-sheet.html`, D-28) with the
custom-delta dial (D-27) and its clamp gate (D-26).

## Feedback log

- 2026-12-26 — User reviewed 01/02/03: **02-composed preferred** — "the most complete
  solution while being the least confusing". Request: instead of fine-tune and chips
  being separate adjustments, **all controls should feed the dial number** — the dial is
  the only thing adjusting the score before applying; every other button/adjustment
  alters the dial number directly. → built **04-unified-dial** (derived from 02).

Product desire driving this topic (user's verbatim flow):

1. Tap a player card → the adjustment sheet opens.
2. Adjust the dial to the desired score.
3. Optionally tap a few individual chips to add/remove from the score further.
4. Manual up/down granular adjustments (steps 2–4 in ANY order — flexible across all
   game templates and scoring types, optimized for usability).
5. The sheet represents the TOTAL score change from this session, plus the player's
   resulting score after submitting.
6. A submit button closes the modal, applies the score, and surfaces an indication
   that it was applied (toast?).

The shift vs today: **every action edits a DRAFT — nothing commits until one submit.**
Today each chip tap / dial Apply fires an event immediately; here quick-pick chips,
the dial, and a new fine +/- stepper all accumulate, a composed delta + "42 → 59"
preview updates live, and ONE button commits the whole session and toasts.

Mock (all variants, continuity with scoring-flow/custom-delta): game "Friday Night",
round 3, players Alice 42 / Bob 37 / Cy 28, custom-delta ON, sheet open over Alice.
Dial geometry (270° sweep, 21 ticks, CX/CY/R/TH0/SWEEP), sheet chrome, More-options
disclosure, and the two-column landscape mechanism are reused verbatim from the
adopted 01-flat-sheet. Landscape uses the established viewport mechanism.

Shared decisions across all three variants:

- **Draft model.** Dial = one replaceable action (re-dragging replaces it; a ✕/remove
  clears it). Quick-pick chips = one action per tap (+5 three times = three actions,
  each individually removable). Stepper = one replaceable "Fine ±N" action (±1 per tap).
- **Composed display (required).** Signed delta badge (accent +, danger −, glyph+color,
  never color alone) + "42 → 59" preview, live. At zero: muted, submit disabled.
- **Clamp (D-26 gate).** A draft that would take the player below 0 shows the clamp cue
  IN-SHEET (preview reads "42 → 0") and submit commits the clamped amount. The cue lives
  in the sheet because submit closes it.
- **Submit.** One primary sticker button, label = signed composed delta ("Apply +17");
  fill follows the sign (accent +, danger −) — proposal. On submit: sheet exits, grid
  score updates, toast raises.
- **Toast (NEW component — proposal).** Reuses the 03-release-to-score toast position
  (top, under the header) and sticker styling, message "✓ +17 applied to Alice · Undo"
  with an inline Undo that reverts the commit; auto-dismiss 5s (matches 03's precedent).
- **Fine stepper (NEW component — proposal).** − / + row, ±1 per tap, ≥48px targets,
  tabular signed readout. No long-press repeat (noted as a possible enhancement).
- **More options** disclosure stays (Undo / Edit Score). Edit Score remains an immediate
  absolute correction, independent of the draft — corrections and drafts don't mix.
- Sign legibility: signed glyph + color on every readout. All touch targets ≥48px;
  ≥12px clear space below every shadowed element. No sheet/phone scrolling at
  390×844 or 844×390 (01's tally region is the one flagged exception, below).

## 01 — tally receipt (itemized)

**Question:** "Should every action be visible and individually removable before
committing?" The sheet's hero is a receipt-style tally: one row per draft action
("Dial +12", "+5", "Fine −3") with a quiet ✕ per row, above the composed band + submit.
Leans toward an ITEMIZED event model (each row could become its own history event).

**Proposed deviations (flagged):**
- Portrait dial 210 → 180px to make room for the tally (D-28 says 210 portrait).
- The tally region caps at 3 visible rows (168px) and scrolls INTERNALLY beyond that —
  the sheet itself never scrolls (D-28's headline holds at sheet level; the inner list
  region is the only scrolling surface, only when >3 actions).

## 02 — composed result first (compact)

**Question:** "Can we stay compact and result-focused without an itemized list?"
No list. Hero = the composed result ("42 → **59**", big tabular), with the draft's
actions summarized as a strip of REMOVABLE mini chips (D-22 removable-chip precedent:
whole chip is the tap target, ✕ glyph). Leans toward a SINGLE composed event per submit
(history shows one "+17" entry, not four). Dial stays 210px portrait — the compact
representation buys the room back.

## 03 — absolute dial (interpretation variant)

**Question:** "Is the dial a delta amount (current convention) or an absolute target —
which matches 'adjust the dial to the desired score'?" The dial sets the RESULTING SCORE
directly (tick ring = absolute 0–100 target, no direction segment, center readout = the
target); chips and stepper add fine deltas on top; the composed band shows the resulting
delta. If the user's mental model is "dial Alice to 59", this is the fewest-step
expression of it.

## 04 — unified dial (follow-up to 02, user feedback 2026-12-26)

**Question:** "What if the dial NUMBER is the only draft — every other control feeds it?"
User's ask: instead of fine-tune/chips being separate adjustments, all controls alter the
ONE dial number directly; the dial is the only thing adjusting the score before Apply.

**Model (the only structural change vs 02):**
- One signed value `val` (−100…+100) is the whole session. No action list, no strip.
- Dial drag sets the MAGNITUDE (0–100) in the current direction; sign = direction segment.
- Quick picks (+1/+5/+10/−5) and the fine stepper (±1) nudge `val`, capped at ±100
  (the ring's ceiling — see open question 7).
- Direction segment: tapping one side flips the number's sign (tapping the active side is a
  no-op); after chip/stepper input the segment follows the number's sign. It doubles as a
  sign indicator (see open question 6).
- The stepper readout mirrors the dial number (the stepper has no state of its own).
- **↺ Reset** (NEW — dashed ghost button, disabled at 0) clears the number back to zero.
  It replaces "remove an action": the dial number IS the draft, so deleting = resetting.
- Hero / badge / submit label / clamp cue / toast / Undo: unchanged from 02 — all derive
  from `val`. D-26 floor clamp at submit unchanged.
- Landscape: the third column (action strip) is gone → two-column dock (controls | dial),
  600px sheet. Portrait keeps the 210px dial.

**Leans toward:** a SINGLE composed event per submit (same as 02) — with no itemization
there is nothing to itemize; history shows one entry per session.

**Bug fixed while building 04:** the dial-drag path in 01/02/04 only called `render()`,
so the handle/readout froze during a drag (the value DID register — badge/submit updated —
but the dial display didn't). The canonical baseline (01-flat-sheet) is unaffected — its
drag handler calls `renderDial()` directly. Fixed in all three variants + regression
assertions added to the harness (dial readout checked after every drag).

## 05 — revolve dial (follow-up to 04, user feedback 2026-12-26)

**Question:** "Can a fully-revolvable 360° odometer dial replace the arc + direction
controls?" User's ask: dial fully revolvable; reversing the spin triggers negative (so
the add/subtract buttons can go); smaller per-revolution max (~20) for finer control;
continue spinning around to stack the next 20.

**Model (structural changes vs 04):**
- The dial is a FULL CIRCLE: 20 ticks (1 tick = 1 point), majors every 5. No numeric
  labels on the ring — the center number is the source of truth.
- Drag is RELATIVE: the spin delta feeds the number; start position is irrelevant; a tap
  without movement changes nothing. CW = positive, CCW = negative — the sign comes from
  the spin direction, so no direction segment is needed.
- `PER_TURN = 20` points per revolution — a CONFIGURABLE constant (user confirmed 20,
  wants it exposed later). Draft is **UNBOUNDED** — no session cap (user decision
  2026-12-26, plan D5; resolves open question 10); the only gate is the D-26
  below-zero clamp on COMMIT.
- Odometer accumulation: keep revolving past 12 o'clock and the value keeps growing
  (+20 = one full lap → the progress ring completes a full circle).
- Progress arc shows the within-lap position (clockwise from 12 o'clock when positive,
  counter-clockwise when negative); completed laps render as a full ring.
- NO lap counter — the user explicitly said users don't know or care about laps; the
  center number is the source of truth. Sub-caption: "spin to score" only at 0 (the
  "20 per turn" variant was removed at user review — self-evident).
- Float accumulator + integer snap: sub-tick movements stack; the value snaps to whole
  points (= whole ticks).

**Removed from 04 (proposals — vetoable):**
- Direction segment (+ Add / − Subtract) — replaced by spin direction.
- ↺ reset moved into the chip row as `.chip.ghost` (dashed, disabled at 0).
- "20 per turn" caption — removed at user review (self-evident); the dial sub-caption
  now shows "spin to score" only while the number is 0.

**Kept (user review, 2026-12-26):** the ±1 fine stepper — "a static +/- incrementer for
the final adjustments … will complete what we want for this design" — feeds the same
number, its readout mirrors the dial; plus quick-pick chips (+1/+5/+10/−5), hero/badge
composed display, D-26 clamp cue, toast + Undo, More options, 210px portrait dial.
Landscape: two-column dock (controls | dial), 6-row grid (segment row gone; stepper kept).

**Leans toward:** a SINGLE composed event per submit (same as 02/04).

## OPEN QUESTIONS (for the user — decide before adoption)

1. **Event model:** one composed event per submit (history shows "+17") vs itemized
   events (history shows the dial/chip/fine breakdown)? 01 leans itemized, 02/03 lean
   single. Affects history grouping, Undo semantics (undo the whole batch vs last row),
   and the "Undo" button in corrections.
2. **Dial semantics:** delta amount (today's convention, 01/02) vs absolute target
   (03)? The user's step 2 wording ("adjust the dial to the desired score") is ambiguous.
3. **Toast wording/duration:** "✓ +17 applied to Alice · Undo", 5s auto-dismiss —
   copy and timing OK? Should the toast also offer "View history"?
4. **Discard semantics:** Done / scrim-tap currently cancel the draft silently. Worth a
   confirm ("discard 3 changes?") when the draft is non-empty? Prototypes cancel silently
   (baseline convention).
5. **Stepper step size:** ±1 per tap only, or also a long-press repeat / ±5 variant for
   coarse games?
6. **Direction segment (04):** keep it as "sign-flipper + indicator" (the proposal), or
   drop it entirely now that the number carries the sign? Without it, a negative drag is
   only reachable after a chip/stepper has made the number negative — awkward, but one
   fewer control to explain.
7. **±100 cap (04):** chips/stepper/dial all cap at the ring's ceiling, so one session
   can't move a score more than 100 — whereas 01/02 could stack a +100 dial action with
   chips beyond 100. Cap at 100 (proposal: keeps the dial an honest representation), or
   allow exceeding it (dial handle pins at 100, number keeps counting)?
8. ~~Stepper removal (05)~~ — **RESOLVED at user review (2026-12-26):** the ±1 stepper
   stays ("a static +/- incrementer for the final adjustments … will complete what we
   want for this design").
9. **PER_TURN default (05):** RESOLVED 2026-12-26 — 20 confirmed ("yes 20 is good");
   code constant now, per-game setting wiring later (separate feature).
10. **±100 cap (05):** RESOLVED 2026-12-26 — **UNBOUNDED** (user decision, plan D5).
    `MAX_ABS` removed from the prototype + harness; big spins keep their full amount;
    the D-26 below-zero floor on commit is unchanged.

## Verification

`check-layout.mjs` (run `cd app && node ../docs/design/explore/batch-scoring/check-layout.mjs`;
writes PNGs to `shots/`): **110/110 assertions pass** across all five variants — no sheet/
phone scrolling at 390×844 and 844×390, all controls ≥48h/≥44w, no horizontal overflow,
no page errors, the full batch flow scripted end-to-end (chip + stepper + dial accumulate →
composed badge/preview/submit label update → removable actions → submit closes the sheet,
updates the grid, raises the toast → toast Undo reverts), the D-26 clamp scenario (cue +
"42 → 0" + clamped commit), landscape dial-in-separate-column, 03's absolute-dial semantics
(target 20 + chip +5 + fine +1 → "42 → 26"), 04's unified-dial flow (chips feed +20,
stepper ±1, direction flip, drag, invert, reset, ±100 cap), 05's revolve-dial flow
(540° spin → +30 odometer accumulation, CCW crossing zero into danger styling, handle
geometry at ±5, full-lap ring render, unbounded spins both directions (D5 decision —
the ±100 cap was removed 2026-12-26), ±1 stepper feed,
reset), and the #draft/#toast hooks.
Screenshots in `shots/` (portrait draft state, landscape, per variant) — review aid only,
not adopted.

## Proposal status

Nothing here is adopted language. New/proposed values (for DESIGN.md only if adopted):
toast component (position/message/Undo), fine stepper, composed delta badge + preview
band, submit-fill-follows-sign, removable mini-chip action strip (02/03 — extends the
D-22 removable-chip pattern to score actions), 01's capped tally region + 180px dial.
04 adds: ↺ reset button (dashed ghost, disabled-at-zero pattern), direction segment as
sign-flipper + indicator, ±100 input cap, two-column landscape dock (strip column removed).
05 adds: full-360° relative-spin dial (spin direction = sign; float accumulator + 1-point
snap), `PER_TURN` constant (draft unbounded per D5), `.dial-sub` idle hint inside the dial ("spin to
score" at 0 only), `.chip.ghost` reset variant, 6-row landscape dock.