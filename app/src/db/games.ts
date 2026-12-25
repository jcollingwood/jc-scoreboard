// Persistence for games and rosters (game metadata + players). These are
// plain mutable records — the append-only contract applies ONLY to
// score_events (see ./scoreEvents.ts and D-7); roster edits before a game
// starts and the `started` flag are ordinary updates.
import {
  ScoreEventsDb,
  ScoreEventsRepository,
} from "./scoreEvents";
import type { Game, LeaderRule, Player, RosterEntry } from "../domain/types";

export type { Game, Player };

/** Mutable game/roster repository. Deliberately separate from
 * ScoreEventsRepository so no update/delete surface exists on the event log. */
export class GamesRepository {
  private readonly db: ScoreEventsDb;

  constructor(db: ScoreEventsDb) {
    this.db = db;
  }

  /** Create a started game + its roster in ONE Dexie transaction over
   * games+players (all-or-nothing). The row is born started:true with its
   * quick_picks set, its leader rule, and its resolved allow_negative
   * (game-config / D-26: the caller resolves — the repository just
   * persists the snapshot, written once at creation like quick_picks and
   * leader_rule). `templateId` is OPTIONAL provenance
   * (game-templates, D-25): pass the user template's id when the game was
   * started from an unmodified user-template selection; omit it for Custom
   * drafts, preset selections, and legacy callers (the field stays ABSENT —
   * never written as undefined). `startingScore` (starting-score) is the
   * OPTIONAL 7th param, same optional-tail move as `templateId`: when
   * provided it is persisted EXPLICITLY (even 0 — the always-snapshot
   * treatment of quick_picks/leader_rule/allow_negative); omitted keeps the
   * field ABSENT (legacy shape — readers resolve 0 via
   * effectiveStartingScore). There is no update path for it: fixed at
   * creation. `customDelta` (custom-delta D-27) is the OPTIONAL 8th param,
   * same optional-tail move: provided → persisted EXPLICITLY; omitted → the
   * field stays ABSENT (readers resolve false via effectiveCustomDelta).
   * Each roster entry may carry the crayon
   * color chosen in the add sheet; entries without one omit the field
   * (legacy-style rows fall back to index-cycling via effectiveCrayonColor).
   * Every player is stamped `position` = its roster-array index, so
   * playersForGame can return the roster in add order (D-26). There is no
   * unstarted phase for new games. */
  async createStartedGame(
    name: string,
    quickPicks: number[],
    players: readonly RosterEntry[],
    leaderRule: LeaderRule,
    allowNegative: boolean,
    templateId?: string,
    startingScore?: number,
    customDelta?: boolean,
  ): Promise<Game> {
    const game: Game = {
      id: crypto.randomUUID(),
      name,
      started: true,
      created_at: Date.now(),
      quick_picks: [...quickPicks],
      leader_rule: leaderRule,
      allow_negative: allowNegative,
      ...(templateId !== undefined ? { template_id: templateId } : {}),
      ...(startingScore !== undefined
        ? { starting_score: startingScore }
        : {}),
      ...(customDelta !== undefined ? { custom_delta: customDelta } : {}),
    };
    await this.db.transaction("rw", this.db.games, this.db.players, async () => {
      await this.db.games.add(game);
      for (const [index, { name: playerName, color }] of players.entries()) {
        const player: Player = {
          id: crypto.randomUUID(),
          game_id: game.id,
          name: playerName,
          position: index,
          ...(color ? { color } : {}),
        };
        await this.db.players.add(player);
      }
    });
    return game;
  }

  async listGames(): Promise<Game[]> {
    const games = await this.db.games.orderBy("created_at").toArray();
    return games.reverse(); // newest first
  }

  async getGame(gameId: string): Promise<Game | undefined> {
    return this.db.games.get(gameId);
  }

  /** Dead-code disposition (PLAN §2): the only production caller was
   * SetupScreen.startGame; new games are born started via createStartedGame.
   * Kept — unit-tested and harmless — as the mutation path for legacy
   * unstarted rows that pre-date this change. */
  async setStarted(gameId: string, started: boolean): Promise<void> {
    await this.db.games.update(gameId, { started });
  }

