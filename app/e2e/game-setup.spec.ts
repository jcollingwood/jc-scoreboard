import { expect, test } from "@playwright/test";

test.describe("game setup", () => {
  test("creates a game and lists it among saved games", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("new-game-input").fill("Friday Cards");
    await page.getByTestId("create-game-button").click();

    // Creation lands on the setup screen for the new game.
    await expect(page.getByTestId("setup-title")).toHaveText("Friday Cards");

    // Back home: the game appears in the saved-games list.
    await page.getByTestId("back-button").click();
    await expect(page.getByTestId("game-item-Friday Cards")).toBeVisible();
  });

  test("adds, renames, and removes players before start", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("new-game-input").fill("Yard Games");
    await page.getByTestId("create-game-button").click();

    for (const name of ["Alice", "Bob", "Cara"]) {
      await page.getByTestId("player-name-input").fill(name);
      await page.getByTestId("add-player-button").click();
    }
    await expect(page.getByTestId("player-item-Alice")).toBeVisible();
    await expect(page.getByTestId("player-item-Bob")).toBeVisible();
    await expect(page.getByTestId("player-item-Cara")).toBeVisible();

    // Rename Cara → Carol.
    await page.getByTestId("rename-Cara").click();
    await page.getByTestId("rename-input-Cara").fill("Carol");
    await page.getByTestId("save-rename-Cara").click();
    await expect(page.getByTestId("player-item-Carol")).toBeVisible();
    await expect(page.getByTestId("player-item-Cara")).toHaveCount(0);

    // Remove Bob.
    await page.getByTestId("remove-Bob").click();
    await expect(page.getByTestId("player-item-Bob")).toHaveCount(0);
    await expect(page.getByTestId("player-item-Alice")).toBeVisible();
  });

  test("persists games and rosters across reload", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("new-game-input").fill("Persistent");
    await page.getByTestId("create-game-button").click();
    await page.getByTestId("player-name-input").fill("Dave");
    await page.getByTestId("add-player-button").click();
    await expect(page.getByTestId("player-item-Dave")).toBeVisible();

    await page.reload();
    // Hash routing survives reload: still on the setup screen, roster intact.
    await expect(page.getByTestId("setup-title")).toHaveText("Persistent");
    await expect(page.getByTestId("player-item-Dave")).toBeVisible();

    // Full reload to home: game still listed.
    await page.goto("/");
    await expect(page.getByTestId("game-item-Persistent")).toBeVisible();
  });

  test("navigates into a game from the list", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("new-game-input").fill("Trip In");
    await page.getByTestId("create-game-button").click();
    await page.getByTestId("back-button").click();
    await page.getByTestId("game-item-Trip In").click();
    await expect(page.getByTestId("setup-title")).toHaveText("Trip In");
  });
});
