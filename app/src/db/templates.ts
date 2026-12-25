// CRUD repository over the Dexie `templates` table (game-templates PLAN §2).
// Deliberately minimal: list / get / save / remove — no other mutation paths
// exist here. Presets are code-shipped in domain/templates.ts and never
// written to this table, so every row here is user-created by construction.
import {
  isValidTemplateInput,
  type TemplateInput,
} from "../domain/templates";
import type { GameTemplate } from "../domain/types";
import { getSharedDb } from "./games";
import { ScoreEventsDb } from "./scoreEvents";

export class TemplatesRepository {
  private readonly db: ScoreEventsDb;

  constructor(db: ScoreEventsDb) {
    this.db = db;
  }

  /** Every stored template row. Ordering is a UI concern (the picker sorts
   * user templates alphabetically by name — small N, predictable); the
   * repository hands back the rows as stored. */
  async list(): Promise<GameTemplate[]> {
    return this.db.templates.toArray();
  }

  async get(id: string): Promise<GameTemplate | undefined> {
    return this.db.templates.get(id);
  }

  /** Create or update (Dexie put by keyPath). Validation is fail-fast: an
   * invalid input throws and writes nothing (PLAN §5: never a silent bad row;
   * the UI validates first to show its cue — this is the backstop).
   * Create (no id): fresh crypto.randomUUID(), created_at = updated_at = now.
   * Update (existing id): the row's created_at is preserved and updated_at
   * refreshes to now ("set on every edit"). Names are stored trimmed.
   * `allow_negative` (D-26) is always persisted as an EXPLICIT boolean —
   * an input that omits it stores the ALLOW default (true), so saving a
   * legacy row materializes the field. `starting_score` (starting-score)
   * gets the same explicit treatment: an input that omits it stores 0, so
   * a saved row never relies on the reader's fallback. `custom_delta` (D-27)
   * gets the same explicit treatment: an input that omits it stores false
   * (the opt-in OFF default). */
  async save(input: TemplateInput, id?: string): Promise<GameTemplate> {
    if (!isValidTemplateInput(input)) {
      throw new Error(
        "Invalid template: name must be non-empty, quick picks must be a " +
          "non-empty list of non-zero integers (or empty when custom_delta " +
          "is true), leader rule must be high/low/off, allow_negative must " +
          "be a boolean, starting_score must be an integer, custom_delta " +
          "must be a boolean.",
      );
    }
    const now = Date.now();
    const allowNegative = input.allow_negative ?? true;
    const startingScore = input.starting_score ?? 0;
    const customDelta = input.custom_delta ?? false;
    if (id !== undefined) {
      const existing = await this.db.templates.get(id);
      if (existing) {
        const updated: GameTemplate = {
          ...existing,
          name: input.name.trim(),
          quick_picks: [...input.quick_picks],
          leader_rule: input.leader_rule,
          allow_negative: allowNegative,
          starting_score: startingScore,
          custom_delta: customDelta,
          updated_at: now,
        };
        await this.db.templates.put(updated);
        return updated;
      }
    }
    const template: GameTemplate = {
      id: id ?? crypto.randomUUID(),
      name: input.name.trim(),
      quick_picks: [...input.quick_picks],
      leader_rule: input.leader_rule,
      allow_negative: allowNegative,
      starting_score: startingScore,
      custom_delta: customDelta,
      created_at: now,
      updated_at: now,
    };
    await this.db.templates.put(template);
    return template;
  }

  /** Delete the row. No-op-safe on a missing id (Dexie delete on a missing
   * key affects zero rows) — same disposition as GamesRepository deletes. */
  async remove(id: string): Promise<void> {
    await this.db.templates.delete(id);
  }
}

export function createTemplatesRepo(dbName?: string): TemplatesRepository {
  return new TemplatesRepository(getSharedDb(dbName));
}
