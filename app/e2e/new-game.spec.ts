// Dedicated New Game page (#/new): form order, Start guards, atomic creation,
// legacy unstarted rows. See docs/features/game-setup-and-settings/PLAN.md §1
// and docs/features/game-templates/PLAN.md §4 (template picker).
import { expect, test, type Page } from "@playwright/test";

import { addPlayerViaSheet, createStartedGame } from "./helpers";

/** Read the raw games + players rows straight from IndexedDB so the spec can
 * prove atomic creation (one started row with quick_picks + full roster). */
async function readRawGamesAndPlayers(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("jc-scoreboard");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const readAll = (store: string) =>
      new Promise<Record<string, unknown>[]>((resolve, reject) => {
        const req = db.transaction(store, "readonly").objectStore(store).getAll();
        req.onsuccess = () => resolve(req.result as Record<string, unknown>[]);
        req.onerror = () => reject(req.error);
      });
    const [games, players] = await Promise.all([readAll("games"), readAll("players")]);
    db.close();
    return { games, players };
  });
}

/** Seed a pre-change (unstarted) game row directly in IndexedDB. */
async function seedLegacyUnstartedGame(page: Page, name: string): Promise<void> {
  await page.evaluate(
    (gameName) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open("jc-scoreboard");
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction("games", "readwrite");
          tx.objectStore("games").add({
            id: crypto.randomUUID(),
            name: gameName,
            started: false,
            created_at: Date.now(),
          });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      }),
    name,
  );
}

