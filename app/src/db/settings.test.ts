// SettingsRepository unit tests (fake-indexeddb), incl. the v2→v3 migration
// path: seed a DB at the old schema, reopen under ScoreEventsDb (v3), and
// assert all three original tables survive with rows intact (plan-review B1).
import "fake-indexeddb/auto";

import Dexie, { type Table } from "dexie";
import { describe, expect, it } from "vitest";

import { QUICK_PICK_INCREMENT_DEFAULTS } from "../domain/quickPick";
import type { Game, Player, ScoreEvent } from "../domain/types";
import { SettingsRepository } from "./settings";
import { ScoreEventsDb } from "./scoreEvents";

let dbCounter = 0;
function freshName(): string {
  return `test-settings-${dbCounter++}`;
}

/** The pre-v3 schema (v1 + v2), used to seed the migration test. */
class V2Db extends Dexie {
  score_events!: Table<ScoreEvent, string>;
  games!: Table<Game, string>;
  players!: Table<Player, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      score_events: "id, game_id, player_id, seq",
    });
    this.version(2).stores({
      games: "id, created_at",
      players: "id, game_id",
    });
  }
}

describe("SettingsRepository", () => {
  it("falls back to defaults when no setting is stored", async () => {
    const repo = new SettingsRepository(new ScoreEventsDb(freshName()));
    expect(await repo.getQuickPicks()).toEqual([...QUICK_PICK_INCREMENT_DEFAULTS]);
  });

  it("round-trips set/get for quick picks", async () => {
    const repo = new SettingsRepository(new ScoreEventsDb(freshName()));
    await repo.setQuickPicks([2, 3]);
    expect(await repo.getQuickPicks()).toEqual([2, 3]);

    // Upsert: setting again replaces the stored value.
    await repo.setQuickPicks([10]);
    expect(await repo.getQuickPicks()).toEqual([10]);

    // Negative values are allowed (penalty picks, PLAN §2) and round-trip.
    await repo.setQuickPicks([2, -5]);
    expect(await repo.getQuickPicks()).toEqual([2, -5]);
  });

  it("falls back to defaults when the stored value is invalid", async () => {
    const db = new ScoreEventsDb(freshName());
    const repo = new SettingsRepository(db);

    // Malformed JSON.
    await db.settings.put({ key: "quick_picks", value: "not-json" });
    expect(await repo.getQuickPicks()).toEqual([...QUICK_PICK_INCREMENT_DEFAULTS]);

    // Valid JSON, wrong shape (non-integer / zero entries — negatives are
    // now valid, so only the zero entry makes this list invalid).
    await db.settings.put({ key: "quick_picks", value: JSON.stringify([0]) });
    expect(await repo.getQuickPicks()).toEqual([...QUICK_PICK_INCREMENT_DEFAULTS]);
    await db.settings.put({ key: "quick_picks", value: JSON.stringify(["a"]) });
    expect(await repo.getQuickPicks()).toEqual([...QUICK_PICK_INCREMENT_DEFAULTS]);
    await db.settings.put({ key: "quick_picks", value: JSON.stringify([0, -1]) });
    expect(await repo.getQuickPicks()).toEqual([...QUICK_PICK_INCREMENT_DEFAULTS]);

    // A valid stored list wins over the fallback.
    await repo.setQuickPicks([4]);
    expect(await repo.getQuickPicks()).toEqual([4]);
  });
});

describe("v2 → v3 migration", () => {
  it("keeps all three original tables and their rows intact", async () => {
    const name = freshName();

    // Seed a DB at the old (pre-settings) schema with rows in every table.
    const oldDb = new V2Db(name);
    await oldDb.games.add({
      id: "g1",
      name: "Seeded game",
      started: true,
      created_at: 1_000,
    });
    await oldDb.players.add({ id: "p1", game_id: "g1", name: "Alice" });
    await oldDb.score_events.add({
      id: "e1",
      game_id: "g1",
      player_id: "p1",
      delta: 5,
      kind: "add",
      seq: 1,
      ts: 2_000,
    });

    // Reopen under the v3 class → Dexie runs the upgrade.
    const db = new ScoreEventsDb(name);
    expect(await db.games.toArray()).toEqual([
      { id: "g1", name: "Seeded game", started: true, created_at: 1_000 },
    ]);
    expect(await db.players.toArray()).toEqual([{ id: "p1", game_id: "g1", name: "Alice" }]);
    const events = await db.score_events.toArray();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ id: "e1", delta: 5, seq: 1 });

    // The new table exists and is usable.
    expect(await db.settings.count()).toBe(0);
    const repo = new SettingsRepository(db);
    await repo.setQuickPicks([2]);
    expect(await repo.getQuickPicks()).toEqual([2]);
  });
});
