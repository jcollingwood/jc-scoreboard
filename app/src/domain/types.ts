// Event-sourced score model (PLAN.md, D-7). All displayed state is derived
// by replaying an append-only log of these events; nothing is mutated.

export type EventKind = "add" | "undo" | "correct";

/** Decorative crayon color for a player's avatar (DESIGN.md v1 palette).
 * Chosen at add time; decorative only — never the sole signal of state.
 * Optional: legacy players lack it and fall back to index-cycling. */
export type CrayonColor = "red" | "blue" | "green" | "purple";

/** How the leader is marked in a game (game-config): "high" = top scorer,
 * "low" = bottom scorer, "off" = no mark at all. Optional: legacy games
 * lack it and behave as "high" (the pre-game-config rule). */
export type LeaderRule = "high" | "low" | "off";

/** Roster entry handed to GamesRepository.createStartedGame: a player name
 * plus the crayon color chosen in the add sheet. Color is optional —
 * entries without one fall back to index-cycling in the UI. */
export interface RosterEntry {
  name: string;
  color?: CrayonColor;
}

export interface ScoreEvent {
  /** Client-generated, globally unique. */
  id: string;
  game_id: string;
  player_id: string;
  /** Signed score change. `correct` stores the signed diff; `undo` stores
   * the compensating delta (negation of the event it undoes). */
  delta: number;
  kind: EventKind;
  /** Per-game monotonic sequence number, assigned by the repository. */
  seq: number;
  /** Client timestamp (epoch ms). */
  ts: number;
  /** Round this event was recorded in (D-23 rounds, always on). Stamped at
   * append with the game's active round; undo/correct stamp the round they
   * are RECORDED in, not the round of the event they affect. Non-indexed —
   * no Dexie version bump (D-16 quick_picks precedent); legacy rows lack it
   * and resolve to Round 1 everywhere. Append-only: never re-tagged after
   * the fact (mis-stamps are fixed by recording corrections in the right
   * round, not by editing this field). */
  round?: number;
}

/** What callers hand to the repository's append(); the repository fills in
 * `id` and `seq` (and defaults `ts`). */
export type NewScoreEvent = Omit<ScoreEvent, "id" | "seq" | "ts"> & {
  ts?: number;
};

// --- Mutable game/roster records (NOT part of the append-only contract) ---

export interface Game {
  id: string;
  name: string;
  /** False until the first scoring action (or explicit start); setup UI
   * (add/rename/remove players) is only offered before this flips true. */
  started: boolean;
  created_at: number;
  /** Epoch ms of the last scoring activity; drives "resume the last
   * in-progress game" after app close/reopen (task 7). Optional: games
   * created before this field existed simply lack it. */
  last_active_at?: number;
  /** True once the user has ended the game; scoring is locked, the game is
   * excluded from resume, and it becomes deletable. Optional: pre-existing
   * rows simply lack it (same pattern as last_active_at). */
  finished?: boolean;
  /** Epoch ms when finishGame() was called; shown nowhere in v1 but useful
   * for future "ended X days ago" display and debugging. */
  finished_at?: number;
  /** This game's scoring chip values, incl. negatives for penalties (e.g.
   * [1, 5, -5]). Seeded from the app-level default at creation; optional —
   * legacy rows lack it and fall back to the app-level setting (same pattern
   * as finished/last_active_at). Mutable config on the games row, NOT an event:
   * the append-only contract applies only to score_events. */
  quick_picks?: number[];
  /** Leader-marking rule for this game (game-config), written once at
   * creation: Classic stores "high", Custom stores the chosen rule.
   * Non-indexed — no Dexie version bump (D-16 quick_picks precedent);
   * legacy rows lack it and resolve to "high" via effectiveLeaderRule. */
  leader_rule?: LeaderRule;
  /** Provenance only (game-templates, D-25): the id of the USER template
   * this game was started from. Written once at creation when started from
   * an unmodified user-template selection; ABSENT for Custom drafts, for
   * preset selections (presets are code-shipped, not rows), and for every
   * legacy game. Never used to resolve config — the quick_picks/leader_rule
   * on this row are the immutable snapshot. Non-indexed — no Dexie version
   * bump (D-16 precedent). */
  template_id?: string;
  /** Active round label for this game (D-23 rounds). Mutable config on the
   * games row — NOT an event: a round is a record-time label, not a score
   * change (D-15 reasoning). Non-indexed — no Dexie version bump (D-16
   * precedent); legacy rows lack it and resolve to 1 via
   * GamesRepository.getCurrentRound. Jumps are backward/forward freely;
   * back-recording (active < latest) is a UI concern, not a data one. */
  current_round?: number;
  /** Whether this game allows negative totals (minor-refinements D-26),
   * written once at creation: resolved from the Custom draft toggle or the
   * selected template (default ALLOW). Gates GameScreen's clamp-at-0 on
   * BOTH the chip/penalty path and the free-form edit path. Non-indexed —
   * no Dexie version bump (D-16 precedent); legacy rows lack it and resolve
   * to true via effectiveAllowNegative (reverse D-16's negative-totals
   * rejection — the Penalty preset becomes usable). */
  allow_negative?: boolean;
  /** Initial score for every player, snapshotted once at creation from the
   * selected template default or the per-game override draft. Displayed as
   * the score the game starts from; normal +/- scoring is unchanged. Fixed
   * at creation — mid-game corrections go through the free-form edit.
   * Non-indexed — no Dexie version bump (D-16 precedent); legacy rows lack
   * it and resolve to 0 via effectiveStartingScore. */
  starting_score?: number;
  /** Whether this game uses the custom-delta "+/−" chip (custom-delta D-27),
   * written once at creation: resolved from the Custom draft toggle or the
   * selected template (default OFF — opt-in). When true, the adjustment sheet
   * shows a "+/−" chip that opens a rotary dial for arbitrary add/subtract
   * deltas, routed through applyDelta (the clamp gate, D-26, is unchanged).
   * Non-indexed — no Dexie version bump (D-16 precedent); legacy rows lack it
   * and resolve to false via effectiveCustomDelta. */
  custom_delta?: boolean;
}