test.describe("new game", () => {
  test("form shows Name → Template → Players → Start and the route survives reload", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByTestId("new-game-button").click();
    expect(page.url()).toContain("#/new");

    // One player first so the roster has a measurable box (the empty roster
    // is just the "+" card — no placeholder, game-config).
    await addPlayerViaSheet(page, "Alice");

    // Sections in order top-to-bottom (game-templates §4 layout): the
    // template card carries the collapsed chooser row + the bottom viewing
    // section (picks/leader) — one card, not two.
    const y = async (testid: string) => {
      const box = (await page.getByTestId(testid).boundingBox())!;
      return box.y;
    };
    const nameY = await y("new-game-name-input");
    const templateY = await y("template-card");
    const viewY = await y("template-view");
    const playersY = await y("player-list");
    const addY = await y("add-player-card");
    const startY = await y("start-game-button");
    expect(nameY).toBeLessThan(templateY);
    expect(templateY).toBeLessThan(viewY);
    expect(viewY).toBeLessThan(playersY);
    expect(playersY).toBeLessThan(addY);
    expect(addY).toBeLessThan(startY);

    // Hash route survives reload (drafts are ephemeral — the form is blank again).
    await page.reload();
    expect(page.url()).toContain("#/new");
    await expect(page.getByTestId("new-game-name-input")).toBeVisible();
    await expect(page.getByTestId("start-game-button")).toBeDisabled();
  });

  test("Start stays disabled until a name AND at least one player exist", async ({
    page,
  }) => {
    await page.goto("/#/new");
    const start = page.getByTestId("start-game-button");
    await expect(start).toBeDisabled();

    // Name alone is not enough.
    await page.getByTestId("new-game-name-input").fill("Darts Night");
    await expect(start).toBeDisabled();

    // A player completes the guard (added through the sheet).
    await addPlayerViaSheet(page, "Alice");
    await expect(page.getByTestId("player-item-Alice")).toBeVisible();
    await expect(start).toBeEnabled();
  });

  test("start creates one started game row with quick_picks and its roster, landing on scoring", async ({
    page,
  }) => {
    await page.goto("/#/new");
    await page.getByTestId("new-game-name-input").fill("Atomic Start");
    for (const name of ["Alice", "Bob"]) {
      await addPlayerViaSheet(page, name);
    }
    await page.getByTestId("start-game-button").click();

    // Lands on the scoring view.
    await expect(page.getByTestId("scoring-view")).toBeVisible();
    const gameId = new URL(page.url()).hash.slice("#/game/".length);

    // Raw IndexedDB read: exactly one started row with quick_picks + roster.
    const { games, players } = await readRawGamesAndPlayers(page);
    expect(games.filter((g) => g.name === "Atomic Start")).toHaveLength(1);
    const row = games.find((g) => g.id === gameId)!;
    expect(row.started).toBe(true);
    // Default selection = the Classic preset: values snapshot VERBATIM
    // ([1,5,10], leader_rule "high"). Provenance (D-25): preset selections
    // store NO template_id — only user templates carry one (asserted in
    // templates.spec.ts, where a user-template game records it).
    expect(row.quick_picks).toEqual([1, 5, 10]);
    expect(row.leader_rule).toBe("high");
    expect(row.template_id).toBeUndefined();
    // Negative-scores (D-26): the Classic preset carries no field, so the
    // resolved ALLOW default is snapshotted as an explicit true.
    expect(row.allow_negative).toBe(true);
    // Sorted: the players table is keyed by random UUID, so raw getAll()
    // order is non-deterministic.
    expect(
      players
        .filter((p) => p.game_id === row.id)
        .map((p) => p.name)
        .sort(),
    ).toEqual(["Alice", "Bob"]);
  });

  test("Custom draft: the negative-scores toggle snapshots onto the game row; save-as and the read-only view carry it (D-26)", async ({
    page,
  }) => {
    await page.goto("/#/new");
    // Default selection = Classic preset: the read-only view shows the
    // resolved ALLOW default (presets carry no stored field).
    await expect(page.getByTestId("template-view-negatives")).toHaveText(
      "Negatives allowed",
    );

    await page.getByTestId("new-game-name-input").fill("Clamped Draft");
    await page.getByTestId("template-chooser-row").click();
    await expect(page.getByTestId("template-sheet")).toBeVisible();
    await page.getByTestId("template-row-custom").click();
    await expect(page.getByTestId("template-sheet")).toHaveCount(0);
    await addPlayerViaSheet(page, "Alice");

    // The draft defaults to ALLOW…
    await expect(
      page.getByTestId("allow-negative-allowed"),
    ).toHaveAttribute("aria-pressed", "true");
    // …and flipping to Clamped at 0 moves the pressed state.
    await page.getByTestId("allow-negative-clamped").click();
    await expect(
      page.getByTestId("allow-negative-clamped"),
    ).toHaveAttribute("aria-pressed", "true");

    // Save-as carries the draft value into the user template: the
    // read-only viewing section now shows the carried setting.
    await page.getByTestId("save-template-button").click();
    await expect(page.getByTestId("save-template-sheet")).toBeVisible();
    await page.getByTestId("save-template-name-input").fill("Clamped Saved");
    await page.getByTestId("save-template-confirm").click();
    await expect(page.getByTestId("save-template-sheet")).toHaveCount(0);
    await expect(page.getByTestId("template-view-negatives")).toHaveText(
      "Clamped at 0",
    );

    // Starting from the selection snapshots the resolved value on the row.
    await page.getByTestId("start-game-button").click();
    await expect(page.getByTestId("scoring-view")).toBeVisible();
    const gameId = new URL(page.url()).hash.slice("#/game/".length);
    const { games } = await readRawGamesAndPlayers(page);
    expect(games.find((g) => g.id === gameId)!.allow_negative).toBe(false);
  });

  test("a legacy unstarted row opens /game/:id straight from Home", async ({
    page,
  }) => {
    await page.goto("/");
    await seedLegacyUnstartedGame(page, "Legacy Row");
    await page.reload();

    const item = page.getByTestId("game-item-Legacy Row");
    await expect(item).toBeVisible();
    // The row keeps its "Setup" meta.
    await expect(item.locator(".list-item-meta")).toHaveText("Setup");

    await item.click();
    await expect(page.getByTestId("scoring-view")).toBeVisible();
  });

  test("the roster displays in add order, not alphabetical (D-26)", async ({
    page,
  }) => {
    // Added deliberately out of alphabetical order: Zoe, Alice, Bob.
    await createStartedGame(page, "Order Game", ["Zoe", "Alice", "Bob"]);
    await expect(page.getByTestId("scoring-view")).toBeVisible();
    // DOM order of the player cards = roster add order (position stamp).
    const order = await page.$$eval('[data-testid^="player-row-"]', (els) =>
      els.map((el) => el.getAttribute("data-testid")),
    );
    expect(order).toEqual([
      "player-row-Zoe",
      "player-row-Alice",
      "player-row-Bob",
    ]);
  });
});
