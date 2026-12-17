import type { NewScoreEvent, ScoreEvent } from "./types";

// Builders for derived event kinds. Every operation is an append: an edit is
// recorded as a `correct` event and an undo as a compensating `undo` event.
// Nothing here mutates or removes stored events.

/** Free-form edit: store the signed diff between the desired total and the
 * total derived at edit time; replay applies it like an `add`. The optional
 * `round` (D-23) is the round the correction is RECORDED in — the caller
 * (GameScreen) passes the game's active round; absent it, the field stays
 * off the event (legacy shape; readers resolve Round 1). */
export function buildCorrectEvent(
  playerId: string,
  gameId: string,
  derivedTotal: number,
  desiredTotal: number,
  ts: number = Date.now(),
  round?: number,
): NewScoreEvent {
  return {
    game_id: gameId,
    player_id: playerId,
    delta: desiredTotal - derivedTotal,
    kind: "correct",
    ts,
    ...(round !== undefined ? { round } : {}),
  };
}

/** Undo: append a compensating event for a player's latest event of ANY
 * kind (so undo-after-correct cancels the correction). The optional
 * `round` (D-23) is the round the undo is RECORDED in — a Round-1 undo
 * performed during Round 2 lands in Round 2 — NOT the undone event's round
 * (the history UI derives the "(Round N)" cross-round note from the log;
 * see domain/historyFilter.ts). Absent it, the field stays off the event
 * (legacy shape; readers resolve Round 1). */
export function buildUndoEvent(
  latest: ScoreEvent,
  ts: number = Date.now(),
  round?: number,
): NewScoreEvent {
  return {
    game_id: latest.game_id,
    player_id: latest.player_id,
    delta: -latest.delta,
    kind: "undo",
    ts,
    ...(round !== undefined ? { round } : {}),
  };
}