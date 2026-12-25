# starting-score — configurable starting score (templates + games)

## Why

Some formats don't start from zero (handicap-based games, deficit/penalty
starts, "we're already N points in"). Today every game necessarily starts at
0 and the only way to a non-zero opening state is a post-hoc free-form edit
per player — noisy (edit events in history), repetitive, and it muddies the
audit trail. The user decided: the starting score is an **initial value
only** — score begins at N, normal +/- scoring is unchanged (no
direction-restricted countdown mode). Templates define a **default**; it is
**shown and editable at game creation** (per-game override); games inherit
the template default when left alone. It is **fixed at creation** — mid-game
corrections stay the free-form edit's job.

## What

### 1. Data model — row columns, NOT events (decision + rationale)

`starting_score` becomes an **optional, non-indexed column on both the
`games` and `templates` rows**, resolved through an `effectiveStartingScore`
helper (missing/invalid → 0). Alternatives considered and rejected:

- **Synthesized initial `score_event` per player** — rejected. It breaks the
  uniform undo semantics (`buildUndoEvent` cancels a player's latest event of
  ANY kind — a start event would be undoable, or need special-casing), pollutes
  the append-only log with a non-score-change (history would need a new entry
  kind + display path), and adds N writes at creation. The append-only log
  describes score *changes*; a starting value is config, not a change.
- **Derivation offset** (compute from existing data) — rejected. There is
  nothing to derive from; the value must be stored.
- **Dexie version bump** — not needed. Optional non-indexed fields are the
  established pattern (D-16 `quick_picks`, D-21 `color`/`leader_rule`, D-23
  `round`, D-26 `allow_negative`): no schema bump, no backfill, legacy rows
  resolve via the helper. The v4 schema in `db/scoreEvents.ts` is UNCHANGED.

Fields (`app/src/domain/types.ts`):

```ts
export interface Game {
  // ...existing...
  /** Initial score for every player, snapshotted once at creation from the
   * selected template default or the per-game override draft. Displayed as
   * the score the game starts from; normal +/- scoring is unchanged. Fixed
   * at creation — mid-game corrections go through the free-form edit. 
   * Non-indexed — no Dexie version bump (D-16 precedent); legacy rows lack
   * it and resolve to 0 via effectiveStartingScore. */
  starting_score?: number;
}

export interface GameTemplate {
  // ...existing...
  /** Default starting score for games started from this template. Optional:
   * legacy rows and presets carry no field and resolve to 0. */
  starting_score?: number;
}
```

- Templates carry the **default**; games carry the **snapshot** — the same
  snapshot invariant as `quick_picks`/`leader_rule`/`allow_negative`
  (D-25): editing/deleting a template NEVER touches game history.
- **Presets unchanged**: `BUILT_IN_TEMPLATES` entries carry no field (→ 0).
  Classic stays the pinned-first default AND the legacy fallback.
- **Validation** (locked decision D-b): **integers only**
  (`Number.isInteger`); **negative starting scores are allowed EVERYWHERE** —
  no gating against the clamp-at-0 setting, no silent clamping. No magnitude
  cap (stated default — consistent with the free-form edit, `saveEdit`
  accepts any integer). The accepted consequence of a negative start under
  "Clamped at 0" (scoring blocks) is documented under Known limitations,
  not prevented. Fail-fast: UI cue + repository backstop on the integer
  rule, never a silent bad row.

### 2. Replay semantics — `replay()` untouched; offset applied at display

`domain/replay.ts` stays pure and unchanged (sums deltas from 0). The offset
is applied at the two places that derive displayed totals:

- **GameScreen** `refresh()`: `total: startingScore + (result.totals[player.id] ?? 0)`
  — `RowState.total` becomes the ABSOLUTE score, so the clamp gates
  (`applyDelta`/`saveEdit`), correction diffs (`desired − derivedTotal`),
  and undo all keep working unchanged against absolute values. The one
  exception is the **leader gate** (locked decision D-a): it must read the
  replay-DERIVED totals (pre-offset), not the absolute ones — see the
  Leader gate paragraph below. The adjustment sheet's free-form edit
  baseline is the displayed absolute total.
- **HistoryScreen**: displays `startingScore + entry.totalAfter` (the game
  row is already loaded there). `historyFilter`/`annotateTimeline`/grouping
  are unaffected — they operate on events, not totals.

**Does the starting value appear in the score timeline/history as an explicit
entry? NO** — the timeline is the log of score changes; a synthetic entry
would break undo (§1) and require a new event kind/display path. Totals
simply begin at N: the game screen shows N from the first render, history
shows absolute totals. (Optional "Starts at N" context line in the history
header — resolved: not v1 scope; welcome as a follow-up.)

