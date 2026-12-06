import { expect, test } from "@playwright/test";

import { createStartedGame } from "./helpers";

test.describe("history", () => {
  test("is reachable from the game screen", async ({ page }) => {
    await createStartedGame(page, "History Nav", ["Alice"]);
    await expect(page.getByTestId("scoring-view")).toBeVisible();

    await page.getByTestId("history-button").click();
    await expect(page.getByTestId("history-view")).toBeVisible();
  });

  test("lists events chronologically with player, delta, kind, timestamp", async ({
    page,
  }) => {
    await createStartedGame(page, "Timeline", ["Alice", "Bob"]);

    await page.getByTestId("chip-Alice-5").click(); // +5 add (Alice)
    await page.getByTestId("chip-Bob-10").click(); // +10 add (Bob)
    await page.getByTestId("sub-Alice").click(); // −1 add (Alice)

    // Edit Bob to 12 → correct event (+2).
    await page.getByTestId("edit-Bob").click();
    await page.getByTestId("edit-input-Bob").fill("12");
    await page.getByTestId("save-edit-Bob").click();
    await expect(page.getByTestId("total-Bob")).toHaveText("12");

    await page.getByTestId("history-button").click();
    await expect(page.getByTestId("history-view")).toBeVisible();

    const items = page.getByTestId(/^event-item-/);
    await expect(items).toHaveCount(4);

    // Chronological: order matches the seq-assigned append order.
    const seqs: number[] = [];
    for (let i = 0; i < 4; i++) {
      const testId = await items.nth(i).getAttribute("data-testid");
      seqs.push(Number(testId?.replace("event-item-", "")));
    }
    expect(seqs).toEqual([...seqs].sort((a, b) => a - b));

    // First event: Alice +5 (add).
    await expect(page.getByTestId("event-delta-1")).toHaveText("+5");
    await expect(page.getByTestId("event-kind-1")).toHaveText("add");
    await expect(items.nth(0)).toContainText("Alice");

    // Second event: Bob +10 (add).
    await expect(page.getByTestId("event-delta-2")).toHaveText("+10");
    await expect(page.getByTestId("event-kind-2")).toHaveText("add");
    await expect(items.nth(1)).toContainText("Bob");

    // Third: Alice −1; fourth: Bob correct +2.
    await expect(page.getByTestId("event-delta-3")).toHaveText("-1");
    await expect(page.getByTestId("event-kind-4")).toHaveText("correct");
    await expect(page.getByTestId("event-delta-4")).toHaveText("+2");

    // Every entry shows a non-empty timestamp and its running total.
    for (let i = 1; i <= 4; i++) {
      await expect(page.getByTestId(`event-ts-${i}`)).not.toHaveText("");
    }
    await expect(items.nth(3)).toContainText("total 12");
  });

  test("undo events appear in the timeline with kind undo", async ({ page }) => {
    await createStartedGame(page, "Undo Timeline", ["Cara"]);
    await page.getByTestId("chip-Cara-5").click();
    await page.getByTestId("undo-Cara").click();

    await page.getByTestId("history-button").click();
    await expect(page.getByTestId("history-view")).toBeVisible();

    await expect(page.getByTestId(/^event-item-/)).toHaveCount(2);
    await expect(page.getByTestId("event-kind-1")).toHaveText("add");
    await expect(page.getByTestId("event-delta-1")).toHaveText("+5");
    await expect(page.getByTestId("event-kind-2")).toHaveText("undo");
    await expect(page.getByTestId("event-delta-2")).toHaveText("-5");
    // Running total ends at 0.
    await expect(page.getByTestId(/^event-item-/).nth(1)).toContainText(
      "total 0",
    );
  });

  test("empty state for a game with no events", async ({ page }) => {
    await createStartedGame(page, "No Events", ["Zed"]);
    await page.getByTestId("history-button").click();
    await expect(page.getByTestId("history-empty")).toBeVisible();
    await expect(page.getByTestId(/^event-item-/)).toHaveCount(0);
  });
});