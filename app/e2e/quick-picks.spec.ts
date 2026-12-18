// Legacy quick-picks setting retirement (game-templates TASKS 7 / PLAN §3):
// the boot migration converts a stored settings.quick_picks row into a
// "My picks" user template (idempotent, row deleted), legacy games fall back
// to the built-in Classic [1,5,10], and the retired surfaces (Home
// quick-picks card, #/settings route) are gone.
import { expect, test, type Page } from "@playwright/test";

import { openPlayerCard } from "./helpers";

/** Seed the legacy settings.quick_picks row (the migration source) straight
 * into IndexedDB. The boot migration runs on the NEXT page load. */
async function seedQuickPicksSetting(page: Page, value: unknown): Promise<void> {
  await page.evaluate(async (v: unknown) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("jc-scoreboard");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("settings", "readwrite");
      tx.objectStore("settings").put({
        key: "quick_picks",
        value: JSON.stringify(v),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, value);
}

/** Read the raw stored quick_picks setting straight from IndexedDB (null when
 * no row exists). */
async function readStoredQuickPicks(page: Page): Promise<unknown> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("jc-scoreboard");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    try {
      const row = await new Promise<Record<string, unknown> | undefined>(
        (resolve, reject) => {
          const req = db
            .transaction("settings", "readonly")
            .objectStore("settings")
            .get("quick_picks");
          req.onsuccess = () =>
            resolve(req.result as Record<string, unknown> | undefined);
          req.onerror = () => reject(req.error);
        },
      );
      return row ? JSON.parse(String(row.value)) : null;
    } finally {
      db.close();
    }
  });
}

/** Read every row of the templates table (raw — proves the migration wrote
 * exactly one "My picks" template). */
async function readTemplates(page: Page): Promise<Record<string, unknown>[]> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("jc-scoreboard");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const templates = await new Promise<Record<string, unknown>[]>(
      (resolve, reject) => {
        const req = db
          .transaction("templates", "readonly")
          .objectStore("templates")
          .getAll();
        req.onsuccess = () => resolve(req.result as Record<string, unknown>[]);
        req.onerror = () => reject(req.error);
      },
    );
    db.close();
    return templates;
  });
}

/** Seed a started legacy game row WITHOUT quick_picks plus one player,
 * straight into IndexedDB (the per-game-picks seedLegacyGame pattern). */
async function seedLegacyStartedGame(page: Page, name: string): Promise<string> {
  return page.evaluate(async (gameName) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("jc-scoreboard");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const gameId = crypto.randomUUID();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["games", "players"], "readwrite");
      tx.objectStore("games").add({
        id: gameId,
        name: gameName,
        started: true,
        created_at: Date.now(),
        // no quick_picks field — legacy row.
      });
      tx.objectStore("players").add({
        id: crypto.randomUUID(),
        game_id: gameId,
        name: "Alice",
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return gameId;
  }, name);
}

test.describe("legacy quick-picks setting retirement", () => {
  test("a stored setting migrates into a 'My picks' template and the row is deleted", async ({
    page,
  }) => {
    await page.goto("/"); // app origin for IDB access
    await seedQuickPicksSetting(page, [2, -4]);
    await page.reload(); // the boot migration runs on this load

    // Exactly one template, with the stored picks and leader "high".
    const templates = await readTemplates(page);
    expect(templates).toHaveLength(1);
    expect(templates[0]).toMatchObject({
      name: "My picks",
      quick_picks: [2, -4],
      leader_rule: "high",
    });
    // The settings row is gone — that deletion is what makes re-runs no-ops.
    expect(await readStoredQuickPicks(page)).toBeNull();

    // The migrated template shows up in the New Game picker.
    await page.getByTestId("new-game-button").click();
    await page.getByTestId("template-chooser-row").click();
    await expect(page.getByTestId("template-sheet")).toBeVisible();
    await expect(
      page.locator("[data-template-name='My picks']"),
    ).toBeVisible();
  });

  test("the migration is idempotent across reloads", async ({ page }) => {
    await page.goto("/");
    await seedQuickPicksSetting(page, [3]);
    await page.reload();
    await page.reload(); // second boot: row already gone → no-op

    const templates = await readTemplates(page);
    expect(templates).toHaveLength(1);
    expect(templates[0]).toMatchObject({ name: "My picks", quick_picks: [3] });
    expect(await readStoredQuickPicks(page)).toBeNull();
  });

  test("migration does not touch existing games: a legacy row still renders the built-in Classic chips", async ({
    page,
  }) => {
    await page.goto("/");
    await seedQuickPicksSetting(page, [2, -4]);
    const gameId = await seedLegacyStartedGame(page, "Legacy Picks");
    await page.reload(); // boot migration runs

    // The migrated template exists…
    expect((await readTemplates(page))[0]).toMatchObject({ name: "My picks" });
    // …but the legacy game resolves from the built-in Classic fallback,
    // NOT the stored setting and NOT the migrated template.
    await page.goto(`/#/game/${gameId}`);
    await expect(page.getByTestId("scoring-view")).toBeVisible();
    await openPlayerCard(page, "Alice");
    await expect(page.getByTestId("chip-Alice-1")).toHaveText("+1");
    await expect(page.getByTestId("chip-Alice-5")).toHaveText("+5");
    await expect(page.getByTestId("chip-Alice-10")).toHaveText("+10");
    await expect(page.getByTestId("chip-Alice--2")).toHaveCount(0);
    await expect(page.getByTestId("chip-Alice--4")).toHaveCount(0);
  });

  test("retired surfaces are gone: no Home quick-picks card and #/settings renders Home", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByTestId("quick-picks-card")).toHaveCount(0);
    await expect(page.getByTestId("settings-link")).toHaveCount(0);
    await expect(page.getByTestId("qp-chip-1")).toHaveCount(0);
    // The templates entry row takes the menu slot the quick-picks card left.
    await expect(page.getByTestId("templates-entry")).toBeVisible();

    // The retired route falls through to Home (no Settings screen anywhere).
    await page.goto("/#/settings");
    await expect(page.getByTestId("new-game-card")).toBeVisible();
    await expect(page.getByTestId("pick-toggle-1")).toHaveCount(0);
    await expect(page.getByTestId("pick-add-input")).toHaveCount(0);
  });
});
