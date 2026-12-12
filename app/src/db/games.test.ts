// Games/roster repository unit tests (fake-indexeddb). Uniquely-named DBs
// per test; also asserts the score_events append-only surface is untouched.
import "fake-indexeddb/auto";

import { describe, expect, it } from "vitest";

import {
  createRepository,
  ScoreEventsDb,
  ScoreEventsRepository,
} from "./scoreEvents";
import { GamesRepository } from "./games";

let dbCounter = 0;
function freshDb(): ScoreEventsDb {
  return new ScoreEventsDb(`test-games-${dbCounter++}`);
}

describe("GamesRepository", () => {
  it("creates games and lists them newest-first", async () => {
    const repo = new GamesRepository(freshDb());
    const a = await repo.createGame("Old game");
    const b = await repo.createGame("New game");

    const games = await repo.listGames();
    expect(games.map((g) => g.id)).toEqual([b.id, a.id]);
    expect(games[0]).toMatchObject({ name: "New game", started: false });
  });

  it("adds, lists, renames, and removes players", async () => {
    const repo = new GamesRepository(freshDb());
    const game = await repo.createGame("Cards");

    const alice = await repo.addPlayer(game.id, "Alice");
    await repo.addPlayer(game.id, "Bob");

    let players = await repo.playersForGame(game.id);
    expect(players.map((p) => p.name).sort()).toEqual(["Alice", "Bob"]);

    await repo.renamePlayer(alice.id, "Alicia");
    players = await repo.playersForGame(game.id);
    expect(players.map((p) => p.name).sort()).toEqual(["Alicia", "Bob"]);

    await repo.removePlayer(alice.id);
    players = await repo.playersForGame(game.id);
    expect(players.map((p) => p.name)).toEqual(["Bob"]);
  });

  it("flips the started flag and fetches a single game", async () => {
    const repo = new GamesRepository(freshDb());
    const game = await repo.createGame("Yard game");
    await repo.setStarted(game.id, true);

    const fetched = await repo.getGame(game.id);
    expect(fetched?.started).toBe(true);
  });

  it("tracks last activity for resume (touchGame / lastStartedGame)", async () => {
    const db = freshDb();
    const repo = new GamesRepository(db);
    // Nothing in progress yet → no resume target.
    const idle = await repo.createGame("Idle");
    await expect(repo.lastStartedGame()).resolves.toBeUndefined();

    const older = await repo.createGame("Older");
    const newer = await repo.createGame("Newer");
    // createGame stamps Date.now(); force distinct created_at so the
    // fallback ordering is deterministic (same-ms creation would tie).
    await db.games.update(older.id, { created_at: 1_000 });
    await db.games.update(newer.id, { created_at: 2_000 });
    await repo.setStarted(older.id, true);
    await repo.setStarted(newer.id, true);
    // No last_active_at yet: fall back to created_at ordering.
    expect((await repo.lastStartedGame())?.id).toBe(newer.id);

    // Older game touched last → it becomes the resume target.
    await repo.touchGame(older.id);
    const resumed = await repo.lastStartedGame();
    expect(resumed?.id).toBe(older.id);
    expect(resumed?.last_active_at).toBeGreaterThan(0);

    // Started flag and other fields are untouched by touchGame.
    const fetched = await repo.getGame(older.id);
    expect(fetched?.started).toBe(true);
    expect(fetched?.name).toBe("Older");
    expect(idle.started).toBe(false);
  });

  it("keeps events intact across a simulated reload (fresh connection)", async () => {
    const dbName = `test-reload-${dbCounter++}`;
    const db1 = new ScoreEventsDb(dbName);
    const gamesRepo1 = new GamesRepository(db1);
    const eventsRepo1 = new ScoreEventsRepository(db1);
    const game = await gamesRepo1.createGame("Reload");
    await gamesRepo1.addPlayer(game.id, "Alice");
    await eventsRepo1.append({ game_id: game.id, player_id: "p1", delta: 5, kind: "add" });
    await eventsRepo1.append({ game_id: game.id, player_id: "p2", delta: 3, kind: "add" });
    const before = await eventsRepo1.eventsForGame(game.id);

    // "Page reload": a brand-new connection to the same store.
    const db2 = new ScoreEventsDb(dbName);
    const gamesRepo2 = new GamesRepository(db2);
    const eventsRepo2 = new ScoreEventsRepository(db2);
    expect(await eventsRepo2.eventsForGame(game.id)).toEqual(before);
    expect(await gamesRepo2.getGame(game.id)).toMatchObject({ name: "Reload" });
    expect((await gamesRepo2.playersForGame(game.id)).map((p) => p.name)).toEqual(["Alice"]);

    // Appending after "reload" continues the per-game seq without gaps.
    const next = await eventsRepo2.append({ game_id: game.id, player_id: "p1", delta: 1, kind: "add" });
    expect(next.seq).toBe(before.length + 1);
    expect((await eventsRepo2.eventsForGame(game.id)).map((e) => e.seq)).toEqual([1, 2, 3]);
  });

  it("keeps the score_events append-only surface untouched alongside games", async () => {
    const db = freshDb();
    const gamesRepo = new GamesRepository(db);
    const eventsRepo = new ScoreEventsRepository(db);
    const game = await gamesRepo.createGame("Mixed");
    await gamesRepo.addPlayer(game.id, "Alice");

    const event = await eventsRepo.append({
      game_id: game.id,
      player_id: "p1",
      delta: 5,
      kind: "add",
    });
    expect(event.seq).toBe(1);
    // Event-log repository still exposes only append + reads.
    const methods = Object.getOwnPropertyNames(
      Object.getPrototypeOf(eventsRepo),
    ).filter((k) => k !== "constructor");
    expect(methods.sort()).toEqual(["allEvents", "append", "eventsForGame"]);
  });

  it("finishGame sets finished and finished_at; no-op-safe on missing rows", async () => {
    const repo = new GamesRepository(freshDb());
    const game = await repo.createGame("Done game");
    await repo.setStarted(game.id, true);

    await repo.finishGame(game.id);
    const fetched = await repo.getGame(game.id);
    expect(fetched?.finished).toBe(true);
    expect(typeof fetched?.finished_at).toBe("number");
    expect(fetched!.finished_at!).toBeGreaterThan(0);
    // Other fields untouched.
    expect(fetched).toMatchObject({ name: "Done game", started: true });

    // Missing row: resolves without throwing (Dexie update affects 0 rows).
    await expect(repo.finishGame("no-such-game")).resolves.toBeUndefined();
  });

  it("deleteGame cascades completely: game + players + score_events all gone", async () => {
    const db = freshDb();
    const gamesRepo = new GamesRepository(db);
    const eventsRepo = new ScoreEventsRepository(db);
    const game = await gamesRepo.createGame("Doomed");
    const alice = await gamesRepo.addPlayer(game.id, "Alice");
    const bob = await gamesRepo.addPlayer(game.id, "Bob");
    await eventsRepo.append({ game_id: game.id, player_id: alice.id, delta: 5, kind: "add" });
    await eventsRepo.append({ game_id: game.id, player_id: bob.id, delta: 2, kind: "add" });

    // A second game's data must survive the cascade.
    const other = await gamesRepo.createGame("Survivor");
    const carol = await gamesRepo.addPlayer(other.id, "Carol");
    await eventsRepo.append({ game_id: other.id, player_id: carol.id, delta: 1, kind: "add" });

    // Only finished games are deletable — finish first (the real flow).
    await gamesRepo.finishGame(game.id);
    await gamesRepo.deleteGame(game.id);

    expect(await gamesRepo.getGame(game.id)).toBeUndefined();
    expect(await gamesRepo.playersForGame(game.id)).toEqual([]);
    expect(await eventsRepo.eventsForGame(game.id)).toEqual([]);
    // No orphaned rows anywhere in the three tables.
    expect((await db.players.toArray()).map((p) => p.name)).toEqual(["Carol"]);
    expect((await db.score_events.toArray()).map((e) => e.game_id)).toEqual([other.id]);

    // The other game is fully intact.
    expect(await gamesRepo.getGame(other.id)).toMatchObject({ name: "Survivor" });
    expect((await eventsRepo.eventsForGame(other.id)).length).toBe(1);
  });

  it("deleteGame refuses active (un-finished) and unknown games — no-op", async () => {
    const db = freshDb();
    const gamesRepo = new GamesRepository(db);
    const eventsRepo = new ScoreEventsRepository(db);
    const game = await gamesRepo.createGame("Still live");
    const alice = await gamesRepo.addPlayer(game.id, "Alice");
    await eventsRepo.append({ game_id: game.id, player_id: alice.id, delta: 3, kind: "add" });

    // Active game: guard makes this a no-op — nothing is deleted.
    await gamesRepo.deleteGame(game.id);
    expect(await gamesRepo.getGame(game.id)).toMatchObject({ name: "Still live" });
    expect((await eventsRepo.eventsForGame(game.id)).length).toBe(1);

    // Unknown id: also a no-op, resolves without throwing.
    await expect(gamesRepo.deleteGame("no-such-game")).resolves.toBeUndefined();
  });

  it("finished games are excluded from lastStartedGame()", async () => {
    const db = freshDb();
    const repo = new GamesRepository(db);
    const older = await repo.createGame("Older active");
    const newer = await repo.createGame("Newer, will finish");
    await db.games.update(older.id, { created_at: 1_000 });
    await db.games.update(newer.id, { created_at: 2_000 });
    await repo.setStarted(older.id, true);
    await repo.setStarted(newer.id, true);

    // Newer is the resume target while both are active.
    expect((await repo.lastStartedGame())?.id).toBe(newer.id);

    await repo.finishGame(newer.id);
    const resumed = await repo.lastStartedGame();
    expect(resumed?.id).toBe(older.id);

    // Finish the last one too → no resume target at all.
    await repo.finishGame(older.id);
    await expect(repo.lastStartedGame()).resolves.toBeUndefined();
  });
});

describe("createRepository (existing factory still works with v2 schema)", () => {
  it("appends events through a DB that also has games/players tables", async () => {
    const repo = createRepository(`test-create-repo-${dbCounter++}`);
    const e = await repo.append({
      game_id: "g",
      player_id: "p",
      delta: 1,
      kind: "add",
    });
    expect(e.seq).toBe(1);
  });
});