export interface Player {
  id: string;
  game_id: string;
  name: string;
  /** Decorative crayon color chosen at add time (game-config). Non-indexed
   * — no Dexie version bump (D-16 precedent); legacy players lack it and
   * fall back to index-cycling via effectiveCrayonColor. */
  color?: CrayonColor;
  /** Roster position — the player's index in the roster array at creation
   * (the add order on the create-game screen), assigned by
   * createStartedGame. playersForGame sorts by it so game/history views
   * show the roster in add order. Non-indexed — no Dexie version bump
   * (D-16 precedent); legacy players (and the addPlayer mutation path)
   * lack it and sort after positioned ones, alphabetical by name. */
  position?: number;
}

/** A reusable game-format template (game-templates feature, PLAN §1): the
 * two per-game config primitives a game varies at creation — quick picks
 * (incl. negatives) and the leader rule. Stored rows are user-created by
 * construction; the code-shipped presets (domain/templates.ts) never enter
 * the table, so there is no `source` column. Games snapshot a template's
 * values at creation, so editing/deleting a template never touches game
 * history. `id` is the table keyPath (crypto.randomUUID()); `name` is NOT
 * unique. Future additive fields (roster defaults, target-score modes, tags)
 * are optional non-indexed fields on this row (D-16/D-21/D-23 pattern) — no
 * migration needed. */
export interface GameTemplate {
  /** crypto.randomUUID() — table keyPath. */
  id: string;
  /** Non-empty after trim; NOT unique (ids are). */
  name: string;
  /** Non-zero ints incl. negatives (isValidPickList). */
  quick_picks: number[];
  leader_rule: LeaderRule;
  created_at: number;
  /** Set on every edit; initialized to created_at. Indexed for future
   * "recently edited" ordering / sync-delta scans (unused in v1). */
  updated_at: number;
  /** Whether games started from this template allow negative totals
   * (minor-refinements D-26; default ALLOW). Optional: legacy rows lack it
   * and resolve to true via effectiveAllowNegative — the same unknown-
   * tolerant shape as the games-row field. */
  allow_negative?: boolean;
  /** Default starting score for games started from this template
   * (starting-score). Optional: legacy rows and presets carry no field and
   * resolve to 0 via effectiveStartingScore — the same unknown-tolerant
   * shape as the games-row field. */
  starting_score?: number;
  /** Whether games started from this template use the custom-delta "+/−"
   * chip (custom-delta D-27; default OFF — opt-in). Optional: legacy rows and
   * presets carry no field and resolve to false via effectiveCustomDelta — the
   * same unknown-tolerant shape as the games-row field. */
  custom_delta?: boolean;
}

/** Key-value app setting (Dexie `settings` table, v3). The table survives
 * the game-templates migration (D-15/D-25) ONLY as the legacy quick_picks
 * migration source — no runtime code reads or writes it once the boot
 * migration has deleted that row. */
export interface Setting {
  key: string;
  /** JSON-serialized value (e.g. '"keep"' for an arbitrary flag). */
  value: string;
}
