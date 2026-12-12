// App-level key-value settings (Dexie `settings` table, v3). Values are
// JSON-serialized strings; each setting has its own typed accessor here.
import { QUICK_PICK_INCREMENT_DEFAULTS } from "../domain/quickPick";
import type { Setting } from "../domain/types";
import { getSharedDb } from "./games";
import { ScoreEventsDb } from "./scoreEvents";

const QUICK_PICKS_KEY = "quick_picks";

function isPositiveIntList(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((n) => Number.isInteger(n) && n > 0)
  );
}

export class SettingsRepository {
  private readonly db: ScoreEventsDb;

  constructor(db: ScoreEventsDb) {
    this.db = db;
  }

  /** Stored quick-pick increments, or the defaults when the setting is
   * missing or its stored value isn't a valid positive-integer array. */
  async getQuickPicks(): Promise<number[]> {
    const row = await this.db.settings.get(QUICK_PICKS_KEY);
    if (row) {
      try {
        const parsed: unknown = JSON.parse(row.value);
        if (isPositiveIntList(parsed)) return [...parsed];
      } catch {
        // Malformed JSON → fall through to defaults.
      }
    }
    return [...QUICK_PICK_INCREMENT_DEFAULTS];
  }

  /** Upsert the quick-pick increments as a JSON-serialized value. */
  async setQuickPicks(values: number[]): Promise<void> {
    const setting: Setting = { key: QUICK_PICKS_KEY, value: JSON.stringify(values) };
    await this.db.settings.put(setting);
  }
}

export function createSettingsRepo(dbName?: string): SettingsRepository {
  return new SettingsRepository(getSharedDb(dbName));
}