**Leader gate — the one surface that must NOT read absolute totals (locked
decision D-a).** Verified against the code: the gate at
`app/src/screens/GameScreen.tsx:566-576` is sign-of-total based —
`someoneScored = leaderRule === "low" ? maxTotal > 0 || minTotal < 0 :
maxTotal > 0`, computed over `rows.map(r => r.total)` (the code comment:
"The mark only appears once someone has scored, so a fresh 0-0 game has no
leader"). With absolute totals and a starting score N > 0, `maxTotal > 0`
is true on the FIRST RENDER of a zero-event game → every tied player gets a
star (and the sheet's "Leader!" tag, line ~581). This resolves the review
BLOCKER. The fix repoints the gate at the replay-derived totals (pre-
offset), preserving today's behavior exactly:

- `refresh()` computes `someoneScored` from `result.totals` (the derived
  replay output — all zeros for a zero-event game) plus the game's leader
  rule, using the EXISTING rule-relative semantics: high →
  `maxDerived > 0`; low → `maxDerived > 0 || minDerived < 0`. It is stored
  in state beside `latestRound`/`lastEventByPlayer` (the established
  refresh-derives-then-renders pattern), and render consumes it in place of
  the sign-of-absolute-total expression; the comment block above it
  (lines ~560-565) is updated to document the derived-totals gate.
- Leader SELECTION (target max/min + tie membership) keeps running over
  absolute totals — a uniform offset preserves ordering and ties, so the
  marked set is identical; only the gate changes. Both star surfaces (card
  `star-badge`, sheet "Leader!" tag) derive from `leaderIds`, so one gate
  fix covers both.
- D-b consequence resolved: under the low rule a negative start can never
  trigger `minDerived < 0` before a real scoring event either — the gate is
  offset-blind in every direction.
- **Why not gate on raw event presence** (the reviewer's suggested
  `timeline.length > 0` / `lastEventByPlayer` non-empty): it would break
  SHIPPED pinned behavior. `e2e/game-config.spec.ts` "a fresh 0-0 game
  marks nobody and the high rule stays guarded" asserts that a high-rule
  game whose totals are all ≤ 0 (events present, seeded via
  `seedGameWithTotals`) shows NO star — and events that cancel back to 0
  show no star today either. An event-presence gate would mark both, and
  so violate D-a's "preserving current behavior". The derived-totals gate
  satisfies D-a exactly: the star appears ONLY after an actual score change
  (non-zero derived totals require uncanceled events), and the offset can
  never trigger it.

### 3. Resolution + validation helpers (`app/src/domain/gameConfig.ts`)

```ts
/** Unknown-tolerant, mirrors effectiveAllowNegative/effectiveLeaderRule. */
export function effectiveStartingScore(
  row: { starting_score?: unknown } | undefined,
): number; // stored integer when valid, else 0

export function isValidStartingScore(
  value: unknown,
): boolean; // Number.isInteger — D-b: negatives allowed everywhere, no cap
```

`domain/templates.ts`: `TemplateInput` gains `starting_score?: number`;
`isValidTemplateInput` validates it (integer only — D-b); `PickerRow`
(preset/user kinds) carries
`starting_score?` through `buildPickerRows` (conditional spread — absent
stays absent, D-26 pattern).

### 4. Edge cases

- **Negative starting scores** (locked decision D-b): ALLOWED EVERYWHERE —
  no gating against the clamp-at-0 setting, no silent clamping. Validation
  is integer-only. The user-accepted consequence: in a "Clamped at 0" game
  (`allow_negative` OFF), `applyDelta`'s clamp gate
  (`!allowNegative && current + delta < 0` → block, `GameScreen.tsx:453`)
  rejects every increment that would leave the total below 0 — scoring is
  blocked until an increment lands the total at ≥ 0 (from a −5 start, +5
  goes through; +1 was rejected with the clamp cue — SUPERSEDED by D-28,
  which commits the clamped amount at the total instead). See Known limitations.
  The leader gate (D-a, §2) reads derived totals, so a negative start also
  never triggers a star before the first scoring event.
- **Quick-picks / per-game picks / rounds**: orthogonal, untouched. Rounds
  never reset scores (D-23), so the starting score is a one-time initial
  value, never a per-round value.
- **Replay of pre-migration games**: NO migration runs — legacy rows lack the
  field and `effectiveStartingScore` resolves 0, exactly today's behavior.
  Purely additive (contrast D-25's settings migration — there was data to
  move; here there is nothing to move). Legacy templates/presets: same, → 0.
- **Duplicate preset → user template** carries the preset's starting score
  (0 today) verbatim; **Save-as from Custom** carries the draft value.
- **Undo after a correction**: unchanged — undo cancels deltas; the offset is
  not an event. **Finish/delete**: untouched (delete cascade covers the row).
- **No mid-game editing** of the value (user decision): no update path is
  added for `games.starting_score` anywhere — `createStartedGame` is the
  only writer.

### 5. Persistence changes

- `db/games.ts` `createStartedGame` gains an OPTIONAL 7th param
  `startingScore?: number` (after `templateId` — optional keeps existing
  callers tsc-green, the same move as D-25's `template_id`). When provided it
  is persisted EXPLICITLY (even 0 — matching the always-snapshot treatment of
  `quick_picks`/`leader_rule`/`allow_negative`); omitted → field absent
  (legacy shape, conditional spread like `template_id`). `NewGameScreen`
  always passes the resolved draft value.
- `db/templates.ts` `save()` persists `starting_score` explicitly (input
  omitted → 0, mirroring the `allow_negative` "always explicit" treatment),
  on both create and update paths; its fail-fast validation backstop (and the
  thrown error message) covers the new field (integer rule only — D-b).

### 6. UI touchpoints (Crayon Box conventions — no redesign)

No design-iterate gate: the additions reuse existing DESIGN.md conventions
(label-above-input with ≥ 12px gap, D-21; `.field-label`/`.hint` lines;
fail-fast cue pattern), so no prototype pass is required.

- **Template editor sheet** (`TemplatesScreen.tsx`): a "Starting score" field
  in the editor sheet — label above the input, integer text input, seeded
  resolved (`effectiveStartingScore` on edit/duplicate; 0 for fresh creates;
  `EditorDraft` carries it as an explicit number like `allow_negative`).
  Hint line under the field: "Score every player starts at." Validation on
  save is fail-fast (`editorError` cue, nothing written): integer required
  only (D-b — negatives allowed everywhere, no gating). Input testid
  `template-editor-starting-score-input`. `saveEditor`, duplicate
  prefill, and Save-as all carry the value. Management list rows and picker
  sheet rows stay name/chip/leader-only — no row chrome added (D-26's
  deferred "indicator on rows" stays deferred).
- **New Game screen** (`NewGameScreen.tsx`): the starting score is a
  **per-game field in the Template card, below the viewing section** —
  uniform across all selection kinds (preset / user template / Custom),
  because the user decision is "shown and editable at game creation" for
  every template. Behavior:
  - Seeded from the selected row's default
    (`effectiveStartingScore(selectedRow)`); initial draft 0 (Classic has
    none). Custom selection never re-seeds (no default exists — the field
    keeps the current per-game draft value).
  - **Draft retention with a touched flag**: while untouched, selecting a
    template re-seeds the field from that template's default; once the user
    edits it, the override STICKS across template switches (same rule as
    picks/leader/negatives — visible state wins; silent re-seeding over a
    typed value would lose work).
  - When the override differs from the selected row's default, a quiet hint
    line shows it ("Template default: N") — the `.hint` convention (as
    `LEADER_HINTS`) — making the sticky override discoverable without a reset
    button. Hidden for Custom.
  - Validation at Start (fail-fast, nothing created): integer required only
    (D-b — negatives allowed everywhere; no `allow_negative` gating). Inline
    cue under the field (`data-testid="starting-score-error"`, mirroring the
    save-sheet error convention); input testid `starting-score-input` (the
    e2e helper fills it — Template-card state, uniform across selection
    kinds, not Custom-draft state).
  - `startGame` snapshots the draft value into `createStartedGame`;
    `saveAsTemplate` carries it into the `TemplateInput`.
- **Game screen** (`GameScreen.tsx`): no new controls — scores display N from
  the first render (absolute totals). Free-form edit baseline = displayed
  absolute total; clamp gates and correction diffs unchanged. The leader
  gate is the one deliberate change (locked D-a, §2): `someoneScored` is
  computed in `refresh()` from the replay-derived totals + the game's leader
  rule and consumed in render in place of the sign-of-absolute-total
  expression (the sheet's "Leader!" tag rides along — both surfaces read
  `leaderIds`). Leader selection over absolute totals is unchanged (a
  uniform offset preserves order/ties).
- **History screen** (`HistoryScreen.tsx`): absolute totals only; no new
  chrome. **Home screen**: untouched (no score surfaces).

### 7. Migration strategy

**None.** No Dexie version bump (optional non-indexed fields, D-16 precedent;
the v4 schema is untouched), no boot migration (no legacy data to convert —
legacy games/templates resolve to 0 via the helper), no backfill (every
legacy-field precedent in this repo resolves via fallback and NEVER backfills
— D-16/D-21/D-23/D-25).

### 8. Test strategy

Unit tests beside the existing `*.test.ts` files:

- `domain/gameConfig.test.ts` — `effectiveStartingScore` (valid/invalid/
  missing), `isValidStartingScore` (integers accepted incl. negatives and
  0 — D-b; non-integers/NaN/strings rejected).
- `domain/templates.test.ts` — `isValidTemplateInput` with `starting_score`
  (non-integer rejected; negative ACCEPTED — D-b), `buildPickerRows` carries
  the field (present on preset/user rows, absent stays absent).
- `db/templates.test.ts` — save persists explicitly (given / omitted → 0),
  update path, non-integer rejected, negative accepted.
- `db/games.test.ts` — `createStartedGame` persists when given (even 0),
  absent when omitted.
- `domain/replay.test.ts` — untouched (replay unchanged).

E2E (`app/e2e/`), new `starting-score.spec.ts`:

- Custom game with starting score 20 → game screen shows 20 from the start;
  +5 chip → 25; free-form edit to 30 lands as a `correct` diff against the
  absolute total; History shows absolute totals.
- Leader star (locked D-a, the BLOCKER case): with starting score 20,
  `star-badge` count 0 on first render; after the first +5 chip the star
  appears on the scoring player (the sheet's "Leader!" tag is gated the
  same way).
- Template default: editor sets a default → New Game seeds the field;
  override sticks across a template switch + "Template default: N" hint.
- Editor validation (reviewer S2): type a non-integer (e.g. `2.5`) into
  `template-editor-starting-score-input` → `template-editor-error` visible,
  save writes nothing; a valid integer (incl. a negative — D-b) saves.
- Negative start (locked D-b): allowed in a clamp-at-0 game (Custom +
  "Clamped at 0") — created with no cue, −5 displayed from the first render;
  a +1 chip is rejected with `clamp-cue` and the total stays −5 (the
  accepted freeze consequence — pinned so a future "fix" needs a decision).
  An allow-negatives game scores freely from a negative start.
- Legacy game (raw-IDB seed without the field — the `seedLegacyGame` pattern
  of `per-game-picks.spec.ts`) behaves as 0.
- Snapshot invariant: editing/deleting the source template after creation
  leaves the game's starting score unchanged.
- `helpers.ts`: extend `createStartedGame` opts with `startingScore?` —
  fills the New Game Template-card field `starting-score-input` (screen-level
  state, uniform across selection kinds; no Custom switch needed), following
  the existing opts pattern.
- Existing specs: no assertions break — new games persist `starting_score: 0`
  and every displayed total is unchanged (+0); row-shape assertions use
  `toMatchObject`/field checks. The leader-gate repoint is behavior-preserving
  for zero-start games, so the pinned leader specs in `game-config.spec.ts`
  (incl. "the high rule stays guarded") pass unchanged.

## Out of scope

- Direction-restricted countdown mode or any mid-game starting-score editing
  (user decision — corrections go through the free-form edit).
- Target-score / win-condition modes (distinct concept; still deferred with
  the template layer per D-25).
- Per-player starting scores (the value applies to every player uniformly).
- Template list-row / picker-row chrome showing the value (D-26 deferral).
- A "Starts at N" line in the history header (resolved default: not in v1 —
  the totals speak for themselves; welcome as a follow-up).
- Backfilling legacy rows (repo precedent: fallbacks only).
- Any new npm dependencies (D-8) or a design-iterate prototype pass (reuses
  existing field/hint/cue conventions).

## Known limitations (user-accepted — locked decision D-b)

> **Partially superseded by D-28 (2026-12-24, scoring-flow):** the clamp gate
> now commits the clamped amount at the player's total — below-0 deltas are no
> longer rejected, so the "scoring freeze" below no longer applies to delta
> scoring (+1 from a −5 start commits +5, lands on 0, cue shown; the §8 e2e
> pins the new behavior). `saveEdit`'s negative-target gate is unchanged.

- **A negative start in a "Clamped at 0" game blocks scoring.** With
  `starting_score` negative and `allow_negative` OFF, `applyDelta`'s clamp
  gate (`GameScreen.tsx:453`) rejects every increment that would leave the
  total below 0 (clamp cue, no event appended) — scoring resumes only when
  an increment lands the total at ≥ 0 (e.g. +5 from a −5 start goes
  through; +1 is rejected). From small starts with small chips this reads
  as a scoring freeze. `saveEdit` gates the same way (negative targets
  rejected while clamped). The user explicitly accepted this consequence:
  negatives are allowed EVERYWHERE — no creation-time gating, no silent
  clamping. Pinned by e2e (§8) so any future change is a decision, not a
  drift.

## Acceptance criteria

- [ ] Templates define a default starting score: the editor sheet has a
      validated "Starting score" field (integer required — D-b; negatives
      accepted); presets are unchanged (resolve to 0).
- [ ] New Game shows the selected template's default in an editable per-game
      field (Template card, below the viewing section): untouched selection
      inherits the default; an edited override sticks across template
      switches with a "Template default: N" hint.
- [ ] The created game persists `starting_score` (explicit, even 0) and the
      game screen displays N from the first render; normal +/- scoring,
      clamp gates, free-form edit (absolute baseline), and undo all operate
      on absolute totals unchanged.
- [ ] Leader star (locked D-a): the star appears ONLY after an actual score
      change — the gate reads the replay-derived (pre-offset) totals, so a
      starting score N > 0 never shows a star at first render. E2E-proven
      (`star-badge` count 0 at first render with start 20; star after the
      first chip) and behavior-preserving for zero-start games: the pinned
      `game-config.spec.ts` leader specs, incl. "the high rule stays
      guarded", pass unchanged.
- [ ] History displays absolute totals (offset applied to `totalAfter`); no
      synthetic timeline entry; the append-only log and `replay()` are
      untouched.
- [ ] Legacy games/templates (no field) resolve to 0 — behavior identical to
      today; no Dexie version bump; no boot migration; no backfill.
- [ ] Negative starting scores are creatable EVERYWHERE (locked D-b) —
      validation is integer-only (UI cue + repository backstop on the
      integer rule; no magnitude cap). A negative start in a clamp-at-0
      game exhibits the accepted freeze behavior (below-0 increments
      rejected with the clamp cue), e2e-proven and documented under Known
      limitations.
- [ ] Snapshot invariant: editing or deleting the source template never
      changes a created game's starting score (e2e-proven).
- [ ] `npm run check` green in `app/` (typecheck + lint + unit + full e2e).

## Proposed DECISIONS.md entry (draft — record on approval; number assigned at record time)

`- D-<n> <date> — Starting score adopted (starting-score): an INITIAL VALUE
only — optional non-indexed starting_score? columns on games + templates
(no Dexie version bump, D-16 precedent; legacy → 0 via effectiveStartingScore,
no backfill/migration); templates carry the default, games snapshot it at
creation (editable per-game on New Game with draft-retention + touched flag),
fixed at creation (mid-game corrections stay free-form edit); replay()
untouched — the offset is applied at display (GameScreen RowState.total /
HistoryScreen totalAfter), no synthetic timeline entry (keeps undo semantics
uniform). NEGATIVES ALLOWED EVERYWHERE (locked D-b): validation is
integer-only, no clamp-at-0 gating, no silent clamping — the accepted
consequence (a negative start under Clamped-at-0 blocks scoring: below-0
increments rejected by the clamp gate until an increment lands the total at
≥ 0) is documented, not prevented. LEADER STAR (locked D-a): the leader gate
reads replay-derived (pre-offset) totals, so the starting score never
triggers a star — it appears only after an actual score change, preserving
today's behavior (incl. the high-rule all-non-positive guard pinned by
game-config.spec.ts). Rejected: synthesized initial score_event (breaks
uniform undo, pollutes the append-only log), derivation offset (nothing to
derive from), backfill (legacy-field precedent), raw event-presence leader
gate (would mark all-non-positive and cancel-to-zero games, breaking the
pinned leader specs), creation-time negative gating (D-b). Deferred:
per-player starts, target-score modes, history "Starts at N" line, magnitude
cap (none beyond integer).`

## Open questions

None. All prior items are resolved — by the locked user decisions (D-a,
D-b) or by the reviewer's assessment that they were pre-decided with
sensible defaults:

1. **Negative-start gating** — RESOLVED by locked D-b: negatives allowed
   EVERYWHERE, integer-only validation, freeze consequence accepted and
   documented (Known limitations).
2. **History context line** — RESOLVED (stated default): no "Starts at N"
   line in v1; welcome as a follow-up.
3. **New Game field placement** — RESOLVED (stated default): own field row
   in the Template card below the viewing section, uniform across selection
   kinds (per "editable at game creation").
4. **Magnitude cap** — RESOLVED (stated default): none beyond integer
   (consistent with free-form edit); no ±999-style cap in v1.
5. **Leader star with a non-zero start** (the reviewer's new question from
   B1) — RESOLVED by locked D-a: the star appears only after an actual
   score change; the gate reads the replay-derived totals (§2).
