import { describe, expect, it } from "vitest";

import { replay } from "./replay";
import type { ScoreEvent } from "./types";

function ev(
  partial: Partial<ScoreEvent> & Pick<ScoreEvent, "player_id" | "delta" | "seq">,
): ScoreEvent {
  return {
    id: partial.id ?? `id-${partial.seq}`,
    game_id: partial.game_id ?? "g1",
    kind: partial.kind ?? "add",
    ts: partial.ts ?? partial.seq * 1000,
    ...partial,
  };
}

describe("replay", () => {
  it("sums add events per player", () => {
    const result = replay([
      ev({ player_id: "a", delta: 3, seq: 1 }),
      ev({ player_id: "a", delta: 5, seq: 2 }),
      ev({ player_id: "b", delta: 10, seq: 3 }),
    ]);
    expect(result.totals).toEqual({ a: 8, b: 10 });
    expect(result.timeline.map((t) => t.totalAfter)).toEqual([3, 8, 10]);
  });

  it("applies correct events like add (signed diff, kind is display-only)", () => {
    const result = replay([
      ev({ player_id: "a", delta: 3, kind: "add", seq: 1 }),
      ev({ player_id: "a", delta: 2, kind: "correct", seq: 2 }),
    ]);
    expect(result.totals.a).toBe(5);
    // Timeline keeps both events for display, in seq order.
    expect(result.timeline.map((t) => t.event.kind)).toEqual(["add", "correct"]);
    expect(result.timeline.map((t) => t.totalAfter)).toEqual([3, 5]);
  });

  it("undo is a compensating event; undo-after-correct cancels the correction", () => {
    const result = replay([
      ev({ player_id: "a", delta: 3, kind: "add", seq: 1 }),
      ev({ player_id: "a", delta: 7, kind: "correct", seq: 2 }),
      // undo compensates the LATEST event (the correct), not the add
      ev({ player_id: "a", delta: -7, kind: "undo", seq: 3 }),
    ]);
    expect(result.totals.a).toBe(3);
    // Log stays append-only: all three events remain in the timeline.
    expect(result.timeline).toHaveLength(3);
    expect(result.timeline.map((t) => t.event.kind)).toEqual([
      "add",
      "correct",
      "undo",
    ]);
  });

  it("orders by seq regardless of input order", () => {
    const e1 = ev({ player_id: "a", delta: 1, seq: 1 });
    const e2 = ev({ player_id: "a", delta: -1, seq: 2 });
    const result = replay([e2, e1]);
    expect(result.totals.a).toBe(0);
    expect(result.timeline.map((t) => t.event.seq)).toEqual([1, 2]);
    expect(result.timeline.map((t) => t.totalAfter)).toEqual([1, 0]);
  });

  it("is pure: does not mutate its input and is deterministic", () => {
    const events = [
      ev({ player_id: "a", delta: 3, seq: 1 }),
      ev({ player_id: "b", delta: 2, seq: 2 }),
    ];
    const snapshot = structuredClone(events);
    const first = replay(events);
    const second = replay(events);
    expect(events).toEqual(snapshot);
    expect(second).toEqual(first);
  });
});

// Rounds (D-23) are a display dimension: replay must stay round-agnostic.
// These lock the contract the history projection (domain/historyFilter.ts)
// builds on — round rides through untouched, never defaulted, never reordered.
describe("replay — round is display-only (D-23)", () => {
  it("sums deltas across rounds in seq order and carries round through", () => {
    const result = replay([
      ev({ player_id: "a", delta: 5, seq: 1, round: 1 }),
      ev({ player_id: "a", delta: 3, seq: 2, round: 2 }),
      ev({ player_id: "b", delta: -5, kind: "undo", seq: 3, round: 2 }),
    ]);
    expect(result.totals).toEqual({ a: 8, b: -5 });
    expect(result.timeline.map((t) => t.event.round)).toEqual([1, 2, 2]);
  });

  it("does not reorder events by round (back-recorded events keep their seq position)", () => {
    const result = replay([
      ev({ player_id: "a", delta: 5, seq: 1, round: 1 }),
      ev({ player_id: "a", delta: 2, seq: 2, round: 2 }),
      ev({ player_id: "a", delta: 1, seq: 3, round: 1 }), // back-recording
    ]);
    expect(result.timeline.map((t) => t.event.seq)).toEqual([1, 2, 3]);
    expect(result.totals.a).toBe(8);
  });

  it("never fills in a default round — legacy events stay without the field", () => {
    const result = replay([ev({ player_id: "a", delta: 1, seq: 1 })]);
    expect(result.timeline[0].event).not.toHaveProperty("round");
  });
});