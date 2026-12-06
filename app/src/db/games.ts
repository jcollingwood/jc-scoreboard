// Persistence for games and rosters (game metadata + players). These are
// plain mutable records — the append-only contract applies ONLY to
// score_events (see ./scoreEvents.ts and D-7); roster edits before a game
// starts and the `started` flag are ordinary updates.
import {
  ScoreEventsDb,
  ScoreEventsRepository,
} from "./scoreEvents";
import type { Game, Player } from "../domain/types";

export type { Game, Player };

/** Mutable game/roster repository. Deliberately separate from
 * ScoreEventsRepository so no update/delete surface exists on the event log. */
export class GamesRepository {
  private readonly db: ScoreEventsDb;

  constructor(db: ScoreEventsDb) {
    this.db = db;
  }

  async createGame(name: string): Promise<Game> {
    const game: Game = {
      id: crypto.randomUUID(),
      name,
      started: false,
      created_at: Date.now(),
    };
    await this.db.games.add(game);
    return game;
  }

  async listGames(): Promise<Game[]> {
    const games = await this.db.games.orderBy("created_at").toArray();
    return games.reverse(); // newest first
  }

  async getGame(gameId: string): Promise<Game | undefined> {
    return this.db.games.get(gameId);
  }

  async setStarted(gameId: string, started: boolean): Promise<void> {
    await this.db.games.update(gameId, { started });
  }

  /** Record scoring activity so the "last in-progress game" can be found
   * after app close/reopen (task 7 resume). */
  async touchGame(gameId: string): Promise<void> {
    await this.db.games.update(gameId, { last_active_at: Date.now() });
  }

  /** Most recently active started game (resume target), by `last_active_at`
   * falling back to `created_at`. Undefined when nothing is in progress. */
  async lastStartedGame(): Promise<Game | undefined> {
    const started = await this.db.games.filter((g) => g.started).toArray();
    const recency = (g: Game) => g.last_active_at ?? g.created_at;
    let best: Game | undefined;
    for (const game of started) {
      if (!best || recency(game) > recency(best)) best = game;
    }
    return best;
  }

  async renameGame(gameId: string, name: string): Promise<void> {
    await this.db.games.update(gameId, { name });
  }

  async playersForGame(gameId: string): Promise<Player[]> {
    const players = await this.db.players
      .where("game_id")
      .equals(gameId)
      .toArray();
    return players.sort((a, b) => a.name.localeCompare(b.name));
  }

  async addPlayer(gameId: string, name: string): Promise<Player> {
    const player: Player = { id: crypto.randomUUID(), game_id: gameId, name };
    await this.db.players.add(player);
    return player;
  }

  async renamePlayer(playerId: string, name: string): Promise<void> {
    await this.db.players.update(playerId, { name });
  }

  /** Removal is only meaningful before scoring begins; the caller (UI)
   * enforces the before-start rule. */
  async removePlayer(playerId: string): Promise<void> {
    await this.db.players.delete(playerId);
  }
}

let sharedDb: ScoreEventsDb | undefined;

/** One shared Dexie instance per database name (multiple open instances of
 * the same DB are discouraged). */
export function getSharedDb(dbName = "jc-scoreboard"): ScoreEventsDb {
  if (!sharedDb) sharedDb = new ScoreEventsDb(dbName);
  return sharedDb;
}

export function createGamesRepo(dbName?: string): GamesRepository {
  return new GamesRepository(getSharedDb(dbName));
}

export function getEventsRepo(): ScoreEventsRepository {
  return new ScoreEventsRepository(getSharedDb());
}
