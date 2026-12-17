# Tasks — history-player-filter

Work top-down. A task is DONE only when its verify command passes.
Spec: `design/04-combined.html` + `docs/design/DESIGN.md` v1.5 (D-22).
Do not commit; leave changes for user review.

- [x] 1. Domain: pure helper filtering `TimelineEntry[]` by a selected-player
      id set — preserves each entry's `totalAfter` (no recomputation), unknown
      ids ignored, empty selection = all entries. Unit tests FIRST (vitest),
      then the helper.
  Verify: cd app && npx vitest run
- [x] 2. Filter pill + sheet wiring: HistoryScreen header gains the Filter
      pill + active-count badge (count in the accessible label); new filter
      sheet follows the GameScreen adjustment-sheet pattern (scrim,
      slide-in `.open`, focus-in, Escape closes, focus trap/restore); player
      chips per DESIGN.md v1.5 (26px initials blob + name + ✓, quick-pick
      states, 12px group gaps); reserved non-interactive "Round — soon"
      group; draft/Apply/Clear + scrim-cancel; in-sheet result hint;
      committed set filters the timeline. Extend e2e (history.spec.ts):
      default unchanged, sheet open → select → Apply → filtered timeline +
      badge.
  Verify: cd app && npx playwright test e2e/history.spec.ts
- [x] 3. Active-filter strip: pinned strip between header and timeline,
      visible only when ≥1 committed — removable chips (✕ glyph, whole chip
      the tap target, tap removes immediately), dashed Clear ✕ ghost,
      plural-aware "N players · M events" hint row; hides when the last
      player is removed. Extend e2e: strip appears/removal updates
      timeline+badge/clear-all restores.
  Verify: cd app && npx playwright test e2e/history.spec.ts
- [x] 4. Conformance polish per DESIGN.md v1.5 + review follow-ups: crayon
      dot before each player name on event cards (decorative; legacy players
      without `color` fall back like GameScreen does), tabular-nums on
      "total N", filtered-empty message (selection with no events, e.g. a
      player never scored — not a blank list), strip aria-labels per spec.
  Verify: cd app && npx playwright test e2e/history.spec.ts
- [x] 5. Full gate + visual conformance pass against design/04-combined.html
      (states: default, sheet open, filtered; phone-portrait).
  Verify: cd app && npm run check — green 2026-12-16 (typecheck + lint + 75 unit
  + 71 e2e, exit 0), re-verified after review fixes. Visual conformance judged
  from code/CSS (reviewer) — final eyeball = user in-app review.

## Session log

<!-- Subagent tool `feature: "docs/features/history-player-filter"` appends result blocks here. -->

### 2026-12-16 — implementation finalized (orchestrator summary)

- Tasks 1-5 complete. Coder subagent implemented the feature (historyFilter.ts
  + tests, HistoryScreen pill/sheet/strip, index.css, history.spec.ts e2e) but
  hit its turn cap during the task-5 visual pass; orchestrator verified the
  gate independently: typecheck + lint + 75 unit + 71 e2e, exit 0.
- Reviewer pass: APPROVE, 0 blocking, 6 non-blocking. Fixed inline: duplicate
  `.sheet-title` CSS rule removed (index.css); `key={gameId}` added to
  HistoryScreen in App.tsx (stale filter state on direct game-id change).
  Gate re-verified green after both fixes.
- Deferred (non-blocking): aria-expanded timing nit during slide-out; focus-trap
  close-window edge (same shape as GameScreen's established sheet pattern);
  strip chips dropping committed ids absent from the roster (unreachable in
  normal flow — revisit with Round); final visual eyeball is the user's.
- Coder's throwaway app/visual-check.tmp.mjs deleted (was failing lint).
- Nothing committed; all changes left for user review.

### 2026-12-16 — post-approval refinements (ordering + clearance)

- User asked for two tweaks after the feature was committed (01df7fc): newest-
  first timeline ordering, and extra clearance below the Filter pill (no-filter
  state — its shadow touched the first card).
- Ordering: display-only reversal — HistoryScreen `displayEntries` (copy +
  reverse); replay()/historyFilter.ts/totalAfter untouched; e2e assertions
  correctly inverted (reviewer-verified not weakened; history e2e 15/15 pass);
  prototype ×2 + check-layout.mjs updated (100/100 + 26/26 PASS); PLAN.md +
  notes.md updated. "Newest" = descending seq; running totals stay chronological.
- Clearance: `.title-row + .list { margin-top: var(--space-5); }` (no-filter
  state only) — measured gap 3.2px → 19.2px (D-14 ≥12px; pill position
  unchanged). Throwaway measurement spec deleted; no artifacts remain.
- Full gate green (typecheck + lint + 75 unit + 71 e2e, exit 0); reviewer
  APPROVE (0 blocking; 1 pre-existing non-blocking note re: the ADOPTED marker
  line in the feature design copy). Nothing committed — left for user review.
