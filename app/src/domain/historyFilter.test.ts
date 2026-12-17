import { describe, expect, it } from "vitest";

import { filterTimelineByPlayers } from "./historyFilter";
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

// The 04-combined.html mock shape: two players, interleaved events with
// running totals (a: 5 → 10 → 5, b: 10 → 3).
function mockTimeline() {
  return replay([
    ev({ player_id: "a", delta: 5, seq: 1 }),
    ev({ player_id: "b", delta: 10, seq: 2 }),
    ev({ player_id: "a", delta: 5, seq: 3 }),
    ev({ player_id: "b", delta: -7, kind: "undo", seq: 4 }),
    ev({ player_id: "a", delta: -5, kind: "undo", seq: 5 }),
  ]).timeline;
}

describe("filterTimelineByPlayers", () => {
  it("empty selection returns all entries (default = full timeline)", () => {
    const timeline = mockTimeline();
    const result = filterTimelineByPlayers(timeline, new Set());
    expect(result).toEqual(timeline);
    expect(result).toHaveLength(timeline.length);
  });

  it("keeps only entries of the selected players, in order", () => {
    const timeline = mockTimeline();
    const result = filterTimelineByPlayers(timeline, new Set(["b"]));
    expect(result.map((entry) => entry.event.seq)).toEqual([2, 4]);
    expect(result.map((entry) => entry.event.player_id)).toEqual(["b", "b"]);
  });

  it("union of a multi-player selection keeps both players' events", () => {
    const timeline = mockTimeline();
    const result = filterTimelineByPlayers(timeline, new Set(["a", "b"]));
    expect(result.map((entry) => entry.event.seq)).toEqual([1, 2, 3, 4, 5]);
  });

  it("preserves each entry's totalAfter from the full replay (never recomputes)", () => {
    const timeline = mockTimeline();
    // Filter a subset: surviving entries must carry the SAME totalAfter
    // they had over the full log — not a re-summed subset value.
    const result = filterTimelineByPlayers(timeline, new Set(["a"]));
    expect(result.map((entry) => entry.totalAfter)).toEqual([5, 10, 5]);
    // Identity check: same entry objects, untouched.
    for (const entry of result) {
      expect(timeline).toContainEqual(entry);
    }
    // A second filter over an already-filtered subset must not recompute
    // either: filtering is a pure projection of the full-log timeline.
    const again = filterTimelineByPlayers(result, new Set(["a"]));
    expect(again.map((entry) => entry.totalAfter)).toEqual([5, 10, 5]);
  });

  it("ignores unknown player ids (selection with a deleted/ghost id is safe)", () => {
    const timeline = mockTimeline();
    const result = filterTimelineByPlayers(
      timeline,
      new Set(["a", "ghost-player"]),
    );
    expect(result.map((entry) => entry.event.player_id)).toEqual([
      "a",
      "a",
      "a",
    ]);
  });

  it("selection with no events yields an empty list (not an error)", () => {
    const timeline = mockTimeline();
    const result = filterTimelineByPlayers(timeline, new Set(["never-scored"]));
    expect(result).toEqual([]);
  });

  it("does not mutate the input timeline", () => {
    const timeline = mockTimeline();
    const before = timeline.length;
    filterTimelineByPlayers(timeline, new Set(["a"]));
    filterTimelineByPlayers(timeline, new Set());
    expect(timeline).toHaveLength(before);
  });
});