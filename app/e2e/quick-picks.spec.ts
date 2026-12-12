// Configurable quick-pick increments: HomeScreen settings card + GameScreen
// consumption. See docs/features/v1-refinements/PLAN.md §2.
import { expect, test } from "@playwright/test";

import { createStartedGame } from "./helpers";

test.describe("quick picks", () => {
  test("renders the default +1 +5 +10 chips when no setting is stored", async ({
    page,
  }) => {
    await createStartedGame(page, "Defaults", ["Alice"]);
    await expect(page.getByTestId("chip-Alice-1")).toBeVisible();
    await expect(page.getByTestId("chip-Alice-5")).toBeVisible();
    await expect(page.getByTestId("chip-Alice-10")).toBeVisible();
    // No non-default chips.
    await expect(page.getByTestId("chip-Alice-2")).toHaveCount(0);
  });

  test("setting '2, 3' makes GameScreen render +2/+3 that score correctly and persist", async ({
    page,
  }) => {
    // Set the quick picks from Home.
    await page.goto("/");
    await page.getByTestId("edit-quick-picks-button").click();
    await page.getByTestId("quick-picks-input").fill("2, 3");
    await page.getByTestId("save-quick-picks-button").click();

    // Display mode shows the new chips.
    await expect(page.getByTestId("qp-chip-2")).toBeVisible();
    await expect(page.getByTestId("qp-chip-3")).toBeVisible();
    await expect(page.getByTestId("edit-quick-picks-button")).toBeVisible();

    // GameScreen consumes them: +2/+3 chips, no defaults.
    await createStartedGame(page, "Custom", ["Alice"]);
    await expect(page.getByTestId("chip-Alice-2")).toBeVisible();
    await expect(page.getByTestId("chip-Alice-3")).toBeVisible();
    await expect(page.getByTestId("chip-Alice-1")).toHaveCount(0);
    await expect(page.getByTestId("chip-Alice-5")).toHaveCount(0);

    // Tapping appends the right deltas.
    await page.getByTestId("chip-Alice-2").click();
    await expect(page.getByTestId("total-Alice")).toHaveText("2");
    await page.getByTestId("chip-Alice-3").click();
    await expect(page.getByTestId("total-Alice")).toHaveText("5");

    // Persists across a full reload.
    await page.reload();
    await expect(page.getByTestId("scoring-view")).toBeVisible();
    await expect(page.getByTestId("chip-Alice-2")).toBeVisible();
    await expect(page.getByTestId("chip-Alice-3")).toBeVisible();
    await expect(page.getByTestId("total-Alice")).toHaveText("5");
  });

  test("invalid quick-pick input shows an error cue and keeps the stored value", async ({
    page,
  }) => {
    await page.goto("/");
    // Defaults shown initially (no setting yet).
    await expect(page.getByTestId("qp-chip-1")).toBeVisible();

    await page.getByTestId("edit-quick-picks-button").click();
    await page.getByTestId("quick-picks-input").fill("0, -1");
    await page.getByTestId("save-quick-picks-button").click();

    // Error cue shown; still in edit mode (input + Save present).
    const err = page.getByTestId("quick-picks-error");
    await expect(err).toBeVisible();
    await expect(page.getByTestId("quick-picks-input")).toBeVisible();
    await expect(page.getByTestId("save-quick-picks-button")).toBeVisible();

    // Cancel back to display mode: old (default) value unchanged.
    await page.getByTestId("cancel-quick-picks-button").click();
    await expect(err).toHaveCount(0);
    await expect(page.getByTestId("qp-chip-1")).toBeVisible();
    await expect(page.getByTestId("qp-chip-5")).toBeVisible();
    await expect(page.getByTestId("qp-chip-10")).toBeVisible();
  });
});
