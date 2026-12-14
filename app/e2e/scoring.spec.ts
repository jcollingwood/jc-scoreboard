import { expect, test } from "@playwright/test";

import { closePlayerCard, createStartedGame, openPlayerCard } from "./helpers";

test.describe("scoring", () => {
  test("quick-pick chips and − buttons append events and update totals instantly", async ({
    page,
  }) => {
    await createStartedGame(page, "Scoring Game", ["Alice", "Bob"]);
    await expect(page.getByTestId("scoring-view")).toBeVisible();
    await expect(page.getByTestId("total-Alice")).toHaveText("0");

    // Scoring controls live in the player's adjustment card.
    await openPlayerCard(page, "Alice");

    // Quick-pick chips (defaults: 1, 5, 10).
    await page.getByTestId("chip-Alice-5").click();
    await expect(page.getByTestId("total-Alice")).toHaveText("5");
    await page.getByTestId("chip-Alice-10").click();
    await expect(page.getByTestId("total-Alice")).toHaveText("15");
    await page.getByTestId("chip-Alice-1").click();
    await expect(page.getByTestId("total-Alice")).toHaveText("16");

    // Other players are unaffected.
    await expect(page.getByTestId("total-Bob")).toHaveText("0");

    // Decrement.
    await page.getByTestId("sub-Alice").click();
    await expect(page.getByTestId("total-Alice")).toHaveText("15");
  });

  test("decrement is clamped at 0 with a visible cue", async ({ page }) => {
    await createStartedGame(page, "Clamp Game", ["Bob"]);
    await expect(page.getByTestId("total-Bob")).toHaveText("0");

    await openPlayerCard(page, "Bob");
    await page.getByTestId("sub-Bob").click();
    await expect(page.getByTestId("total-Bob")).toHaveText("0");
    // The clamp cue lives inside the adjustment card.
    await expect(page.getByTestId("clamp-cue")).toBeVisible();
    await expect(page.getByTestId("clamp-cue")).toContainText("Bob");

    // Scoring again clears the cue.
    await page.getByTestId("chip-Bob-1").click();
    await expect(page.getByTestId("clamp-cue")).toHaveCount(0);
    await expect(page.getByTestId("total-Bob")).toHaveText("1");
  });

  test("no horizontal scrolling at 390×844 in the scoring view", async ({
    page,
  }) => {
    await createStartedGame(page, "Narrow Game", ["Alexandria", "Bartholomew"]);
    await expect(page.getByTestId("scoring-view")).toBeVisible();

    const overflow = await page.evaluate(() => ({
      docScrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.docScrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
    expect(overflow.bodyScrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
  });

  test("adjustment card docks on the right in landscape", async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await createStartedGame(page, "Landscape Game", ["Alice", "Bob"]);
    // Dismiss the first-run install hint: while visible it pushes the header
    // down, and the docked sheet is viewport-anchored (fixed top).
    await expect(page.getByTestId("install-hint")).toBeVisible();
    await page.getByTestId("dismiss-install-hint").click();
    await expect(page.getByTestId("install-hint")).toHaveCount(0);
    await expect(page.getByTestId("scoring-view")).toBeVisible();

    await openPlayerCard(page, "Alice");
    // Let the slide-in transition (240ms) settle before measuring.
    await page.waitForTimeout(400);

    const sheet = page.getByTestId("adjust-sheet");
    const box = await sheet.boundingBox();
    expect(box).not.toBeNull();
    if (!box) return;
    // Docked on the right side (not a bottom sheet): right edge flush with
    // the viewport, starting under the slim header without overlapping it.
    expect(box.x + box.width).toBeGreaterThan(844 - 20);
    expect(box.x).toBeGreaterThan(844 / 2);
    expect(box.y).toBeLessThan(100);
    const header = await page.getByTestId("game-header").boundingBox();
    expect(header).not.toBeNull();
    if (header) {
      // The dock must clear the header bar entirely (no overlap at any size).
      expect(box.y).toBeGreaterThanOrEqual(header.y + header.height);
    }
    await closePlayerCard(page);
  });

  test("adjustment card closes via scrim tap and Escape", async ({ page }) => {
    await createStartedGame(page, "Close Paths", ["Alice", "Bob"]);
    await expect(page.getByTestId("scoring-view")).toBeVisible();

    // Tapping the scrim (above the sheet) closes the card.
    await openPlayerCard(page, "Alice");
    await page
      .getByTestId("sheet-scrim")
      .click({ position: { x: 195, y: 40 } });
    await expect(page.getByTestId("adjust-sheet")).toHaveCount(0);

    // Escape closes it too.
    await openPlayerCard(page, "Bob");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("adjust-sheet")).toHaveCount(0);
  });
});