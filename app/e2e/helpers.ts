import type { Page } from "@playwright/test";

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
