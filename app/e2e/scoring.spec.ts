import { expect, test } from "@playwright/test";

import { createStartedGame } from "./helpers";

test.describe("scoring", () => {
  test("quick-pick chips and − buttons append events and update totals instantly", async ({
    page,
  }) => {
    await createStartedGame(page, "Scoring Game", ["Alice", "Bob"]);
    await expect(page.getByTestId("scoring-view")).toBeVisible();
    await expect(page.getByTestId("total-Alice")).toHaveText("0");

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

    await page.getByTestId("sub-Bob").click();
    await expect(page.getByTestId("total-Bob")).toHaveText("0");
    await expect(page.getByTestId("clamp-cue")).toBeVisible();
    await expect(page.getByTestId("clamp-cue")).toContainText("Bob");

    // Scoring again clears the cue.
    await page.getByTestId("chip-Bob-1").click();
    await expect(page.getByTestId("clamp-cue")).toHaveCount(0);
    await expect(page.getByTestId("total-Bob")).toHaveText("1");
  });

  test("no horizontal scrolling at 390×844 in the scoring view", async ({ page }) => {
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
});
