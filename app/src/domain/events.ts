import type { NewScoreEvent, ScoreEvent } from "./types";

// Builders for derived event kinds. Every operation is an append: an edit is
// recorded as a `correct` event and an undo as a compensating `undo` event.
// Nothing here mutates or removes stored events.

/** Free-form edit: store the signed diff between the desired total and the
 * total derived at edit time; replay applies it like an `add`. */
export function buildCorrectEvent(
  playerId: string,
  gameId: string,
  derivedTotal: number,
  desiredTotal: number,
  ts: number = Date.now(),
): NewScoreEvent {
  return {
    game_id: gameId,
    player_id: playerId,
    delta: desiredTotal - derivedTotal,
    kind: "correct",
    ts,
  };
}

/** Undo: append a compensating event for a player's latest event of ANY
 * kind (so undo-after-correct cancels the correction). */
export function buildUndoEvent(
  latest: ScoreEvent,
  ts: number = Date.now(),
): NewScoreEvent {
  return {
    game_id: latest.game_id,
    player_id: latest.player_id,
    delta: -latest.delta,
    kind: "undo",
    ts,
  };
}