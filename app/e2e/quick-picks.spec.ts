// App-level default quick picks: Settings screen (PickSelector) + Home summary
// row + GameScreen consumption. See docs/features/game-setup-and-settings/PLAN.md §3.
import { expect, test, type Page } from "@playwright/test";

import { createStartedGame, openPlayerCard } from "./helpers";

/** Read the raw stored quick_picks setting straight from IndexedDB (null when
 * no row exists). */
async function storedQuickPicks(page: Page): Promise<unknown> {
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
          req.onsuccess = () => resolve(req.result as Record<string, unknown> | undefined);
          req.onerror = () => reject(req.error);
        },
      );
      return row ? JSON.parse(String(row.value)) : null;
    } finally {
      db.close();
    }
  });
}

test.describe("quick picks", () => {
  test("renders the default [1,5,10] in Settings and Home when no setting is stored", async ({
    page,
  }) => {
    await page.goto("/#/settings");
    for (const value of ["1", "5", "10"]) {
      const toggle = page.getByTestId(`pick-toggle-${value}`);
      await expect(toggle).toBeVisible();
      await expect(toggle).toHaveAttribute("aria-pressed", "true");
    }

    // Home summary row reflects the same defaults and links into Settings.
    await page.goto("/");
    for (const value of ["1", "5", "10"]) {
      const chip = page.getByTestId(`qp-chip-${value}`);
      await expect(chip).toBeVisible();
    }
    await expect(page.getByTestId("settings-link")).toBeVisible();
  });

  test("Settings changes persist, seed new games, and survive reload", async ({
    page,
  }) => {
    // From Settings: toggle 10 off + add "-5".
    await page.goto("/#/settings");
    await page.getByTestId("pick-toggle-10").click();
    await expect(page.getByTestId("pick-toggle-10")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await page.getByTestId("pick-add-input").fill("-5");
    await page.getByTestId("pick-add-button").click();
    await expect(page.getByTestId("pick-toggle--5")).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // Persist on every change: wait until the committed row holds the new set.
    await expect.poll(() => storedQuickPicks(page)).toEqual([1, 5, -5]);

    // Home summary row shows +1 +5 -5 (no +10).
    await page.goto("/");
    await expect(page.getByTestId("qp-chip-1")).toHaveText("+1");
    await expect(page.getByTestId("qp-chip-5")).toHaveText("+5");
    await expect(page.getByTestId("qp-chip--5")).toHaveText("-5");
    await expect(page.getByTestId("qp-chip-10")).toHaveCount(0);

    // A new game seeds those chips (rendered in Alice's adjustment card).
    await createStartedGame(page, "Custom", ["Alice"]);
    await openPlayerCard(page, "Alice");
    await expect(page.getByTestId("chip-Alice-1")).toBeVisible();
    await expect(page.getByTestId("chip-Alice-5")).toBeVisible();
    await expect(page.getByTestId("chip-Alice--5")).toBeVisible();
    await expect(page.getByTestId("chip-Alice-10")).toHaveCount(0);

    // Persists across a full reload (scoring view + Home summary).
    await page.reload();
    await expect(page.getByTestId("scoring-view")).toBeVisible();
    await openPlayerCard(page, "Alice");
    await expect(page.getByTestId("chip-Alice--5")).toBeVisible();
    await page.goto("/");
    await expect(page.getByTestId("qp-chip-1")).toHaveText("+1");
    await expect(page.getByTestId("qp-chip-5")).toHaveText("+5");
    await expect(page.getByTestId("qp-chip--5")).toHaveText("-5");
    await expect(page.getByTestId("qp-chip-10")).toHaveCount(0);
  });

  test("invalid add input shows pick-error and leaves the selection unchanged", async ({
    page,
  }) => {
    await page.goto("/#/settings");
    await page.getByTestId("pick-add-input").fill("abc");
    await page.getByTestId("pick-add-button").click();

    // Inline error cue shown.
    const err = page.getByTestId("pick-error");
    await expect(err).toBeVisible();

    // Selection unchanged: defaults still all selected, no new toggle exists.
    for (const value of ["1", "5", "10"]) {
      await expect(page.getByTestId(`pick-toggle-${value}`)).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    }
  });
});
