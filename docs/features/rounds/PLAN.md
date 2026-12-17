# rounds — Rounds as a scoring dimension + history filter

## Why

Multi-round games (tournaments, series, "best of N") need round structure:
know which round a score was recorded in, advance rounds without resetting
scores, and review/filter the history by round. The history player filter
(D-22) pre-placed a reserved "Round — soon" filter group for exactly this
follow-up, and D-22 deferred "Round filtering — needs a round field on
ScoreEvent". This feature delivers that follow-up.

## What

- **Data model** (D-23, D-16 precedent — no Dexie version bump):
  - `score_events.round?: number` — stamped at append with the active
    round; the append-only contract is untouched (add/read only).
  - `games.current_round?: number` — mutable label on the games row,
    defaults to 1. Not an event (a round is a record-time label, not a
    score change — D-15 reasoning).
  - Legacy rows (missing `round` / `current_round`) resolve to round 1.
- **Game screen** (canonical prototype: design/02-in-header.html):
  - Compact round chip ("R3 ▾") in the slim header opens the **game
    lifecycle sheet**: round rows jump to ANY round (backward allowed, no
    confirmation), "Start next round →" advances, "End game" keeps the
    app's two-step finish confirmation inside the sheet.
  - All scoring appends (add via quick-pick/sheet, undo, correct) stamp the
    active round; scores accumulate across rounds (no reset).
  - **Back-recording** (active < latest): dashed-ghost chip + slim hint
    line under the bar.
  - **Finished**: chip swaps for a quiet "Finished" tag, lifecycle sheet
    unreachable, scoring locked (locked cue on card tap).
- **History screen** (canonical prototype: design/03-history-grouped.html):
  - Timeline **grouped by round**: newest-first groups, events newest-first
    within a group, sticker headers "Round N · M events"; groups with no
    visible events are omitted. Cross-round undos show a "(Round N)" note.
  - The reserved filter group goes **live**: multi-select round chips
    ("R1/R2/R3", quick-pick states) AND-ed with the player filter; round
    chips join the removable active-filter strip; result hint becomes
    dimension-aware ("1 player · 1 round · 3 events").
- **Semantics**: undo/correct stamp the round they are recorded in (a
  Round-1 undo performed during Round 2 lands in Round 2). Mis-stamped
  events are never re-tagged (append-only); the fix path is jumping back to
  the correct round and recording corrections there.

## Design reference

- Approved: design/02-in-header.html (canonical — game screen + lifecycle
  sheet, incl. #confirm/#past/#finished states)
- Approved: design/03-history-grouped.html (canonical — grouped history +
  live round filter group)
- Must conform to docs/design/DESIGN.md v1.6 ("Rounds (D-23)" conventions).
- Rejected variants (round strip below header; flat history + per-card
  tags) remain in docs/design/explore/rounds/ as references.

## Out of scope

- Per-round summaries / "who won round N" views (future hook).
- Named rounds (integers only).
- Sticky round headers in history.
- A "Use rounds?" toggle — rounds are always on (unused games stay on
  Round 1; history shows round chrome only once ≥2 rounds exist).
- Home-screen delete flow — untouched, keeps its own confirmation.
- Re-tagging existing events between rounds (append-only).
- Read-only lifecycle sheet after finish.
- Filter persistence across sessions (D-22 deferral, unchanged).

## Acceptance criteria

- [ ] Every scoring event (add/undo/correct) is stamped with the active
      round; events and games lacking a round display/filter as round 1.
- [ ] Game header shows the round chip; the lifecycle sheet jumps to any
      round ≤ latest with no confirmation; "Start next round" advances;
      totals accumulate across rounds (no reset).
- [ ] "End game" in the lifecycle sheet requires the two-step confirm
      (message + Confirm/Cancel; Cancel returns; closing the sheet resets);
      finished games show the "Finished" tag in the chip slot and lock
      scoring.
- [ ] Back-recording (active round < latest) shows the dashed-ghost chip +
      the hint line; returning to the latest round clears both.
- [ ] History groups events by round: newest-first groups, events
      newest-first within a group, "Round N · M events" headers; groups
      with no visible events are omitted under any filter combination.
- [ ] The Round filter group is live: multi-select round chips AND-ed with
      the player filter, removable strip chips for both dimensions,
      dimension-aware result hint; default (no selection) = full timeline.
- [ ] No Dexie version bump; score_events stays append-only (no
      update/delete code paths added anywhere).
- [ ] Matches the approved prototypes in design/ and conforms to
      DESIGN.md v1.6.
- [ ] `npm run check` passes (typecheck + lint + unit + e2e).