  /** Active round label for a game (D-23 rounds). Resolves to 1 when the
   * row (or the field) is absent — legacy rows and unknown ids alike — so
   * callers never deal with `undefined`. */
  async getCurrentRound(gameId: string): Promise<number> {
    const game = await this.db.games.get(gameId);
    return game?.current_round ?? 1;
  }

  /** Set the active round label (D-23). A plain mutable set: jumping to any
   * round — backward (back-recording) or forward — is the same write; the
   * UI decides what jumps mean. No-op-safe on missing rows (Dexie update on
   * a missing key affects zero rows), matching finishGame/touchGame. */
  async setCurrentRound(gameId: string, round: number): Promise<void> {
    await this.db.games.update(gameId, { current_round: round });
  }

  /** Record scoring activity so the "last in-progress game" can be found
   * after app close/reopen (task 7 resume). */
  async touchGame(gameId: string): Promise<void> {
    await this.db.games.update(gameId, { last_active_at: Date.now() });
  }

  /** End the game: scoring becomes locked, it drops out of resume, and it
   * becomes deletable. No-op-safe if the row is missing (Dexie update on a
   * missing key affects zero rows). */
  async finishGame(gameId: string): Promise<void> {
    await this.db.games.update(gameId, { finished: true, finished_at: Date.now() });
  }

  /** Delete the game row, its players, and its score_events in ONE Dexie
   * transaction over all three tables (all-deleted-or-nothing). Documented,
   * deliberate exception to event immutability: whole-game disposal of a
   * finished game at user request is data deletion, not log mutation — the
   * per-event append-only contract on ScoreEventsRepository is unchanged.
   * Guarded at the repo level as well: only finished games can be deleted,
   * so a stray call with an active game's id is a no-op, not data loss. */
  async deleteGame(gameId: string): Promise<void> {
    const game = await this.db.games.get(gameId);
    if (!game?.finished) return;
    await this.db.transaction(
      "rw",
      this.db.games,
      this.db.players,
      this.db.score_events,
      async () => {
        const playerIds = (await this.db.players
          .where("game_id")
          .equals(gameId)
          .toArray())
          .map((p) => p.id);
        if (playerIds.length > 0) await this.db.players.bulkDelete(playerIds);
        await this.db.score_events.where("game_id").equals(gameId).delete();
        await this.db.games.delete(gameId);
      },
    );
  }

  /** Most recently active started game (resume target), by `last_active_at`
   * falling back to `created_at`. Finished games are never resume targets.
   * Undefined when nothing is in progress. */
  async lastStartedGame(): Promise<Game | undefined> {
    const started = await this.db.games
      .filter((g) => g.started && !g.finished)
      .toArray();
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

  /** Roster in display order (D-26): positioned players first, by their
   * stored position (add order at creation; alphabetical tiebreak), then
   * players lacking a position (legacy rows, and the addPlayer mutation
   * path) alphabetical by name — an all-legacy roster keeps the pre-D-26
   * alphabetical behavior. */
  async playersForGame(gameId: string): Promise<Player[]> {
    const players = await this.db.players
      .where("game_id")
      .equals(gameId)
      .toArray();
    return players.sort((a, b) => {
      if (a.position === undefined || b.position === undefined) {
        if (a.position === undefined && b.position === undefined) {
          return a.name.localeCompare(b.name);
        }
        return a.position === undefined ? 1 : -1;
      }
      return a.position - b.position || a.name.localeCompare(b.name);
    });
  }

  /** Dead-code disposition (PLAN §2): test-only surface once players live in
   * draft state on the New Game page (no game row exists before Start); kept
   * as the mutation path for legacy unstarted rows. No `position` is stamped
   * (D-26) — such players sort after positioned ones, alphabetical by name. */
  async addPlayer(gameId: string, name: string): Promise<Player> {
    const player: Player = { id: crypto.randomUUID(), game_id: gameId, name };
    await this.db.players.add(player);
    return player;
  }

  /** Dead-code disposition (PLAN §2): test-only surface for legacy unstarted
   * rows; new-game rosters are created atomically by createStartedGame. */
  async renamePlayer(playerId: string, name: string): Promise<void> {
    await this.db.players.update(playerId, { name });
  }

  /** Removal is only meaningful before scoring begins; the caller (UI)
   * enforces the before-start rule. Dead-code disposition (PLAN §2):
   * test-only surface for legacy unstarted rows. */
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
