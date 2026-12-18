// db/migrate.test.ts (game-templates PLAN §2/§3) — upgrade-path + legacy
// migration coverage, named explicitly so it is not stranded in a file a
// later task deletes (the v2→v3 upgrade test moved here from settings.test.ts
// in task 6, alongside the retired SettingsRepository coverage).
import "fake-indexeddb/auto";

import Dexie, { type Table } from "dexie";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Game, Player, ScoreEvent, Setting } from "../domain/types";
import { migrateLegacyQuickPicks, runBootMigration } from "./migrate";
import { ScoreEventsDb } from "./scoreEvents";
import { TemplatesRepository } from "./templates";

let dbCounter = 0;
function freshName(): string {
  return `test-migrate-${dbCounter++}`;
}

/** The pre-v4 schema (v1 + v2 + v3), used to seed the upgrade test. */
class V3Db extends Dexie {
  score_events!: Table<ScoreEvent, string>;
  games!: Table<Game, string>;
  players!: Table<Player, string>;
  settings!: Table<Setting, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      score_events: "id, game_id, player_id, seq",
    });
    this.version(2).stores({
      games: "id, created_at",
      players: "id, game_id",
    });
    this.version(3).stores({
      score_events: "id, game_id, player_id, seq",
      games: "id, created_at",
      players: "id, game_id",
      settings: "key",
    });
  }
}

/** Seed a v3-schema DB with a row in all four existing tables. */
async function seedV3(name: string): Promise<void> {
  const db = new V3Db(name);
  await db.games.add({
    id: "g1",
    name: "Seeded game",
    started: true,
    created_at: 1_000,
  });
  await db.players.add({ id: "p1", game_id: "g1", name: "Alice" });
  await db.score_events.add({
    id: "e1",
    game_id: "g1",
    player_id: "p1",
    delta: 5,
    kind: "add",
    seq: 1,
    ts: 2_000,
  });
  await db.settings.put({ key: "quick_picks", value: JSON.stringify([2, 4]) });
}

/** The pre-v3 schema (v1 + v2), used to seed the legacy upgrade test that
 * moved here from settings.test.ts in game-templates task 6. */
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

describe("v3 → v4 migration", () => {
  it("keeps all four pre-existing tables and their rows intact; templates usable after upgrade", async () => {
    const name = freshName();
    await seedV3(name);

    // Reopen under the v4 class → Dexie runs the upgrade.
    const db = new ScoreEventsDb(name);

    // Every pre-existing row survives the upgrade, verbatim.
    expect(await db.games.toArray()).toEqual([
      { id: "g1", name: "Seeded game", started: true, created_at: 1_000 },
    ]);
    expect(await db.players.toArray()).toEqual([
      { id: "p1", game_id: "g1", name: "Alice" },
    ]);
    expect(await db.score_events.toArray()).toEqual([
      {
        id: "e1",
        game_id: "g1",
        player_id: "p1",
        delta: 5,
        kind: "add",
        seq: 1,
        ts: 2_000,
      },
    ]);
    expect(await db.settings.toArray()).toEqual([
      { key: "quick_picks", value: "[2,4]" },
    ]);

    // The new templates table exists and is usable.
    expect(await db.templates.count()).toBe(0);
    const repo = new TemplatesRepository(db);
    const saved = await repo.save({
      name: "Probe",
      quick_picks: [7],
      leader_rule: "low",
    });
    expect(await repo.get(saved.id)).toMatchObject({
      name: "Probe",
      quick_picks: [7],
      leader_rule: "low",
    });
  });
});

