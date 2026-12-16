# Tasks — game-config

Work top-down. A task is DONE only when its verify command passes.

- [ ] 1. Data layer: add `players.color?` (`"red"|"blue"|"green"|"purple"`)
       and `games.leader_rule?` (`"high"|"low"|"off"`) as non-indexed
       fields (no Dexie version bump — D-16 precedent); extend
       `createStartedGame` to persist per-player colors + the leader rule
       (Classic stores `"high"`; Custom stores the chosen rule); add
       resolution helpers (leader rule defaults to `"high"` when absent;
       player color falls back to index-cycle `crayonFor` when absent)
       with unit tests.
  Verify: `cd app && npm run test`
- [ ] 2. NewGameScreen restructure: Game type card (Classic/Custom
       segmented pills) + Scoring card (Classic = read-only mini-chip
       summary; Custom = quick-pick chips + validated add-row +
       Highest/Lowest/Off control); replace the inline add-player row with
       the dashed "+" card at the END of the roster opening the
       bottom-sheet composer (swatch picker + name input); label → input
       gap ≥ 12px; Start persists colors + leader rule.
  Verify: `cd app && npm run build`
- [ ] 3. GameScreen: rule-aware leader (star badge + "Leader!" tag follow
       `leader_rule`; ties mark all tied players; `"off"` hides the mark)
       + stored player colors with index-cycle legacy fallback.
  Verify: `cd app && npm run build`
- [ ] 4. e2e: existing suite green + new specs (template seeding, leader
       rule incl. legacy games, color choice at add + roster display,
       sheet open/close/add flow, add-row validation).
  Verify: `cd app && npm run check`
- [ ] 5. Visual comparison vs the canonical prototype (390×844: base,
       `#custom`, `#open`) — human check.
  Verify: manual — run `cd app && npm run dev`, open
       `docs/features/game-config/design/04-consolidated.html` side by
       side, confirm they match (incl. the three review states)

## Session log

<!-- Subagent tool `feature: "docs/features/game-config"` appends result blocks here. -->