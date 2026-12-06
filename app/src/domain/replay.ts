import type { ScoreEvent } from "./types";

// Pure replay: log -> derived state. No I/O, no mutation of inputs.
// Semantics (PLAN "Correction semantics"):
// - `add` and `correct` both apply their signed `delta` (correct = signed
//   diff between corrected and derived total at edit time, replayed like add).
// - `undo` events are compensating events whose delta is the negation of the
//   event they undo, so replay is a uniform sum over deltas regardless of kind.
// - Ordering is by per-game `seq` (ts is only a tiebreaker for equal seq).

export interface TimelineEntry {
  event: ScoreEvent;
  /** That player's derived total after this event is applied. */
  totalAfter: number;
}

export interface ReplayResult {
  /** Per-player derived totals, keyed by player id. */
  totals: Readonly<Record<string, number>>;
  /** Every event, ordered by (seq, ts), with the running per-player total. */
  timeline: readonly TimelineEntry[];
}

export function replay(events: readonly ScoreEvent[]): ReplayResult {
  const ordered = [...events].sort(
    (a, b) => a.seq - b.seq || a.ts - b.ts || (a.id < b.id ? -1 : 1),
  );

  const totals: Record<string, number> = {};
  const timeline: TimelineEntry[] = [];

  for (const event of ordered) {
    const next = (totals[event.player_id] ?? 0) + event.delta;
    totals[event.player_id] = next;
    timeline.push({ event, totalAfter: next });
  }

  return { totals, timeline };
}