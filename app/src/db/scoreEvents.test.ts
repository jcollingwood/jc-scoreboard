// Repository unit tests run against fake-indexeddb (approved dev dep,
// PLAN.md). Each test uses a uniquely-named database.
import "fake-indexeddb/auto";

import { beforeEach, describe, expect, it } from "vitest";

import { createRepository, ScoreEventsRepository } from "./scoreEvents";
import type { ScoreEvent } from "../domain/types";

let dbCounter = 0;
function freshRepo(): ScoreEventsRepository {
  return createRepository(`test-${dbCounter++}`);
}

describe("ScoreEventsRepository (append-only)", () => {
  let repo: ScoreEventsRepository;

  beforeEach(() => {
    repo = freshRepo();
  });

  it("exposes append and reads only — no update/delete surface exists", () => {
    const methodNames = Object.getOwnPropertyNames(
      Object.getPrototypeOf(repo),
    ).filter((k) => k !== "constructor");
    expect(methodNames.sort()).toEqual(["allEvents", "append", "eventsForGame"]);
    for (const forbidden of ["update", "delete", "put", "bulkDelete", "clear"]) {
      expect(repo[forbidden as keyof ScoreEventsRepository]).toBeUndefined();
    }
  });

  it("append assigns unique ids and per-game monotonic seq", async () => {
    const e1 = await repo.append({
      game_id: "g1",
      player_id: "p1",
      delta: 3,
      kind: "add",
    });
    const e2 = await repo.append({
      game_id: "g1",
      player_id: "p2",
      delta: 5,
      kind: "add",
    });
    const other = await repo.append({
      game_id: "g2",
      player_id: "p1",
      delta: 1,
      kind: "add",
    });

    expect(e1.id).toBeTruthy();
    expect(new Set([e1.id, e2.id, other.id]).size).toBe(3);
    expect(e1.seq).toBe(1);
    expect(e2.seq).toBe(2);
    expect(other.seq).toBe(1); // seq is per-game
    expect(e1.ts).toBeGreaterThan(0);
  });

  it("never mutates previously stored rows when appending more", async () => {
    const first = await repo.append({
      game_id: "g1",
      player_id: "p1",
      delta: 3,
      kind: "add",
    });
    const second = await repo.append({
      game_id: "g1",
      player_id: "p1",
      delta: -2,
      kind: "correct",
    });
    const snapshot = (await repo.allEvents()).map((e) => ({ ...e }));

    await repo.append({
      game_id: "g1",
      player_id: "p1",
      delta: 10,
      kind: "add",
    });

    const after = await repo.allEvents();
    expect(after).toHaveLength(3);
    // The two original rows are byte-identical to their snapshot:
    // immutability of stored events across subsequent appends.
    expect(after[0]).toEqual(snapshot[0]);
    expect(after[1]).toEqual(snapshot[1]);
    expect(after[0].id).toBe(first.id);
    expect(after[1].id).toBe(second.id);
    expect(after[0].seq).toBe(1);
    expect(after[1].seq).toBe(2);
  });

  it("serializes concurrent appends to distinct consecutive seqs", async () => {
    const appends = Array.from({ length: 10 }, (_, i) =>
      repo.append({
        game_id: "g1",
        player_id: `p${i}`,
        delta: 1,
        kind: "add",
      }),
    );
    const events = await Promise.all(appends);
    const seqs = events.map((e) => e.seq).sort((a, b) => a - b);
    expect(seqs).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(new Set(events.map((e) => e.id)).size).toBe(10);
  });

  it("append persists the round it is given (D-23 stamping)", async () => {
    const e = await repo.append({
      game_id: "g1",
      player_id: "p1",
      delta: 3,
      kind: "add",
      round: 3,
    });
    expect(e.round).toBe(3);
    // The stamp is on the STORED row, not just the returned object.
    const stored = await repo.eventsForGame("g1");
    expect(stored[0].round).toBe(3);
  });

  it("append without a round stores no round field (legacy shape)", async () => {
    const e = await repo.append({
      game_id: "g1",
      player_id: "p1",
      delta: 3,
      kind: "add",
    });
    expect(e).not.toHaveProperty("round");
    const stored = await repo.eventsForGame("g1");
    expect(stored[0]).not.toHaveProperty("round");
  });

  it("keeps per-event rounds distinct across appends in one game", async () => {
    await repo.append({
      game_id: "g1",
      player_id: "p1",
      delta: 1,
      kind: "add",
      round: 1,
    });
    await repo.append({
      game_id: "g1",
      player_id: "p2",
      delta: 2,
      kind: "add",
      round: 2,
    });
    // A Round-2 undo of a Round-1 event is stamped with its recording round
    // (D-23 semantics), and a legacy-style append carries no round at all.
    await repo.append({
      game_id: "g1",
      player_id: "p1",
      delta: -1,
      kind: "undo",
      round: 2,
    });
    await repo.append({
      game_id: "g1",
      player_id: "p1",
      delta: 5,
      kind: "add",
    });

    const g1 = await repo.eventsForGame("g1");
    expect(g1.map((e) => e.round)).toEqual([1, 2, 2, undefined]);
    expect(g1[3]).not.toHaveProperty("round");
  });

  it("eventsForGame returns the game's log in seq order, isolated per game", async () => {
    await repo.append({
      game_id: "g1",
      player_id: "p1",
      delta: 1,
      kind: "add",
      ts: 2,
    });
    await repo.append({
      game_id: "g2",
      player_id: "p1",
      delta: 99,
      kind: "add",
    });
    await repo.append({
      game_id: "g1",
      player_id: "p2",
      delta: 2,
      kind: "add",
      ts: 1,
    });

    const g1 = await repo.eventsForGame("g1");
    expect(g1.map((e: ScoreEvent) => e.seq)).toEqual([1, 2]);
    expect(g1.map((e: ScoreEvent) => e.delta)).toEqual([1, 2]);
    expect((await repo.eventsForGame("g2")).map((e) => e.delta)).toEqual([99]);
    expect(await repo.eventsForGame("nope")).toEqual([]);
  });
});