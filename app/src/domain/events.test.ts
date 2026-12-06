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

describe("quick-pick increment defaults", () => {
  it("defaults to [1, 5, 10]", () => {
    expect(QUICK_PICK_INCREMENT_DEFAULTS).toEqual([1, 5, 10]);
  });
});