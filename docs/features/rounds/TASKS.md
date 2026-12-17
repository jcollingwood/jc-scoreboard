# Tasks — rounds

Work top-down. A task is DONE only when its verify command passes.

- [ ] 1. Data model: add `round?: number` to `ScoreEvent`/`NewScoreEvent`
       and `current_round?: number` to `Game` (both optional, non-indexed,
       legacy → 1); carry `round` through `buildUndoEvent`/`buildCorrectEvent`
       in domain/events.ts; persist `round` in `ScoreEventsRepository.append`
       and add a games-repo helper to read/set `current_round` (default 1
       when absent). Unit tests cover stamping, legacy fallback, and the
       current_round default/advance. No Dexie version bump.
  Verify: cd app && npx vitest run src/domain/events.test.ts src/db/scoreEvents.test.ts src/db/games.test.ts
- [ ] 2. History projection (domain only): round-aware timeline grouping —
       group a replayed timeline by round (newest-first groups, events
       newest-first within a group, "Round N · M events" counts, groups with
       zero entries omitted) and `filterTimelineByRounds` (empty selection =
       all; unknown rounds ignored; ANDs with the existing player filter);
       cross-round undo note data; events without `round` group under 1.
       Unit tests for grouping order/counts, empty-group omission, and
       filter combinations.
  Verify: cd app && npx vitest run src/domain/historyFilter.test.ts src/domain/replay.test.ts
- [ ] 3. GameScreen: round chip in the header + lifecycle sheet (round rows
       with backward jumps, "Start next round →", two-step "End game"
       confirm kept in-sheet), round stamped on every append (add/undo/
       correct), back-recording dashed-ghost chip + hint line, finished
       state (chip → "Finished" tag, scoring locked with cue). Add
       e2e/rounds.spec.ts covering: stamping visible in history, next round,
       backward jump, confirm/cancel flow, back-recording cues.
  Verify: cd app && npm run test:e2e -- e2e/rounds.spec.ts
- [ ] 4. HistoryScreen: grouped timeline with round headers + live Round
       filter group (multi-select chips, removable strip chips for both
       dimensions, dimension-aware result hint, empty-group omission under
       combined filters). Extend e2e/rounds.spec.ts (or history.spec.ts) to
       cover grouping order, round filter, player+round AND, and the empty
       states.
  Verify: cd app && npm run test:e2e -- e2e/rounds.spec.ts e2e/history.spec.ts
- [ ] 5. Final gate: full check + design-conformance review against
       docs/features/rounds/design/ prototypes and DESIGN.md v1.6.
  Verify: cd app && npm run check

## Session log

<!-- Subagent tool `feature: "docs/features/rounds"` appends result blocks here. -->