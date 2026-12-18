import Dexie, { type Table } from "dexie";

import type {
  Game,
  GameTemplate,
  NewScoreEvent,
  Player,
  ScoreEvent,
  Setting,
} from "../domain/types";

// Dexie adapter for the append-only score_events log (PLAN storage choice).
// Append-only by construction: this module exposes ONLY append + reads.
// No update or delete code paths exist at any layer above raw IndexedDB,
// and nothing here is exported that could mutate stored rows.

export class ScoreEventsDb extends Dexie {
  score_events!: Table<ScoreEvent, string>;
  games!: Table<Game, string>;
  players!: Table<Player, string>;
  settings!: Table<Setting, string>;
  templates!: Table<GameTemplate, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      // keyPath id (client-generated); queryable indexes for replay lookups.
      score_events: "id, game_id, player_id, seq",
    });
    this.version(2).stores({
      // Roster tables (game + players metadata). The score_events table and
      // its append-only contract are untouched; see ./games.ts.
      games: "id, created_at",
      players: "id, game_id",
    });
    this.version(3).stores({
      // Full schema repeated verbatim (defensive explicitness — Dexie
      // preserves omitted tables anyway; see PLAN §2 / plan-review B1).
      score_events: "id, game_id, player_id, seq",
      games: "id, created_at",
      players: "id, game_id",
      settings: "key", // key-value app settings; value is JSON-serialized
    });
    this.version(4).stores({
      // Full schema repeated verbatim (defensive explicitness — same reason
      // as v3; see game-templates PLAN §2). The only addition is the
      // `templates` table.
      score_events: "id, game_id, player_id, seq",
      games: "id, created_at",
      players: "id, game_id",
      settings: "key",
      // User game templates. `updated_at` is indexed (not merely `id`) so
      // future "recently edited" ordering and sync-delta scans need no second
      // bump; the index is UNUSED in v1 (the library sorts in memory — small
      // N, predictable) but is harmless on a brand-new table, so it is kept.
      templates: "id, updated_at",
    });
  }
}

/** Append-only repository over the score_events table. */
export class ScoreEventsRepository {
  private readonly db: ScoreEventsDb;

  constructor(db: ScoreEventsDb) {
    this.db = db;
  }

  /** Append one event; assigns a unique client-generated `id` and the next
   * per-game monotonic `seq` inside one transaction. An optional `round`
   * (D-23) on the input is persisted verbatim — the repository stamps
   * nothing itself; callers pass the game's active round (absent it, the
   * stored row keeps the legacy shape with no `round` field). */
  async append(input: NewScoreEvent): Promise<ScoreEvent> {
    const event: ScoreEvent = {
      id: crypto.randomUUID(),
      game_id: input.game_id,
      player_id: input.player_id,
      delta: input.delta,
      kind: input.kind,
      seq: 0, // replaced below inside the transaction
      ts: input.ts ?? Date.now(),
      ...(input.round !== undefined ? { round: input.round } : {}),
    };
    return this.db.transaction("rw", this.db.score_events, async () => {
      const table = this.db.score_events;
      const existing = await table
        .where("game_id")
        .equals(input.game_id)
        .toArray();
      let maxSeq = 0;
      for (const e of existing) {
        if (e.seq > maxSeq) maxSeq = e.seq;
      }
      const stored = { ...event, seq: maxSeq + 1 };
      await table.add(stored);
      return stored;
    });
  }

  /** All events for a game, ordered by per-game seq. */
  async eventsForGame(gameId: string): Promise<ScoreEvent[]> {
    const events = await this.db.score_events
      .where("game_id")
      .equals(gameId)
      .toArray();
    return events.sort((a, b) => a.seq - b.seq || a.ts - b.ts);
  }

  /** Every stored event (tests / diagnostics). */
  async allEvents(): Promise<ScoreEvent[]> {
    return this.db.score_events.orderBy("seq").toArray();
  }
}

export function createRepository(
  dbName = "jc-scoreboard",
): ScoreEventsRepository {
  return new ScoreEventsRepository(new ScoreEventsDb(dbName));
}