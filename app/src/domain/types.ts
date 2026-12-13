// Event-sourced score model (PLAN.md, D-7). All displayed state is derived
// by replaying an append-only log of these events; nothing is mutated.

export type EventKind = "add" | "undo" | "correct";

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
}

export interface Player {
  id: string;
  game_id: string;
  name: string;
}

/** Key-value app setting (Dexie `settings` table, v3). */
export interface Setting {
  key: string;
  /** JSON-serialized value (e.g. [1,5,10] for quick_picks). */
  value: string;
}
