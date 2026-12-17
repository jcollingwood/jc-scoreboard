# Rounds — design exploration

**Topic:** how rounds (always-on scoring rounds, backward jump via picker,
"Next round" forward motion, cross-round undos) enter the game screen and
the history screen, per `docs/design/DESIGN.md` v1.5 "Crayon Box".

**Decided context (implement exactly as specified):** rounds are ALWAYS ON
(no toggle); every game starts at Round 1; the round control is always
visible on the game screen; history shows round chrome only for games with
≥2 rounds (this mock has 3, so always shown). Every scoring event is
stamped with the active round; users jump BACKWARD to any past round via a
picker sheet and forward via "Next round" — no confirmations anywhere.
Undos/corrections stamp into the round they are recorded in (the mock has
one cross-round undo). Target: phone portrait 390×844.

## Variants

| File | Direction | Question it answers |
|---|---|---|
| `01-strip-below-header.html` | A — dedicated slim round **strip** between the slim header (D-18) and the player grid | Does a persistent round strip read as first-class chrome without crowding the grid? How do we signal **back-recording** (scoring into a past round)? |
| `02-in-header.html` | B — compact round chip ("R3 ▾") folded **into** the slim header bar | Can the round control live in the existing 56px bar without sacrificing legibility? (Finding: it crowds — see Open questions.) Forward motion moves into the picker sheet ("Start next round →"). |
| `03-history-grouped.html` | A (**recommended**) — history timeline **grouped by round**, newest-first groups, sticker round headers; filter sheet's reserved "Round — soon" group goes LIVE (multi-select R1/R2/R3, AND-ed with players) | Does round grouping make multi-round games easier to scan than per-card tags? |
| `04-history-flat-tags.html` | B — today's **flat** newest-first timeline, each card carries a read-only round mini-chip ("R2"); same live Round filter group; NO group headers | The A/B against 03: is grouping overhead worth it vs. per-card scanning cost? |

Game screens 01/02 share the same mock state (mid-round-3 totals). History
screens 03/04 share the same mock data and filter machinery — the ONLY
difference is grouped vs. flat timeline, so the user's judgment is a clean
A/B.

### Review hooks

Same `?param` / `#hash` pattern as `history-player-filter/04-combined.html`.
Screenshots live in `shots/` (one PNG per hook state).

| File | Hook | State |
|---|---|---|
| 01 | *(default)* | Round 3 active; strip + grid |
| 01 | `#open` | Round picker sheet over the scrim (rows "Round 1", "Round 2", "Round 3 — current") |
| 01 | `#past` | Back-recording: strip chip "Round 2" in the past treatment + hint line |
| 02 | *(default)* | Header: back · name · "R3 ▾" · History (End Game moved into the sheet) |
| 02 | `#open` | Game lifecycle sheet: round rows + "Start next round →" + "End game" |
| 02 | `#confirm` | End-game confirm step: message + "Confirm end" + "Cancel" (two-step, as in the app) |
| 02 | `#past` | Back-recording Round 2: dashed-ghost chip + slim hint line (ported from 01) |
| 02 | `#finished` | Game ended: quiet "Finished" tag in the chip's slot, scoring locked |
| 03 | *(default)* | All rounds, 3 round groups, no strip |
| 03 | `#open` | Filter sheet, Players + LIVE Round groups |
| 03 | `?f=dev` | Player filter — Dev has no Round-2 events, so the Round 2 group is **omitted entirely** |
| 03 | `?r=2` | Round filter — only Round 2's 4 events, under its header |
| 04 | *(default)* | Flat 14-event timeline, per-card round tags |
| 04 | `#open` | Filter sheet (same as 03) |
| 04 | `?f=dev` | Dev's 2 events (R3, R1) |
| 04 | `?r=2` | Round 2's 4 events (R2 tags) |

03/04 filters AND across dimensions (`?f=dev&r=3` works in both).

## Mock data (mandated — use exactly)

