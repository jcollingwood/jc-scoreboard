import { expect, type Page } from "@playwright/test";

/** Open a player's adjustment card. Scoring controls (chips, undo, edit)
 * live inside the per-player sheet, so specs must open the card first. */
export async function openPlayerCard(page: Page, name: string): Promise<void> {
  await page.getByTestId(`player-row-${name}`).click();
  await expect(page.getByTestId("adjust-sheet")).toBeVisible();
}

/** Close the adjustment card via its Done button (the scrim would otherwise
 * intercept taps on header/grid controls). */
export async function closePlayerCard(page: Page): Promise<void> {
  await page.getByTestId("sheet-done").click();
  await expect(page.getByTestId("adjust-sheet")).toHaveCount(0);
}

/** Create a started game with the given players via the New Game page (#/new)
 * and land on its scoring screen. Quick picks are left at the app default. */
export async function createStartedGame(
  page: Page,
  gameName: string,
  playerNames: string[],
): Promise<void> {
  await page.goto("/");
  await page.getByTestId("new-game-button").click();
  await page.getByTestId("new-game-name-input").fill(gameName);
  for (const name of playerNames) {
    await page.getByTestId("player-name-input").fill(name);
    await page.getByTestId("add-player-button").click();
  }
  await page.getByTestId("start-game-button").click();
}
