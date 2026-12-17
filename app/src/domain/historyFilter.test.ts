import { describe, expect, it } from "vitest";

import {
  annotateTimeline,
  filterTimelineByPlayers,
  filterTimelineByRounds,
  groupTimelineByRound,
} from "./historyFilter";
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

// Rounds mock (prototype 03's mandated shape, trimmed): rounds 1–3; b's
// seq-4 undo is CROSS-ROUND — recorded in Round 2, undoing b's Round-1 +5.
// c only scores in Round 3 (used for zero-group-omission checks).
function roundMockTimeline() {
  return replay([
    ev({ player_id: "a", delta: 10, seq: 1, round: 1 }),
    ev({ player_id: "b", delta: 5, seq: 2, round: 1 }),
    ev({ player_id: "a", delta: 5, seq: 3, round: 1 }),
    ev({ player_id: "b", delta: -5, kind: "undo", seq: 4, round: 2 }),
    ev({ player_id: "a", delta: 5, seq: 5, round: 2 }),
    ev({ player_id: "c", delta: 7, seq: 6, round: 3 }),
  ]).timeline;
}

describe("annotateTimeline — cross-round undo note data (D-23)", () => {
  it("flags an undo recorded in a different round than the event it undoes", () => {
    const annotated = annotateTimeline(roundMockTimeline());
    const bySeq = new Map(annotated.map((e) => [e.event.seq, e]));
    // seq 4: b's Round-2 undo of b's Round-1 +5 → the "(Round N)" note
    // points at Round 1, the round the undone event belongs to.
    expect(bySeq.get(4)?.undoneRound).toBe(1);
    // Every other entry carries no note.
    for (const seq of [1, 2, 3, 5, 6]) {
      expect(bySeq.get(seq)?.undoneRound).toBeUndefined();
    }
  });

  it("pairs an undo with the player's LATEST prior event, any kind", () => {
    const annotated = annotateTimeline(
      replay([
        ev({ player_id: "a", delta: 3, seq: 1, round: 1 }),
        ev({ player_id: "a", delta: 2, kind: "correct", seq: 2, round: 2 }),
        ev({ player_id: "a", delta: -2, kind: "undo", seq: 3, round: 3 }),
      ]).timeline,
    );
    // The undo compensates the correct (Round 2), not the older add.
    expect(annotated[2].undoneRound).toBe(2);
  });

  it("pairs per player — another player's newer events are never undone", () => {
    const annotated = annotateTimeline(
      replay([
        ev({ player_id: "a", delta: 4, seq: 1, round: 1 }),
        ev({ player_id: "b", delta: 9, seq: 2, round: 3 }),
        ev({ player_id: "a", delta: -4, kind: "undo", seq: 3, round: 2 }),
      ]).timeline,
    );
    expect(annotated[2].undoneRound).toBe(1);
  });

  it("same-round undos carry no note", () => {
    const annotated = annotateTimeline(
      replay([
        ev({ player_id: "a", delta: 3, seq: 1, round: 2 }),
        ev({ player_id: "a", delta: -3, kind: "undo", seq: 2, round: 2 }),
      ]).timeline,
    );
    expect(annotated[1].undoneRound).toBeUndefined();
  });

  it("legacy events without round count as Round 1 for pairing", () => {
    const annotated = annotateTimeline(
      replay([
        ev({ player_id: "a", delta: 5, seq: 1 }), // legacy → Round 1
        ev({ player_id: "a", delta: -5, kind: "undo", seq: 2, round: 2 }),
      ]).timeline,
    );
    expect(annotated[1].undoneRound).toBe(1);
  });

  it("an undo with no prior event for its player carries no note (defensive)", () => {
    const annotated = annotateTimeline(
      replay([
        ev({ player_id: "a", delta: 1, seq: 1, round: 1 }),
        ev({ player_id: "ghost", delta: -1, kind: "undo", seq: 2, round: 2 }),
      ]).timeline,
    );
    expect(annotated[1].undoneRound).toBeUndefined();
  });

  it("is pure: does not mutate input and keeps the same event references", () => {
    const timeline = roundMockTimeline();
    const snapshot = timeline.map((e) => ({ ...e }));
    const annotated = annotateTimeline(timeline);
    expect(timeline).toEqual(snapshot);
    annotated.forEach((entry, i) => {
      expect(entry.event).toBe(timeline[i].event);
      expect(entry.totalAfter).toBe(timeline[i].totalAfter);
    });
  });
});

