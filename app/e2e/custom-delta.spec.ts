// Custom-delta scoring (D-27): the opt-in "+/−" chip opens a rotary dial for
// arbitrary add/subtract deltas, recorded as a plain signed `add` event.
// Covers the "Free scoring" preset (custom-only game), the dial → apply path,
// the D-26 clamp on subtract, and the absence of the chip on opted-out games.
import { expect, test, type Page } from "@playwright/test";

import {
  addPlayerViaSheet,
  createStartedGame,
  openPlayerCard,
  setGameAllowNegative,
} from "./helpers";

/** Start a game from the "Free scoring" preset (BUILT_IN_TEMPLATES index 4:
 * empty quick picks + custom_delta on) via the New Game page, landing on its
 * scoring screen. The template carries custom_delta at creation, so no
 * post-creation IDB override + reload is needed. */
async function startFreeScoringGame(
  page: Page,
  gameName: string,
  playerNames: string[],
): Promise<void> {
  await page.goto("/");
  await page.getByTestId("new-game-button").click();
  await page.getByTestId("new-game-name-input").fill(gameName);
  await page.getByTestId("template-chooser-row").click();
  await expect(page.getByTestId("template-sheet")).toBeVisible();
  await page.getByTestId("template-row-preset-4").click();
  await expect(page.getByTestId("template-sheet")).toHaveCount(0);
  for (const name of playerNames) {
    await addPlayerViaSheet(page, name);
  }
  await page.getByTestId("start-game-button").click();
  await page.waitForURL(/#\/game\//);
}

/** Tap the dial ring at a target value (1..100) so CustomDeltaPicker's
 * pointer→angle math sets that amount. Value v sits at angle -135 + 2.7v
 * degrees (0 = 12 o'clock); v=50 is straight up. The click coordinates are
 * derived from the rendered box so the test is resolution/scale-independent. */
async function tapDialValue(page: Page, value: number): Promise<void> {
  const dial = page.locator("svg.dial");
  await dial.scrollIntoViewIfNeeded();
  const box = await dial.boundingBox();
  if (!box) throw new Error("dial not found");
  const theta = ((-135 + (value / 100) * 270) * Math.PI) / 180;
  const vx = 120 + 92 * Math.sin(theta);
  const vy = 120 - 92 * Math.cos(theta);
  await page.mouse.click(box.x + (vx / 240) * box.width, box.y + (vy / 240) * box.height);
}

test.describe("custom-delta scoring (D-27)", () => {
  test("the Free scoring preset makes a custom-only game: ± chip, no quick picks", async ({
    page,
  }) => {
    await startFreeScoringGame(page, "Dial Night", ["Alice", "Bob"]);
    await openPlayerCard(page, "Alice");

    // Only the "+/−" chip — the preset ships no quick picks.
    await expect(page.getByTestId("chip-custom-Alice")).toBeVisible();
    await expect(page.getByTestId("chip-Alice-1")).toHaveCount(0);
    await expect(page.getByTestId("chip-Alice-5")).toHaveCount(0);
    await expect(page.getByTestId("chip-Alice-10")).toHaveCount(0);
  });

  test("the chip opens the dial; tapping a value and applying scores it", async ({
    page,
  }) => {
    await startFreeScoringGame(page, "Dial Night", ["Alice", "Bob"]);
    await openPlayerCard(page, "Alice");

    // Chip toggles the picker open; dial + signed readout + actions appear.
    await page.getByTestId("chip-custom-Alice").click();
    await expect(page.locator("svg.dial")).toBeVisible();
    await expect(page.locator(".dial-readout")).toHaveText("+1"); // default amount

    // Tap the ring at 50 → readout flips to +50 (pointer→angle math).
    await tapDialValue(page, 50);
    await expect(page.locator(".dial-readout")).toHaveText("+50");

    // Apply routes through applyDelta → score updates, picker closes.
    await page.getByTestId("delta-apply").click();
    await expect(page.locator("svg.dial")).toHaveCount(0);
    await expect(page.locator(".sheet-score")).toHaveText("50");
  });

  test("subtract clamps at the current total when negatives are off (D-26)", async ({
    page,
  }) => {
    await startFreeScoringGame(page, "Clamp Night", ["Alice"]);
    const gameId = new URL(page.url()).hash.slice("#/game/".length);
    await setGameAllowNegative(page, gameId, false);
    await page.reload();

    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-custom-Alice").click();
    await page.getByTestId("delta-dir-sub").click();
    // Total is 0; subtracting the default 1 would go below 0 → clamp cue,
    // no event appended, picker stays open (Apply remains available).
    await page.getByTestId("delta-apply").click();
    await expect(page.getByTestId("clamp-cue")).toBeVisible();
    await expect(page.locator("svg.dial")).toBeVisible();
    await expect(page.locator(".sheet-score")).toHaveText("0");
  });

  test("games that did not opt in show no ± chip", async ({ page }) => {
    await createStartedGame(page, "Classic Night", ["Alice"]);
    await openPlayerCard(page, "Alice");
    await expect(page.getByTestId("chip-custom-Alice")).toHaveCount(0);
    // Quick picks are present as usual.
    await expect(page.getByTestId("chip-Alice-1")).toBeVisible();
  });
});