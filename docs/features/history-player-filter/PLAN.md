# History player filter

## Why
The per-game history screen (`#/game/:id/history`) is one long list with no
way to narrow it down; its display order is newest-first (descending seq — a
post-approval user decision that supersedes the original chronological
oldest-first design). Users want to see the scoring changes for
an individual player (and that player's running totals) without scrolling past
every other player's events. A later follow-up adds "Round" as a second
filterable dimension, so the filter UI must pre-place a spot for it.

## What
Add modal-first player filtering to the history timeline:

- **Filter pill + active-count badge** in the history header (badge hidden at
  0; count folded into the pill's accessible label).
- **Filter sheet** (D-18 adjustment-sheet mechanics) opened by the pill: a
  labeled group of multi-select **player filter-chips** (quick-pick states +
  26px initials blob), a reserved **"Round — soon"** placeholder group, and
  draft semantics — chips edit a draft; **Apply** commits + closes, **Clear**
  resets the draft (sheet stays open), scrim-tap cancels. Escape closes and
  focus is managed (trap in, restore out).
- **Active-filter strip** (pinned, visible only when ≥1 filter is committed):
  one **removable chip** per selected player (✕ in place of ✓; whole chip is
  the tap target; tapping removes that player immediately, no confirmation), a
  dashed **Clear ✕** ghost, and a plural-aware **result-hint row**
  ("N players · M events"). The strip hides when the last player is removed.
- **Timeline** filters client-side by the committed player set; per-player
  running totals are preserved from the full replay (never recomputed over the
  filtered subset). The timeline displays **newest-first** (descending seq —
  display-only reversal; each card keeps its chronological running total).
  Crayon dots precede player names; "total N" uses tabular-nums.

Default (no selection) = full timeline, strip hidden, badge hidden — the
current behavior is unchanged.

## Design reference
- Approved: `design/04-combined.html` (canonical — the user-approved Option 2
  consolidation).
- Must conform to `docs/design/DESIGN.md` v1.5 (D-22, "History player filter"
  conventions). Chip-group rows use `--space-3` (12px) gaps.
- Exploration record + review follow-ups:
  `docs/design/explore/history-player-filter/notes.md`.

## Out of scope
- **Round filtering** — follow-up feature; needs a round field on ScoreEvent
  (schema decision not made here). The reserved group is a non-interactive
  placeholder only.
- Cross-game / all-games history view (this is per-game only).
- Filter persistence across sessions/navigation (client state only).
- Any schema change or mutation of the event log — history stays read-only;
  `score_events` is untouched (append-only, D-7).
- Per-player totals summary strip (user declined it for now).

## Acceptance criteria
- [x] Matches the approved prototype in `design/04-combined.html` and conforms
      to `docs/design/DESIGN.md` v1.5 (D-22).
- [x] Default = no filter = full timeline; strip hidden; badge hidden.
- [x] Filter sheet edits a draft: Apply commits + closes, Clear resets the
      draft (sheet stays open), scrim-tap cancels; Escape closes with focus
      restore.
- [x] Committed filter surfaces as an active-only strip of removable chips
      (tap removes, no confirmation) + Clear ghost + plural-aware result-hint
      row; strip hides when the last player is removed.
- [x] Filtering is client-side over the replayed timeline; per-player running
      totals preserved (not recomputed over the subset); event log untouched.
- [x] Timeline displays newest-first (descending seq) — display-only reversal,
      running totals stay chronological (post-approval user decision,
      supersedes oldest-first; notes.md iteration log).
- [x] Reserved "Round — soon" group present and non-interactive.
- [x] Chip-group rows use 12px (`--space-3`) gaps.
- [x] Review follow-ups addressed: badge count announced to assistive tech
      (N1), sheet Escape/focus handling (N2), tabular-nums on totals (N3).
- [x] Unit + e2e tests pass; `npm run check` green.