describe("filterTimelineByRounds", () => {
  it("empty selection returns all entries (default = full timeline)", () => {
    const timeline = roundMockTimeline();
    const result = filterTimelineByRounds(timeline, new Set());
    expect(result).toEqual(timeline);
    expect(result).toHaveLength(timeline.length);
  });

  it("keeps only entries of the selected rounds, in order", () => {
    const timeline = roundMockTimeline();
    const result = filterTimelineByRounds(timeline, new Set([2]));
    expect(result.map((entry) => entry.event.seq)).toEqual([4, 5]);
  });

  it("events without round match Round 1 (legacy fallback)", () => {
    const timeline = replay([
      ev({ player_id: "a", delta: 1, seq: 1 }), // legacy → Round 1
      ev({ player_id: "a", delta: 2, seq: 2, round: 2 }),
    ]).timeline;
    expect(
      filterTimelineByRounds(timeline, new Set([1])).map((e) => e.event.seq),
    ).toEqual([1]);
    expect(
      filterTimelineByRounds(timeline, new Set([2])).map((e) => e.event.seq),
    ).toEqual([2]);
  });

  it("ignores unknown rounds (a selection matching nothing yields an empty list)", () => {
    const timeline = roundMockTimeline();
    expect(filterTimelineByRounds(timeline, new Set([99]))).toEqual([]);
    // Unknown mixed with known: the unknown simply contributes nothing.
    expect(
      filterTimelineByRounds(timeline, new Set([3, 99])).map((e) => e.event.seq),
    ).toEqual([6]);
  });

  it("ANDs with filterTimelineByPlayers in either order", () => {
    const timeline = roundMockTimeline();
    const rounds = new Set([1, 2]);
    const players = new Set(["b"]);
    const byRoundThenPlayer = filterTimelineByPlayers(
      filterTimelineByRounds(timeline, rounds),
      players,
    );
    const byPlayerThenRound = filterTimelineByRounds(
      filterTimelineByPlayers(timeline, players),
      rounds,
    );
    // b's events: seq 2 (Round 1), 4 (Round 2) — b has no Round-3 events.
    expect(byRoundThenPlayer.map((e) => e.event.seq)).toEqual([2, 4]);
    expect(byPlayerThenRound.map((e) => e.event.seq)).toEqual([2, 4]);
  });

  it("preserves totalAfter from the full replay and does not mutate input", () => {
    const timeline = roundMockTimeline();
    const before = timeline.length;
    const result = filterTimelineByRounds(timeline, new Set([2]));
    expect(result.map((e) => e.totalAfter)).toEqual(
      timeline
        .filter((e) => e.event.round === 2)
        .map((e) => e.totalAfter),
    );
    expect(timeline).toHaveLength(before);
  });

  it("carries undo-note annotations through unchanged (annotate BEFORE filtering)", () => {
    const annotated = annotateTimeline(roundMockTimeline());
    const visible = filterTimelineByRounds(annotated, new Set([2]));
    expect(visible.map((e) => e.event.seq)).toEqual([4, 5]);
    // The cross-round note survives even though the undone Round-1 event
    // itself is filtered out of this view.
    expect(visible[0].undoneRound).toBe(1);
  });
});

describe("groupTimelineByRound", () => {
  it("groups newest-first, events newest-first within each group, with counts", () => {
    const groups = groupTimelineByRound(roundMockTimeline());
    expect(groups.map((g) => g.round)).toEqual([3, 2, 1]);
    expect(groups.map((g) => g.count)).toEqual([1, 2, 3]);
    expect(
      groups.map((g) => g.entries.map((e) => e.event.seq)),
    ).toEqual([[6], [5, 4], [3, 2, 1]]);
    // count is the "M" in the "Round N · M events" header: agrees with length.
    for (const g of groups) {
      expect(g.count).toBe(g.entries.length);
    }
  });

  it("groups events without round under Round 1", () => {
    const groups = groupTimelineByRound(
      replay([
        ev({ player_id: "a", delta: 1, seq: 1 }), // legacy → Round 1
        ev({ player_id: "b", delta: 2, seq: 2, round: 2 }),
        ev({ player_id: "a", delta: 3, seq: 3 }), // legacy → Round 1
      ]).timeline,
    );
    expect(groups.map((g) => g.round)).toEqual([2, 1]);
    expect(groups[1].entries.map((e) => e.event.seq)).toEqual([3, 1]);
    expect(groups[1].count).toBe(2);
  });

  it("omits groups with zero entries under the player filter", () => {
    const timeline = roundMockTimeline();
    // Player a scores in Rounds 1–2 only; c's Round-3 event is invisible.
    const groups = groupTimelineByRound(
      filterTimelineByPlayers(timeline, new Set(["a"])),
    );
    expect(groups.map((g) => g.round)).toEqual([2, 1]);
    expect(groups.some((g) => g.round === 3)).toBe(false);
  });

  it("omits groups with zero entries under the round filter", () => {
    const groups = groupTimelineByRound(
      filterTimelineByRounds(roundMockTimeline(), new Set([1, 3])),
    );
    expect(groups.map((g) => g.round)).toEqual([3, 1]);
    expect(groups.some((g) => g.round === 2)).toBe(false);
  });

  it("combined player AND round filters still omit emptied groups", () => {
    const timeline = roundMockTimeline();
    // Rounds 1–2 kept, but only player c is visible — c has no Round-1/2
    // events, so NOTHING groups at all (no zero-entry headers).
    const groups = groupTimelineByRound(
      filterTimelineByPlayers(
        filterTimelineByRounds(timeline, new Set([1, 2])),
        new Set(["c"]),
      ),
    );
    expect(groups).toEqual([]);
  });

  it("an empty timeline groups to no groups", () => {
    expect(groupTimelineByRound([])).toEqual([]);
  });

  it("carries cross-round undo note data through grouping", () => {
    const groups = groupTimelineByRound(annotateTimeline(roundMockTimeline()));
    const roundTwo = groups.find((g) => g.round === 2)!;
    const undoEntry = roundTwo.entries.find((e) => e.event.seq === 4)!;
    expect(undoEntry.undoneRound).toBe(1);
  });

  it("is pure: does not mutate the input timeline", () => {
    const timeline = roundMockTimeline();
    const snapshot = timeline.map((e) => ({ ...e }));
    groupTimelineByRound(timeline);
    expect(timeline).toEqual(snapshot);
  });
});