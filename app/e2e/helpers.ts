import type { Page } from "@playwright/test";

/** Create a started game with the given players and land on its scoring
 * screen. Returns nothing; page ends on the scoring view. */
export async function createStartedGame(
  page: Page,
  gameName: string,
  playerNames: string[],
): Promise<void> {
  await page.goto("/");
  await page.getByTestId("new-game-input").fill(gameName);
  await page.getByTestId("create-game-button").click();
  for (const name of playerNames) {
    await page.getByTestId("player-name-input").fill(name);
    await page.getByTestId("add-player-button").click();
  }
  await page.getByTestId("start-game-button").click();
}
