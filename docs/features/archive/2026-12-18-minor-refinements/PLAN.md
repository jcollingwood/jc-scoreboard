# Minor refinements — roster order, negative-scores option, home menu card

## Why
Three small user-requested improvements (session 2026-12-18):
1. The game view lists players alphabetically, discarding the order they were
   added on the create-game screen.
2. Scores are hard-clamped at 0 (chip taps AND free-form edits), which makes
   the built-in Penalty template ([-1, -5, -10]) unusable. The user wants an
   "allow negative scores" option on games and templates, defaulting to yes.
3. The Home screen's "New Game" card and "Game templates" card-styled button
   feel disjointed; consolidate them into one top menu card that can absorb
   future common actions.

## What
1. **Roster order** — `players.position?` assigned at creation (roster array
   index); `playersForGame` sorts by position, alphabetical fallback for
   legacy rows without one.
2. **Allow-negative-scores option** (default: ALLOW) —
   - `allow_negative?: boolean` on the Game and GameTemplate rows (optional,
     non-indexed — no Dexie version bump, D-16 precedent); resolved by a new
     `effectiveAllowNegative` (missing/invalid → true).
   - NewGameScreen: toggle in the Custom draft scoring config; the
     read-only template view shows the setting; the resolved value is
     snapshotted onto the game row at creation.
   - TemplatesScreen: toggle in the editor sheet (shared by create/edit/
     duplicate).
   - GameScreen: when allowed, skip the clamp-at-0 in BOTH `applyDelta`
     (chips/−1 path) and `saveEdit` (free-form edit); clamp cue unchanged
     when off.
   - Reverses D-16's "allowing negative totals" rejection; makes the Penalty
     preset usable for the first time.
3. **Home top menu card** — ONE card with two full-width block buttons:
   "New Game" (primary) + "Game templates" (secondary, NO caret — user
   rejected the caret row). The stateful Resume card stays separate.

## Design reference
No prototype — user chose straight implementation (2026-12-18). Must conform
to docs/design/DESIGN.md conventions (sticker-shadow clear-space ≥12px,
existing control conventions).

## Out of scope
- Roster reorder UI (order is fixed at add time).
- Post-start editing of the negative-scores/leader-rule/quick-picks options.
- Negative-scores indicator on template management list rows.
- HTML prototype in docs/design/ (declined by user).

## Acceptance criteria
- [ ] Game view (and history player lists) show players in the order added on
      the create screen; legacy games stay alphabetical. Verified by e2e.
- [ ] New games allow negative totals by default, via both the chip/penalty
      path and the free-form edit path.
- [ ] With the option off (Custom draft or template), today's clamp-at-0
      behavior incl. cues is preserved; games created from a template
      snapshot the template's value.
- [ ] Template editor persists the option; duplicating a template carries it.
- [ ] Home shows ONE top card with New Game + Game templates buttons (no
      caret); Resume card unchanged; existing e2e testids keep working.
- [ ] `npm run check` passes (typecheck + lint + unit + full e2e).
- [ ] D-26 decision line appended to docs/DECISIONS.md.