Game "Game Night"; players Alice (red), Bob (blue), Cara (green), Dev
(purple). 14 events, listed chronologically (display order is each
screen's business):

- Round 1: Alice +10, Bob +5, Cara −5, Alice +5, Dev +10, Bob +5
- Round 2: Cara +10, undo (of Bob's Round-1 +5) −5, Alice +5, Cara +5
- Round 3: Alice +5, Dev +5, Cara −5 (kind: correct), Bob +5
- Running totals at end: Alice 25 (leader), Bob 10, Cara 5, Dev 15.

Implementation choices for the parts the brief left open:

- **Timestamps** (my choice, 6–9 PM range, `04-combined.html` time format):
  R1: 6:08 / 6:14 / 6:21 / 6:27 / 6:33 / 6:39 PM · R2: 7:02 / 7:10 / 7:18 /
  7:26 PM · R3: 8:12 / 8:24 / 8:37 / 8:51 PM.
- **Kinds:** the brief pins kind "undo" for the Round-2 Bob −5 and kind
  "correct" for Cara's Round-3 −5. Cara's Round-1 −5 is unspecified — I
  used kind "correct" (it reads as a corrected mis-score). Everything else
  is kind "add".
- **Cross-round undo:** the Round-2 Bob −5 carries a quiet muted note
  "(Round 1)" on its history card — the undo is stamped into the round it
  was recorded in (Round 2), with a pointer to the round it corrects.
- **Cara's running total** dips to −5 after her Round-1 correction under
  the uniform replay sum (the app floors scores at 0 during live scoring,
  but the mandated data is used verbatim here).

## Proposed new tokens / components

Values not yet in DESIGN.md — proposals for adoption review (per
explore/README, these get added to DESIGN.md only on approval):

1. **Round strip** (01): slim pinned row between header and grid; padding
   `8px 12px 12px` (the 12px bottom keeps ≥12px sticker-shadow clear space
   above the first card — total clearance to the grid's first card is 20px).
   Controls: chip left, "Next round →" right, `space-between`.
2. **Round chip with caret** (01 "Round 3 ▾" / 02 "R3 ▾"): surface fill,
   ink border, `--radius-md`, `--shadow-1`, display-font bold, caret at
   `--text-sm`. 01 uses the card-scale treatment (2.5px border,
   `--text-md`); 02 matches the header pills (2px border, `2px 3px 0`
   shadow, `--text-sm`) with `min-width: 48px` so the compact label still
   meets the tap target.
3. **Next-round button**: primary treatment — `--color-accent` fill, white
   text, 2.5px ink border, `--radius-md`, `--shadow-1`, ≥48px. In 01 it is
   a strip button; in 02 the same styling becomes a full-width primary
   button at the bottom of the picker sheet ("Start next round →"),
   because direction B has no strip button.
4. **Round picker sheet rows**: ≥48px (used 56px), `--radius-md`, 2.5px ink
   border, `--shadow-1`, 12px row gaps (shadowed rows). Selected row =
   `--color-accent` fill + white text + ✓ (quick-pick selected language)
   AND the label gains "— current" — state never rides on color alone.
   Sheet carries a muted hint: "Scores are recorded in the round you pick —
   tap to jump, no confirmation."
5. **Round group header label** (03): compact sticker label — surface fill,
   2.5px ink border, `--radius-sm`, `--shadow-1`, display-font `--text-sm`
   bold, `−1.5°` tilt (matches the game-name tilt language), padding
   `5px 12px`, `tabular-nums`, format "Round N · M events" (plural-aware).
   12px below it before the first card (shadow clear space); 24px between
   groups.
6. **Round filter chips** (03/04 sheet): quick-pick states (D-16/D-21) —
   unselected 2.5px dashed muted ghost; selected solid ink border + accent
   fill + white ✓ + `--shadow-1`. Compact "R1/R2/R3" labels, no initials
   blob (rounds have no player identity), `min-width: 48px`, centered.
7. **Past-round (back-recording) treatment** (01 `#past`) — ONE proposal,
   alternatives below: the round chip drops to the **quiet dashed-ghost
   state** (dashed `--color-text-muted` border + muted text, no shadow —
   the same language as corrections and reserved groups) AND a muted
   `--text-sm` hint line appears 12px below: "Back-recording — new scores
   land in Round N." Rejected alternatives: (a) a small rotated "past"
   sticker tag on the chip — adds clutter to an always-visible control;
   (b) solid muted-grey fill — reads as *disabled*, which it is not;
   (c) a banner under the strip — too heavy for a state that can persist;
   (d) swapping the caret for "↩" — clever but unclear to kids/parents.
8. **Round mini-chip on history cards** (04): the D-21 read-only mini-chip
   family (≥40×32, 2px ink border, `--radius-sm`, display-font `--text-sm`
   bold) in a **neutral** surface-fill + ink-text variant — rounds are not
   signed values, so the "positive = accent fill" rule doesn't apply.
   Proposal: DESIGN.md needs a "neutral mini-chip" note if adopted.
9. **Removable round strip chips** (03/04): selected-state chip styling
   with a full "Round N" label + ✕ (players keep blob + name); Clear ✕
   clears both dimensions at once.
10. **Dimension-aware result hint** (03/04): the strip hint names only the
    active dimensions — "1 player · 3 events", "1 round · 4 events",
    "1 player · 1 round · 2 events". The sheet hint keeps today's format
    ("4 players · 14 events") while nothing is selected.

## Open questions

1. **Header crowding in 02 (finding).** With back · game name · "R3 ▾" ·
   History · End Game in one 56px bar at 390px, the game name ellipsizes to
   a ~70px box ("Game…"). The bar stays 56px and everything else is
   legible, but the name is the casualty. If direction B wins, options:
   shorter action labels, icon-only pills, or dropping the in-bar game
   name entirely (the round chip becomes the bar's focal point).
2. **Round chip label width at scale.** "R12 ▾" fits, but 01's full
   "Round 12 ▾" grows; at some round count should 01 abbreviate, or does
   the strip simply tolerate growth? Related: the picker sheet needs
   scrolling past ~6 rounds (rows are 56px + 12px gaps).
3. **Result-hint wording while a round filter is active.** Current
   proposal is dimension-aware ("1 round · 4 events"); alternative: always
   name both dimensions ("4 players · 1 round · 4 events") for consistency
   with the unfiltered sheet hint.
4. **Past-round treatment** — pick one of the four options above (proposal
   is the dashed ghost + hint line).
5. **"— current" semantics when back-recording.** The picker marks the
   *recording* round "— current" (Round 2 in `#past`) even though Round 3
   exists ahead of it. Should rounds ahead of the active one carry a "·
   latest" marker instead?
6. **01 vs 02 past-state parity.** 02 has no strip, so back-recording in
   direction B would need a different signal (e.g. the in-header chip
   taking the dashed treatment). Not mocked in 02 — only relevant if B is
   chosen.

## Self-check

All 13 hook states were rendered headlessly (`npx playwright screenshot
--viewport-size=390,844`, shots in `shots/`) and verified via a
programmatic layout/behavior harness (94 assertions: no overflow at 390px,
all visible tap targets ≥48×48, hook states, sheet-over-scrim z-order,
≥12px shadow clear space, mini-chip sizes) plus interaction smoke tests
(card tap → adjustment sheet, Next round → Round 4, draft→Apply round
filter). Note: the PNGs were NOT eyeballed in this session (image viewing
unavailable to the reviewing model) — please glance at `shots/` before
reviewing the HTML.

## Iteration log

- 2026-12-17 — Round-1 feedback → changes:
  - **Q2 history: 03 (grouped headers) chosen.** 04 stays as a frozen
    reference. No changes to 03.
  - **Q3 past-round treatment: approved as-is** (01's dashed-ghost chip +
    quiet hint line). Since 02 won Q1, the treatment is PORTED into 02:
    back-recording state gets the dashed chip + a slim hint line under the
    bar (only visible in that state — no everyday cost). New `#past` hook
    on 02. Closes open question 6.
  - **Q1: 02 (in-header) chosen, with a tweak** — move "End Game" OUT of
    the header bar and INTO the round sheet, reframing the sheet as a game
    **lifecycle** modal ("Game"): round rows + "Start next round →" +
    "End game" (quiet danger ghost, ≥12px below the shadowed primary).
    Header becomes back · name · R3 ▾ · History — the crowding finding
    (open question 1) is resolved by the freed slot; game name no longer
    ellipsizes. End Game styling: surface + 2.5px ink border + danger text,
    flat (no shadow) — a real action, clearly below the primary.
  - **Finished-state gap raised by the move:** the old finished tag
    replaced the header's End Game pill; with the pill gone into the sheet,
    the finished indicator swaps into the CHIP's slot (chip → quiet
    "Finished" tag, non-interactive; cards lock with a status line).
    New `#finished` hook. Open question: should the lifecycle sheet remain
    viewable (read-only) after finishing? Not mocked.
  - **Q4 (chip width at scale + hint wording):** picker rows become
    scrollable past ~6 rounds (`max-height: 40vh`) so "R10+" needs no chip
    abbreviation (compact "R3" label already scales); history result hint
    stays dimension-aware ("1 round · 4 events"), per 03's built proposal.
      Closes open questions 2 and 3.
- 2026-12-17 — Finish-confirmation gap caught in review → change:
  the first 02 iteration ended the game INSTANTLY on "End game" tap,
  dropping the app's existing finish confirmation (GameScreen's
  "Finish this game? Scoring will be locked." + Confirm/Cancel).
  Restored INSIDE the lifecycle sheet: tapping "End game" swaps the
  button for a confirm block (message + danger-filled "Confirm end"
  + ghost "Cancel"); Cancel returns to the button, closing the sheet
  (scrim/Escape) resets the confirm state, and the confirm click is the
  only path that finishes the game. New `#confirm` screenshot hook.
  NOTE: the Home screen's DELETE confirmation (finished games only,
  "Delete … and its history?") is a separate flow the rounds feature
  does not touch — it stays exactly as built.