describe("migrateLegacyQuickPicks", () => {
  it("valid stored row → 'My picks' template (stored picks, leader high) + row deleted", async () => {
    const db = new ScoreEventsDb(freshName());
    await db.settings.put({ key: "quick_picks", value: JSON.stringify([2, -4]) });

    await migrateLegacyQuickPicks(db);

    const templates = await db.templates.toArray();
    expect(templates).toHaveLength(1);
    expect(templates[0]).toMatchObject({
      name: "My picks",
      quick_picks: [2, -4],
      leader_rule: "high",
    });
    expect(templates[0]?.id).toBeTruthy();
    expect(templates[0]?.created_at).toBe(templates[0]?.updated_at);
    // The settings row is gone — that deletion is what makes re-runs no-ops.
    expect(await db.settings.get("quick_picks")).toBeUndefined();
  });

  it("malformed JSON → row deleted, nothing created", async () => {
    const db = new ScoreEventsDb(freshName());
    await db.settings.put({ key: "quick_picks", value: "not-json" });

    await migrateLegacyQuickPicks(db);

    expect(await db.settings.get("quick_picks")).toBeUndefined();
    expect(await db.templates.count()).toBe(0);
  });

  it("valid JSON of the wrong shape → row deleted, nothing created", async () => {
    const badValues = [
      JSON.stringify([0]), // zero entries
      JSON.stringify([]), // empty list
      JSON.stringify("nope"), // not a list
      JSON.stringify({ a: 1 }), // object, not a list
      JSON.stringify([1, "x"]), // non-integer entries
    ];
    for (const value of badValues) {
      const db = new ScoreEventsDb(freshName());
      await db.settings.put({ key: "quick_picks", value });

      await migrateLegacyQuickPicks(db);

      expect(await db.settings.get("quick_picks")).toBeUndefined();
      expect(await db.templates.count()).toBe(0);
    }
  });

  it("absent row → no-op", async () => {
    const db = new ScoreEventsDb(freshName());
    await expect(migrateLegacyQuickPicks(db)).resolves.toBeUndefined();
    expect(await db.templates.count()).toBe(0);
  });

  it("is idempotent: a double run creates exactly one template", async () => {
    const db = new ScoreEventsDb(freshName());
    await db.settings.put({ key: "quick_picks", value: JSON.stringify([3]) });

    await migrateLegacyQuickPicks(db);
    await migrateLegacyQuickPicks(db); // second run: row gone → no-op

    const templates = await db.templates.toArray();
    expect(templates).toHaveLength(1);
    expect(templates[0]).toMatchObject({ name: "My picks", quick_picks: [3] });
  });

  it("leaves unrelated settings rows untouched", async () => {
    const db = new ScoreEventsDb(freshName());
    await db.settings.put({ key: "quick_picks", value: JSON.stringify([3]) });
    await db.settings.put({ key: "some_future_setting", value: '"keep"' });

    await migrateLegacyQuickPicks(db);

    expect(await db.settings.get("quick_picks")).toBeUndefined();
    expect(await db.settings.get("some_future_setting")).toEqual({
      key: "some_future_setting",
      value: '"keep"',
    });
  });
});

describe("runBootMigration — throw path (app still renders, row remains for retry)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("catches + logs a failing migration, resolves (app renders), row remains for retry", async () => {
    const db = new ScoreEventsDb(freshName());
    await db.settings.put({
      key: "quick_picks",
      value: JSON.stringify([1, 5, 10]),
    });

    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    // Simulate a storage-layer failure: the migration's transaction throws.
    vi.spyOn(db, "transaction").mockImplementation(() => {
      throw new Error("IDB unavailable");
    });

    // runBootMigration must NOT throw — the app still renders (no brick).
    await expect(runBootMigration(db)).resolves.toBeUndefined();
    expect(errSpy).toHaveBeenCalled();

    // The settings row remains (nothing was deleted) → retried next boot.
    expect(await db.settings.get("quick_picks")).toBeDefined();
    expect(await db.templates.count()).toBe(0);
  });

  it("retries successfully on the next boot once the failure clears", async () => {
    const db = new ScoreEventsDb(freshName());
    await db.settings.put({ key: "quick_picks", value: JSON.stringify([2, 3]) });

    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const txSpy = vi.spyOn(db, "transaction").mockImplementation(() => {
      throw new Error("IDB unavailable");
    });

    // Boot 1: migration fails; the row is left in place.
    await runBootMigration(db);
    expect(await db.settings.get("quick_picks")).toBeDefined();

    // Boot 2: the failure clears; the idempotent migration now succeeds.
    txSpy.mockRestore();
    await runBootMigration(db);

    expect(errSpy).toHaveBeenCalledTimes(1); // only the failed boot logged
    expect(await db.settings.get("quick_picks")).toBeUndefined(); // row gone
    const templates = await db.templates.toArray();
    expect(templates).toHaveLength(1);
    expect(templates[0]).toMatchObject({
      name: "My picks",
      quick_picks: [2, 3],
      leader_rule: "high",
    });
  });
});

describe("v2 → v4 upgrade (legacy coverage moved from settings.test.ts)", () => {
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

    // Reopen under the current class → Dexie runs every upgrade step
    // (v2→v3 adds settings, v3→v4 adds templates).
    const db = new ScoreEventsDb(name);
    expect(await db.games.toArray()).toEqual([
      { id: "g1", name: "Seeded game", started: true, created_at: 1_000 },
    ]);
    expect(await db.players.toArray()).toEqual([
      { id: "p1", game_id: "g1", name: "Alice" },
    ]);
    const events = await db.score_events.toArray();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ id: "e1", delta: 5, seq: 1 });

    // The later tables exist and are usable (raw access — the original
    // test's SettingsRepository probe is retired with the settings code;
    // D-15: the settings table stays as the migration source).
    expect(await db.settings.count()).toBe(0);
    await db.settings.put({ key: "quick_picks", value: JSON.stringify([2]) });
    expect(await db.settings.get("quick_picks")).toEqual({
      key: "quick_picks",
      value: "[2]",
    });
    expect(await db.templates.count()).toBe(0);
  });
});
