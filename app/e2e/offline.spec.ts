// Task 8: full offline create/score/resume flow with the network blocked
// (PLAN AC: "after one online load, airplane-mode reload allows full
// create/score/resume flow with zero network requests"). Runs against the
// production build on :4173; the service worker precaches the app shell, so
// `context.setOffline(true)` (airplane mode) means literally zero network
// requests can succeed — the app must run entirely from SW caches +
// IndexedDB (which is itself offline-capable).
import { expect, test, type Page } from "@playwright/test";

import { applyDraft, openPlayerCard } from "./helpers";
import { PREVIEW_BASE } from "./preview-server";

/** Drive the dedicated New Game page (#/new) — the old inline Home create
 * card no longer exists. */
async function createStartedGameOffline(
  page: Page,
  gameName: string,
  playerName: string,
): Promise<void> {
  await page.getByTestId("new-game-button").click();
  await page.getByTestId("new-game-name-input").fill(gameName);
  // Add-player sheet flow (game-config).
  await page.getByTestId("add-player-button").click();
  await expect(page.getByTestId("add-player-sheet")).toBeVisible();
  await page.getByTestId("sheet-player-name-input").fill(playerName);
  await page.getByTestId("sheet-add-button").click();
  await expect(page.getByTestId("add-player-sheet")).toHaveCount(0);
  await page.getByTestId("start-game-button").click();
  await expect(page.getByTestId("scoring-view")).toBeVisible();
}

test("full create/score/resume flow with network blocked", async ({
  page,
  context,
}) => {
  // One online load of the app; score a game so the event log exists.
  await page.goto(`${PREVIEW_BASE}/`);
  await createStartedGameOffline(page, "Offline Game", "Alice");
  await openPlayerCard(page, "Alice");
  await page.getByTestId("chip-Alice-5").click();
  await applyDraft(page);
  await expect(page.getByTestId("total-Alice")).toHaveText("5");

  // Wait until the service worker controls the page (registration fires on
  // load; install precaches the shell + built assets before claim()).
  await page.waitForFunction(
    () => !!navigator.serviceWorker.controller,
    undefined,
    { timeout: 15_000 },
  );

  // Airplane mode: no network whatsoever.
  await context.setOffline(true);

  // Offline reload boots the app from the SW-cached shell, and the
  // in-progress game resumes with all events intact (IndexedDB is offline).
  await page.reload();
  await expect(page.getByTestId("scoring-view")).toBeVisible();
  await expect(page.getByTestId("total-Alice")).toHaveText("5");

  // Offline scoring continues to work.
  await openPlayerCard(page, "Alice");
  await page.getByTestId("chip-Alice-10").click();
  await applyDraft(page);
  await expect(page.getByTestId("total-Alice")).toHaveText("15");

  // Full offline create flow: new game, players, scoring.
  await page.getByTestId("back-button").click();
  await expect(page.getByTestId("game-list")).toBeVisible();
  await createStartedGameOffline(page, "Offline Created", "Bob");
  await openPlayerCard(page, "Bob");
  await page.getByTestId("chip-Bob-10").click();
  await applyDraft(page);
  await expect(page.getByTestId("total-Bob")).toHaveText("10");

  // Offline resume after another reload.
  await page.reload();
  await expect(page.getByTestId("scoring-view")).toBeVisible();
  await expect(page.getByTestId("total-Bob")).toHaveText("10");

  await context.setOffline(false);
});