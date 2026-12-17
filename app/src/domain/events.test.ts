import { describe, expect, it } from "vitest";

import { buildCorrectEvent, buildUndoEvent } from "./events";
import { QUICK_PICK_INCREMENT_DEFAULTS } from "./quickPick";
import type { ScoreEvent } from "./types";

describe("buildCorrectEvent", () => {
  it("stores the signed diff between desired and derived totals", () => {
    const event = buildCorrectEvent("p1", "g1", 7, 10, 100);
    expect(event).toEqual({
      game_id: "g1",
      player_id: "p1",
      delta: 3,
      kind: "correct",
      ts: 100,
    });
  });

  it("can correct downward too (negative diff)", () => {
    const event = buildCorrectEvent("p1", "g1", 10, 4, 100);
    expect(event.delta).toBe(-6);
  });
});

describe("buildUndoEvent", () => {
  const latest: ScoreEvent = {
    id: "e1",
    game_id: "g1",
    player_id: "p1",
    delta: 7,
    kind: "correct",
    seq: 2,
    ts: 100,
  };

  it("compensates the latest event of any kind with its negation", () => {
    expect(buildUndoEvent(latest, 200)).toEqual({
      game_id: "g1",
      player_id: "p1",
      delta: -7,
      kind: "undo",
      ts: 200,
    });
  });
});

describe("buildCorrectEvent — round stamping (D-23 rounds)", () => {
  it("carries the given round onto the event", () => {
    const event = buildCorrectEvent("p1", "g1", 7, 10, 100, 3);
    expect(event.round).toBe(3);
    // The rest of the event is unchanged by the optional stamp.
    expect(event).toMatchObject({
      game_id: "g1",
      player_id: "p1",
      delta: 3,
      kind: "correct",
      ts: 100,
    });
  });

  it("omits the round field entirely when none is given (legacy shape)", () => {
    const event = buildCorrectEvent("p1", "g1", 7, 10, 100);
    expect(event).not.toHaveProperty("round");
  });
});

describe("buildUndoEvent — round stamping (D-23 rounds)", () => {
  const legacyLatest: ScoreEvent = {
    id: "e1",
    game_id: "g1",
    player_id: "p1",
    delta: 7,
    kind: "correct",
    seq: 2,
    ts: 100,
  };
  // A Round-1 event being undone DURING Round 2: the undo is stamped with
  // the round it is recorded in (2), never with the undone event's round.
  const roundOneLatest: ScoreEvent = {
    ...legacyLatest,
    round: 1,
  };

  it("stamps the round the undo is recorded in, not the undone event's round", () => {
    const event = buildUndoEvent(roundOneLatest, 200, 2);
    expect(event.round).toBe(2);
    expect(event.delta).toBe(-7);
    expect(event.kind).toBe("undo");
  });

  it("works with a legacy undone event that lacks round", () => {
    const event = buildUndoEvent(legacyLatest, 200, 1);
    expect(event.round).toBe(1);
  });

  it("omits the round field when none is given (legacy shape)", () => {
    const event = buildUndoEvent(legacyLatest, 200);
    expect(event).not.toHaveProperty("round");
  });
});

describe("quick-pick increment defaults", () => {
  it("defaults to [1, 5, 10]", () => {
    expect(QUICK_PICK_INCREMENT_DEFAULTS).toEqual([1, 5, 10]);
  });
});