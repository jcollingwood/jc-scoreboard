// Game lifecycle end: finish a game (GameScreen) and delete finished games
// (HomeScreen). See docs/features/v1-refinements/PLAN.md §1.
import { expect, test, type Page } from "@playwright/test";

import {
  closePlayerCard,
  createStartedGame,
  finishGameViaLifecycleSheet,
  openPlayerCard,
} from "./helpers";

/** Seed a pre-change (unstarted) game row directly in IndexedDB — no
 * repo-level unstarted-creation path remains after SetupScreen removal. */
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

/** Read raw row counts straight from IndexedDB so the spec can prove a delete
 * cascades across all three tables (game + players + score_events). */
async function readTableCounts(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("jc-scoreboard");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    async function count(store: string): Promise<number> {
      return new Promise((resolve, reject) => {
        const req = db.transaction(store, "readonly").objectStore(store).count();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    const result = {
      games: await count("games"),
      players: await count("players"),
      score_events: await count("score_events"),
    };
    db.close();
    return result;
  });
}

test.describe("game lifecycle — finish (GameScreen)", () => {
  test("end game confirms inside the lifecycle sheet; cancel leaves the game interactive", async ({
    page,
  }) => {
    await createStartedGame(page, "Finish Cancel", ["Alice"]);
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await expect(page.getByTestId("total-Alice")).toHaveText("5");
    await closePlayerCard(page);

    // The End game action lives in the lifecycle sheet (D-23) and keeps
    // the app's two-step finish confirmation inside the sheet.
    await page.getByTestId("round-chip").click();
    await expect(page.getByTestId("round-sheet")).toBeVisible();
    await page.getByTestId("end-game-button").click();
    const confirm = page.getByTestId("end-confirm-block");
    await expect(confirm).toContainText(
      "End this game? Scoring will be locked.",
    );

    // Cancel: no finished tag, controls still present and usable.
    await page.getByTestId("cancel-end-button").click();
    await expect(confirm).toHaveCount(0);
    await expect(page.getByTestId("finished-tag")).toHaveCount(0);
    await page
      .getByTestId("round-sheet-scrim")
      .click({ position: { x: 10, y: 10 } });
    await expect(page.getByTestId("round-sheet")).toHaveCount(0);
    await openPlayerCard(page, "Alice");
    await expect(page.getByTestId("chip-Alice-5")).toBeVisible();
    await page.getByTestId("chip-Alice-1").click();
    await expect(page.getByTestId("total-Alice")).toHaveText("6");
  });

  test("finishing locks scoring, shows the Finished tag, and survives reload", async ({
    page,
  }) => {
    await createStartedGame(page, "Finish Persist", ["Alice", "Bob"]);
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await closePlayerCard(page);
    await openPlayerCard(page, "Bob");
    await page.getByTestId("chip-Bob-10").click();
    await expect(page.getByTestId("total-Alice")).toHaveText("5");
    await expect(page.getByTestId("total-Bob")).toHaveText("10");
    await closePlayerCard(page);

    await finishGameViaLifecycleSheet(page);

    // Finished mode: tag shown, every scoring control removed, totals intact.
    await expect(page.getByTestId("finished-tag")).toBeVisible();
    for (const name of ["Alice", "Bob"]) {
      await expect(page.getByTestId(`chip-${name}-5`)).toHaveCount(0);
      await expect(page.getByTestId(`sub-${name}`)).toHaveCount(0);
      await expect(page.getByTestId(`undo-${name}`)).toHaveCount(0);
      await expect(page.getByTestId(`edit-${name}`)).toHaveCount(0);
    }
    // Finished cards are locked: tapping one opens no sheet (it surfaces
    // the lock cue instead — see e2e/rounds.spec.ts).
    await page.getByTestId("player-row-Alice").click();
    await expect(page.getByTestId("adjust-sheet")).toHaveCount(0);
    await expect(page.getByTestId("round-chip")).toHaveCount(0);
    await expect(page.getByTestId("total-Alice")).toHaveText("5");
    await expect(page.getByTestId("total-Bob")).toHaveText("10");

    // Persists across a full reload (hash routing lands back on the game).
    await page.reload();
    await expect(page.getByTestId("scoring-view")).toBeVisible();
    await expect(page.getByTestId("finished-tag")).toBeVisible();
    await expect(page.getByTestId("chip-Alice-5")).toHaveCount(0);
    await expect(page.getByTestId("total-Bob")).toHaveText("10");

    // History still reachable with all events intact.
    await page.getByTestId("history-button").click();
    await expect(page.getByTestId("history-view")).toBeVisible();
    await expect(page.getByTestId(/^event-item-/)).toHaveCount(2);
  });
});

test.describe("game lifecycle — finished meta + delete (HomeScreen)", () => {
  test("finished game shows Finished meta and is not a resume target", async ({
    page,
  }) => {
    await createStartedGame(page, "Alpha", ["A1"]);
    await page.getByTestId("back-button").click();
    // Alpha in progress → resume card names it.
    await expect(page.getByTestId("resume-card")).toContainText(
      "In progress: Alpha",
    );

    // Create a second (last-started) game and finish it from its scoring
    // view (lifecycle sheet, D-23).
    await createStartedGame(page, "Beta", ["B1"]);
    await finishGameViaLifecycleSheet(page);

    await page.getByTestId("back-button").click();
    // Resume card now names the OTHER (still-active) game.
    await expect(page.getByTestId("resume-card")).toContainText(
      "In progress: Alpha",
    );
    // Beta's row reads Finished; Alpha's still In progress.
    await expect(page.getByTestId("game-item-Beta")).toContainText("Finished");
    await expect(page.getByTestId("game-item-Alpha")).toContainText("In progress");
  });

  test("confirming delete removes the finished game's row and all its data", async ({
    page,
  }) => {
    await createStartedGame(page, "Doomed", ["Alice", "Bob"]);
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click(); // one event
    await closePlayerCard(page);

    const before = await readTableCounts(page);
    expect(before).toEqual({ games: 1, players: 2, score_events: 1 });

    await finishGameViaLifecycleSheet(page);

    await page.getByTestId("back-button").click();
    await page.getByTestId("delete-Doomed").click();
    const confirm = page.getByTestId("delete-confirm-Doomed");
    await expect(confirm).toContainText(
      "Delete Doomed and its history? This can't be undone.",
    );
    await page.getByTestId("confirm-delete-Doomed").click();

    // Row gone from the list.
    await expect(page.getByTestId("game-item-Doomed")).toHaveCount(0);
    // All data cascaded away (this was the only game in this context).
    const after = await readTableCounts(page);
    expect(after).toEqual({ games: 0, players: 0, score_events: 0 });
  });

  test("in-progress and setup rows expose no delete control", async ({ page }) => {
    // In-progress game.
    await createStartedGame(page, "Live", ["Alice"]);
    await page.getByTestId("back-button").click();
    expect(await page.getByTestId("delete-Live").count()).toBe(0);

    // Setup (unstarted) legacy row: seeded straight into IndexedDB.
    await seedLegacyUnstartedGame(page, "NotStarted");
    await page.reload();
    await expect(page.getByTestId("game-item-NotStarted")).toBeVisible();
    expect(await page.getByTestId("delete-NotStarted").count()).toBe(0);

    // The row opens the scoring view directly (no dead setup route).
    await page.getByTestId("game-item-NotStarted").click();
    await expect(page.getByTestId("scoring-view")).toBeVisible();
  });

  test("home top menu cards sit side by side in landscape", async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    // A started game gives Home its third (resume) card. Wait for the
    // post-creation navigation so the game row is committed before Home
    // reloads (a bare goto races the IndexedDB write → "No games yet.").
    await createStartedGame(page, "Grid Game", ["Alice"]);
    await expect(page.getByTestId("scoring-view")).toBeVisible();
    await page.goto("/");
    // Dismiss the first-run install hint so it can't skew measurements.
    await expect(page.getByTestId("install-hint")).toBeVisible();
    await page.getByTestId("dismiss-install-hint").click();
    await expect(page.getByTestId("install-hint")).toHaveCount(0);

    // The templates entry (button.card) took the quick-picks card's slot
    // (game-templates task 6) — same three-card landscape row.
    const ids = ["new-game-card", "templates-entry", "resume-card"];
    const boxes: Array<{ x: number; y: number; width: number }> = [];
    for (const id of ids) {
      const card = page.getByTestId(id);
      await expect(card).toBeVisible();
      const box = await card.boundingBox();
      if (!box) throw new Error(`${id} has no bounding box`);
      boxes.push(box);
    }
    // One row, left to right, fully inside the viewport.
    const [first, second, third] = boxes;
    expect(Math.abs(first.y - second.y)).toBeLessThanOrEqual(2);
    expect(Math.abs(first.y - third.y)).toBeLessThanOrEqual(2);
    expect(first.x).toBeLessThan(second.x);
    expect(second.x).toBeLessThan(third.x);
    expect(third.x + third.width).toBeLessThanOrEqual(844);
    // The grid must not introduce horizontal overflow.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
