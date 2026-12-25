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
import type { Game, LeaderRule, RosterEntry } from "../domain/types";

let dbCounter = 0;
function freshDb(): ScoreEventsDb {
  return new ScoreEventsDb(`test-games-${dbCounter++}`);
}

/** Wraps the repo call so each test spells out only what it is ABOUT:
 * leader rule defaults to "high", allow_negative to the ALLOW default
 * (D-26), templateId stays omitted. Pass `opts` to override. */
function createGame(
  repo: GamesRepository,
  name: string,
  quickPicks: number[],
  players: readonly RosterEntry[] = [],
  opts: {
    leaderRule?: LeaderRule;
    allowNegative?: boolean;
    templateId?: string;
    startingScore?: number;
    customDelta?: boolean;
  } = {},
): Promise<Game> {
  return repo.createStartedGame(
    name,
    quickPicks,
    players,
    opts.leaderRule ?? "high",
    opts.allowNegative ?? true,
    opts.templateId,
    opts.startingScore,
    opts.customDelta,
  );
}

describe("GamesRepository", () => {
  it("createStartedGame creates the row + roster in one transaction (all-or-nothing)", async () => {
    const db = freshDb();
    const repo = new GamesRepository(db);
    // Single transaction call verified by code review (same convention as
    // v1-refinements task 1); here we assert the observable result.
    const game = await createGame(
      repo,
      "Darts",
      [1, 5, -5],
      [{ name: "Alice" }, { name: "Bob" }],
    );

    // Row is born started:true with quick_picks stored (incl. negatives).
    expect(game).toMatchObject({ name: "Darts", started: true });
    expect(typeof game.created_at).toBe("number");
    const fetched = await repo.getGame(game.id);
    expect(fetched?.started).toBe(true);
    expect(fetched?.quick_picks).toEqual([1, 5, -5]);

    // All players present in the same transaction.
    const players = await repo.playersForGame(game.id);
    expect(players.map((p) => p.name)).toEqual(["Alice", "Bob"]);

    // Sibling-game isolation: a second game's roster is untouched.
    const other = await createGame(repo, "Cards", [2, -3], [{ name: "Cara" }]);
    expect((await repo.playersForGame(other.id)).map((p) => p.name)).toEqual(["Cara"]);
    expect(await db.players.count()).toBe(3);
  });

  it("createStartedGame records optional template_id provenance (game-templates)", async () => {
    const db = freshDb();
    const repo = new GamesRepository(db);
    const templated = await createGame(
      repo, "League", [1, 5], [{ name: "Alice" }],
      { templateId: "tpl-1" },
    );
    expect(templated.template_id).toBe("tpl-1");
    // Provenance survives the round trip…
    expect((await repo.getGame(templated.id))?.template_id).toBe("tpl-1");
    // …and the field stays ABSENT (not undefined-valued) when omitted.
    const plain = await createGame(repo, "Casual", [1, 5], [{ name: "Bob" }]);
    const storedPlain = await repo.getGame(plain.id);
    expect(storedPlain !== undefined && "template_id" in storedPlain).toBe(
      false,
    );
  });

  it("createStartedGame persists the leader rule and per-player colors (game-config)", async () => {
    const repo = new GamesRepository(freshDb());
    const game = await createGame(
      repo,
      "Color Night",
      [1, 5, 10],
      [
        { name: "Alice", color: "green" },
        { name: "Bob", color: "purple" },
        { name: "Cara" }, // no color chosen → field stays absent (legacy-style)
      ],
      { leaderRule: "low" },
    );

    // Leader rule is stored on the row (Classic callers pass "high").
    expect((await repo.getGame(game.id))?.leader_rule).toBe("low");

    // Colors ride along on the player rows; an absent color stays absent
    // (the UI falls back to index-cycling for such rows).
    const byName = Object.fromEntries(
      (await repo.playersForGame(game.id)).map((p) => [p.name, p]),
    );
    expect(byName["Alice"]?.color).toBe("green");
    expect(byName["Bob"]?.color).toBe("purple");
    expect(byName["Cara"]).not.toHaveProperty("color");
  });

  it("createStartedGame persists starting_score when given (even 0), absent when omitted (starting-score)", async () => {
    const repo = new GamesRepository(freshDb());

    const given = await createGame(repo, "Handicap", [1], [], {
      startingScore: 20,
    });
    expect(given.starting_score).toBe(20);
    expect((await repo.getGame(given.id))?.starting_score).toBe(20);

    // Explicit 0 is persisted (the always-snapshot treatment of
    // quick_picks/leader_rule/allow_negative) — NOT treated as omitted.
    const zero = await createGame(repo, "Zero Start", [1], [], {
      startingScore: 0,
    });
    expect(zero.starting_score).toBe(0);
    expect((await repo.getGame(zero.id))?.starting_score).toBe(0);

    // Omitted → the field stays ABSENT (legacy shape; readers resolve 0
    // via effectiveStartingScore).
    const omitted = await createGame(repo, "Legacy Start", [1], []);
    const stored = await repo.getGame(omitted.id);
    expect(stored !== undefined && "starting_score" in stored).toBe(false);
  });

  it("createStartedGame persists negative starting scores verbatim (D-b)", async () => {
    const repo = new GamesRepository(freshDb());
    const game = await createGame(repo, "Deficit", [1], [], {
      startingScore: -5,
    });
    expect((await repo.getGame(game.id))?.starting_score).toBe(-5);
  });

  it("createStartedGame persists the resolved allow_negative (D-26)", async () => {
    const repo = new GamesRepository(freshDb());
    const allowed = await createGame(repo, "Allowed", [1], [], {
      allowNegative: true,
    });
    const clamped = await createGame(repo, "Clamped", [1], [], {
      allowNegative: false,
    });
    // Written once at creation, like quick_picks/leader_rule.
    expect(allowed.allow_negative).toBe(true);
    expect(clamped.allow_negative).toBe(false);
    expect((await repo.getGame(allowed.id))?.allow_negative).toBe(true);
    expect((await repo.getGame(clamped.id))?.allow_negative).toBe(false);
  });

  it("createStartedGame persists custom_delta when given, absent when omitted (D-27)", async () => {
    const db = freshDb();
    const repo = new GamesRepository(db);

    const on = await createGame(repo, "Dial game", [1, 5], [], {
      customDelta: true,
    });
    expect(on.custom_delta).toBe(true);
    expect((await repo.getGame(on.id))?.custom_delta).toBe(true);

    const off = await createGame(repo, "No delta", [1, 5], [], {
      customDelta: false,
    });
    expect(off.custom_delta).toBe(false);
    expect((await repo.getGame(off.id))?.custom_delta).toBe(false);

    // Omitted → field ABSENT (legacy shape; effectiveCustomDelta → false).
    const omitted = await createGame(repo, "Legacy", [1, 5], []);
    const stored = await repo.getGame(omitted.id);
    expect(stored !== undefined && "custom_delta" in stored).toBe(false);
  });

  it("createStartedGame stamps position = roster index; playersForGame returns add order (D-26)", async () => {
    const repo = new GamesRepository(freshDb());
    const game = await createGame(repo, "Order", [1], [
      { name: "Cara" },
      { name: "Alice" },
      { name: "Bob" },
    ]);
    // Add order, NOT alphabetical.
    expect((await repo.playersForGame(game.id)).map((p) => p.name)).toEqual([
      "Cara", "Alice", "Bob",
    ]);
    // Each player carries its roster-array index.
    expect(
      (await repo.playersForGame(game.id)).map((p) => p.position),
    ).toEqual([0, 1, 2]);
  });

  it("playersForGame: legacy players (no position) sort after positioned ones by name; all-legacy stays alphabetical", async () => {
    const repo = new GamesRepository(freshDb());
    const game = await createGame(repo, "Mixed", [1], [
      { name: "Bob" },
      { name: "Alice" },
    ]);
    // addPlayer never stamps position (the legacy mutation path).
    await repo.addPlayer(game.id, "Zoe");
    await repo.addPlayer(game.id, "Cara");
    expect((await repo.playersForGame(game.id)).map((p) => p.name)).toEqual([
      "Bob", "Alice", "Cara", "Zoe",
    ]);

    // All-legacy roster: pure alphabetical (pre-D-26 behavior).
    const db = freshDb();
    await db.games.add({
      id: "legacy-order",
      name: "Old game",
      started: true,
      created_at: Date.now(),
    });
    await repo.addPlayer("legacy-order", "Zoe");
    await repo.addPlayer("legacy-order", "Alice");
    expect((await repo.playersForGame("legacy-order")).map((p) => p.name)).toEqual([
      "Alice", "Zoe",
    ]);
  });

  it("creates started games and lists them newest-first", async () => {
    const repo = new GamesRepository(freshDb());
    const a = await createGame(repo, "Old game", [1, 5]);
    // created_at is millisecond-resolution: without a gap the two rows tie
    // and Dexie's orderBy falls back to primary-key order (flaky).
    await new Promise((r) => setTimeout(r, 5));
    const b = await createGame(repo, "New game", [2, -3]);

    const games = await repo.listGames();
    expect(games.map((g) => g.id)).toEqual([b.id, a.id]);
    expect(games[0]).toMatchObject({ name: "New game", started: true });
  });

  it("adds, lists, renames, and removes players (legacy-row mutation path)", async () => {
    const repo = new GamesRepository(freshDb());
    const game = await createGame(repo, "Cards", [1, 5]);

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

  it("setStarted flips a legacy unstarted row (mutation path for pre-existing games)", async () => {
    const db = freshDb();
    const repo = new GamesRepository(db);
    // Legacy unstarted row seeded raw — no repo-level unstarted-creation
    // path remains after createGame was removed.
    await db.games.add({ id: "legacy", name: "Yard game", started: false, created_at: Date.now() });

    await repo.setStarted("legacy", true);
    const fetched = await repo.getGame("legacy");
    expect(fetched?.started).toBe(true);
  });

  it("tracks last activity for resume (touchGame / lastStartedGame)", async () => {
    const db = freshDb();
    const repo = new GamesRepository(db);
    // Legacy unstarted row: never a resume target. Seeded raw — no
    // repo-level unstarted-creation path remains after createGame was removed.
    await db.games.add({ id: "idle", name: "Idle", started: false, created_at: Date.now() });
    const idle = (await repo.getGame("idle"))!;
    await expect(repo.lastStartedGame()).resolves.toBeUndefined();

    // New games are born started via createStartedGame.
    const older = await createGame(repo, "Older", [1]);
    const newer = await createGame(repo, "Newer", [1]);
    // createStartedGame stamps Date.now(); force distinct created_at so the
    // fallback ordering is deterministic (same-ms creation would tie).
    await db.games.update(older.id, { created_at: 1_000 });
    await db.games.update(newer.id, { created_at: 2_000 });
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
    const game = await createGame(gamesRepo1, "Reload", [1], [{ name: "Alice" }]);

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
    const game = await createGame(gamesRepo, "Mixed", [1, 5], [{ name: "Alice" }]);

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
    // New games are born started; finish works directly on the row.
    const game = await createGame(repo, "Done game", [1]);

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
    const game = await createGame(gamesRepo, "Doomed", [1], [
      { name: "Alice" },
      { name: "Bob" },
    ]);
    const alice = (await gamesRepo.playersForGame(game.id)).find((p) => p.name === "Alice")!;
    const bob = (await gamesRepo.playersForGame(game.id)).find((p) => p.name === "Bob")!;
    await eventsRepo.append({ game_id: game.id, player_id: alice.id, delta: 5, kind: "add" });
    await eventsRepo.append({ game_id: game.id, player_id: bob.id, delta: 2, kind: "add" });

    // A second game's data must survive the cascade.
    const other = await createGame(gamesRepo, "Survivor", [1], [{ name: "Carol" }]);
    const carol = (await gamesRepo.playersForGame(other.id))[0];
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
    // Legacy unstarted row seeded raw — the guard is about `finished`, not
    // `started`; no repo-level unstarted-creation path remains.
    await db.games.add({ id: "live", name: "Still live", started: false, created_at: Date.now() });
    const alice = await gamesRepo.addPlayer("live", "Alice");
    await eventsRepo.append({ game_id: "live", player_id: alice.id, delta: 3, kind: "add" });

    // Active (un-finished) game: guard makes this a no-op — nothing is deleted.
    await gamesRepo.deleteGame("live");
    expect(await gamesRepo.getGame("live")).toMatchObject({ name: "Still live", started: false });
    expect((await eventsRepo.eventsForGame("live")).length).toBe(1);

    // Unknown id: also a no-op, resolves without throwing.
    await expect(gamesRepo.deleteGame("no-such-game")).resolves.toBeUndefined();
  });

  it("finished games are excluded from lastStartedGame()", async () => {
    const db = freshDb();
    const repo = new GamesRepository(db);
    // New games are born started via createStartedGame.
    const older = await createGame(repo, "Older active", [1]);
    const newer = await createGame(repo, "Newer, will finish", [1]);
    await db.games.update(older.id, { created_at: 1_000 });
    await db.games.update(newer.id, { created_at: 2_000 });

    // Newer is the resume target while both are active.
    expect((await repo.lastStartedGame())?.id).toBe(newer.id);

    await repo.finishGame(newer.id);
    const resumed = await repo.lastStartedGame();
    expect(resumed?.id).toBe(older.id);

    // Finish the last one too → no resume target at all.
    await repo.finishGame(older.id);
    await expect(repo.lastStartedGame()).resolves.toBeUndefined();
  });

  // --- current_round (D-23 rounds): mutable label on the games row ---

  it("current_round: new games are born without the field; getCurrentRound resolves 1", async () => {
    const repo = new GamesRepository(freshDb());
    const game = await createGame(repo, "Darts", [1, 5]);
    // Rounds are always on but not necessarily stored: a fresh row simply
    // lacks current_round and the reader resolves the default.
    expect(game).not.toHaveProperty("current_round");
    await expect(repo.getCurrentRound(game.id)).resolves.toBe(1);
  });

  it("current_round: setCurrentRound writes the label and getCurrentRound reads it back", async () => {
    const repo = new GamesRepository(freshDb());
    const game = await createGame(repo, "Darts", [1, 5]);

    await repo.setCurrentRound(game.id, 3);
    await expect(repo.getCurrentRound(game.id)).resolves.toBe(3);
    expect((await repo.getGame(game.id))?.current_round).toBe(3);
  });

  it("current_round: backward jumps are plain sets (back-recording is a UI concept)", async () => {
    const repo = new GamesRepository(freshDb());
    const game = await createGame(repo, "Darts", [1, 5]);

    await repo.setCurrentRound(game.id, 4);
    await repo.setCurrentRound(game.id, 2); // jump backward
    await expect(repo.getCurrentRound(game.id)).resolves.toBe(2);
    // Other row fields are untouched by the round setter.
    const fetched = await repo.getGame(game.id);
    expect(fetched).toMatchObject({ name: "Darts", started: true });
  });

  it("current_round: legacy row without the field resolves to 1", async () => {
    const db = freshDb();
    const repo = new GamesRepository(db);
    // Legacy row seeded raw — pre-dates the current_round field entirely.
    await db.games.add({
      id: "legacy-rounds",
      name: "Old game",
      started: true,
      created_at: Date.now(),
    });

    await expect(repo.getCurrentRound("legacy-rounds")).resolves.toBe(1);
    // Setting it materializes the field on the legacy row.
    await repo.setCurrentRound("legacy-rounds", 2);
    await expect(repo.getCurrentRound("legacy-rounds")).resolves.toBe(2);
  });

  it("current_round: unknown ids are no-op-safe (read resolves 1, write affects zero rows)", async () => {
    const repo = new GamesRepository(freshDb());
    await expect(repo.getCurrentRound("no-such-game")).resolves.toBe(1);
    await expect(repo.setCurrentRound("no-such-game", 2)).resolves.toBeUndefined();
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
