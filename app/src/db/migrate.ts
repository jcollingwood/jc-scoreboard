// One-time boot migration: retire the app-level quick_picks setting into the
// template library (game-templates PLAN §3, D-25). Idempotent by
// construction — the settings row's deletion makes every re-run a no-op, and
// a failed run rolls back (single transaction), leaving the row for retry.
import { isValidPickList } from "../domain/quickPick";
import type { GameTemplate } from "../domain/types";
import { ScoreEventsDb } from "./scoreEvents";

/** The settings key the legacy quick-picks setting was stored under. */
const QUICK_PICKS_KEY = "quick_picks";
/** Name of the user template the setting migrates into (PLAN §3). */
const MIGRATED_TEMPLATE_NAME = "My picks";

/** Migrate the legacy `settings.quick_picks` row into a "My picks" user
 * template, in ONE Dexie transaction over settings + templates
 * (all-or-nothing):
 * - valid stored list → create the template (stored picks + leader "high")
 *   and delete the row;
 * - malformed/invalid value → delete the row, create nothing (the retired
 *   settings accessor treated malformed as "use defaults" — same semantics,
 *   minus the silent fallback);
 * - row absent → no-op.
 *
 * Always seeds when a row exists (rather than seeding only when ≠
 * [1,5,10]): a row exists only if the user once touched Settings, and
 * silently dropping it would lose data; a "My picks" duplicate of Classic is
 * harmless and deletable. Idempotent: the row deletion makes re-runs no-ops
 * (StrictMode double-mount is safe for the same reason). */
export async function migrateLegacyQuickPicks(
  db: ScoreEventsDb,
): Promise<void> {
  await db.transaction("rw", db.settings, db.templates, async () => {
    const row = await db.settings.get(QUICK_PICKS_KEY);
    if (!row) return; // absent → no-op

    let parsed: unknown;
    try {
      parsed = JSON.parse(row.value);
    } catch {
      parsed = undefined; // malformed JSON → treated as invalid below
    }

    // Delete the row whether valid or malformed — the deletion is what makes
    // re-runs no-ops. Malformed values leave no template behind.
    await db.settings.delete(QUICK_PICKS_KEY);
    if (!isValidPickList(parsed)) return;

    const now = Date.now();
    const template: GameTemplate = {
      id: crypto.randomUUID(),
      name: MIGRATED_TEMPLATE_NAME,
      quick_picks: [...parsed],
      leader_rule: "high",
      created_at: now,
      updated_at: now,
    };
    await db.templates.add(template);
  });
}

/** Boot-time migration runner (main.tsx): awaits the migration but NEVER
 * throws — a failing migration is caught + logged so the app still renders
 * (no brick). The settings row remains (the transaction rolled back), so the
 * idempotent migration retries on the next boot. Extracted from main.tsx so
 * the throw path is unit-testable (db/migrate.test.ts). */
export async function runBootMigration(db: ScoreEventsDb): Promise<void> {
  try {
    await migrateLegacyQuickPicks(db);
  } catch (error) {
    console.error(
      "[migrate] legacy quick-picks migration failed — the app will still " +
        "run; retrying on next boot:",
      error,
    );
  }
}
