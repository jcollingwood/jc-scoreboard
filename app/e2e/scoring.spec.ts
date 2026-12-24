import { expect, test } from "@playwright/test";

import { closePlayerCard, createStartedGame, openPlayerCard } from "./helpers";

test.describe("scoring", () => {
  test("quick-pick chips append events and update totals instantly", async ({
    page,
  }) => {
    // Quick picks extended with −1 so the decrement chip is covered here.
    await createStartedGame(page, "Scoring Game", ["Alice", "Bob"], {
      quickPicks: [-1, 1, 5, 10],
    });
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

    // Decrement via the −1 quick-pick chip (testid: chip-Alice--1).
    await page.getByTestId("chip-Alice--1").click();
    await expect(page.getByTestId("total-Alice")).toHaveText("15");
  });

  test("decrement is clamped at 0 with a visible cue", async ({ page }) => {
    // Games are born ALLOW-negative (D-26) — the clamp path needs the
    // option explicitly OFF to stay covered. Quick picks extended with −1
    // so the decrement chip exercises the clamp.
    await createStartedGame(page, "Clamp Game", ["Bob"], {
      allowNegative: false,
      quickPicks: [-1, 1, 5, 10],
    });
    await expect(page.getByTestId("total-Bob")).toHaveText("0");

    await openPlayerCard(page, "Bob");
    await page.getByTestId("chip-Bob--1").click();
    await expect(page.getByTestId("total-Bob")).toHaveText("0");
    // The clamp cue lives inside the adjustment card.
    await expect(page.getByTestId("clamp-cue")).toBeVisible();
    await expect(page.getByTestId("clamp-cue")).toContainText("Bob");

    // Scoring again clears the cue.
    await page.getByTestId("chip-Bob-1").click();
    await expect(page.getByTestId("clamp-cue")).toHaveCount(0);
    await expect(page.getByTestId("total-Bob")).toHaveText("1");
  });

  test("with the option on (the default), −1 taps and free-form edits may go negative", async ({
    page,
  }) => {
    // No allowNegative opt: the game is born with negatives ALLOWED
    // (D-26 default). Quick picks extended with −1 for the decrement chip.
    await createStartedGame(page, "Negative Allowed", ["Alice"], {
      quickPicks: [-1, 1, 5, 10],
    });
    await expect(page.getByTestId("total-Alice")).toHaveText("0");

    await openPlayerCard(page, "Alice");
    // Quick-pick chip path: no clamp — the −1 chip takes the total below 0.
    await page.getByTestId("chip-Alice--1").click();
    await expect(page.getByTestId("total-Alice")).toHaveText("-1");
    await expect(page.getByTestId("clamp-cue")).toHaveCount(0);

    // Free-form edit path: a negative target is accepted too.
    await page.getByTestId("edit-Alice").click();
    await page.getByTestId("edit-input-Alice").fill("-7");
    await page.getByTestId("save-edit-Alice").click();
    await expect(page.getByTestId("total-Alice")).toHaveText("-7");
    await expect(page.getByTestId("clamp-cue")).toHaveCount(0);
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
    // Docked on the right, expanded to fill available width (min(560px, 100vw-20px))
    // while still leaving a visible strip of the player grid on the left.
    expect(box.x + box.width).toBeGreaterThan(844 - 20);
    expect(box.x).toBeGreaterThan(100);
    expect(box.y).toBeLessThan(100);
    const header = await page.getByTestId("game-header").boundingBox();
    expect(header).not.toBeNull();
    if (header) {
      // The dock must clear the header bar entirely (no overlap at any size).
      expect(box.y).toBeGreaterThanOrEqual(header.y + header.height);
    }
    await closePlayerCard(page);
  });

  test("adjustment sheet columns grid in landscape, stack in portrait", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await createStartedGame(page, "Cols Game", ["Alice", "Bob"]);
    await openPlayerCard(page, "Alice");
    const cols = page.getByTestId("adjust-sheet").locator(".sheet-cols");
    expect(
      await cols.evaluate((el) => getComputedStyle(el).display),
    ).toBe("grid");
    await closePlayerCard(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await openPlayerCard(page, "Alice");
    expect(
      await cols.evaluate((el) => getComputedStyle(el).display),
    ).toBe("contents");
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

  test("with 4 players the card grid fills the viewport height", async ({
    page,
  }) => {
    await createStartedGame(page, "Fill Game", [
      "Priya",
      "Alexander",
      "Jo",
      "Dana",
    ]);
    // Dismiss the first-run install hint so the screen owns the full
    // viewport (it otherwise sits above the 100dvh scoring screen).
    await expect(page.getByTestId("install-hint")).toBeVisible();
    await page.getByTestId("dismiss-install-hint").click();
    await expect(page.getByTestId("install-hint")).toHaveCount(0);
    await expect(page.getByTestId("scoring-view")).toBeVisible();

    // Default viewport is 390×844 (playwright.config).
    const gridBox = await page.getByTestId("player-rows").boundingBox();
    expect(gridBox).not.toBeNull();
    if (!gridBox) return;

    // The grid box reaches (near) the viewport bottom...
    expect(gridBox.y + gridBox.height).toBeGreaterThanOrEqual(844 - 48);

    // ...and the rows actually fill it: the lowest card's bottom sits within
    // the grid's bottom padding of the viewport edge (not content-height).
    // Roster order isn't insertion order, so scan every card.
    const lowestCardBottom = await page.evaluate(() => {
      const cards = document.querySelectorAll('[data-testid^="player-row-"]');
      let bottom = 0;
      cards.forEach((el) => {
        bottom = Math.max(bottom, el.getBoundingClientRect().bottom);
      });
      return bottom;
    });
    expect(lowestCardBottom).toBeGreaterThanOrEqual(844 - 96);
  });

  test("exactly one star badge sits on the leader's card", async ({
    page,
  }) => {
    await createStartedGame(page, "Badge Game", ["Alice", "Bob"]);
    await expect(page.getByTestId("scoring-view")).toBeVisible();

    // No leader mark at 0–0 (a 0-point game has no leader).
    await expect(page.getByTestId("star-badge")).toHaveCount(0);

    // Alice takes the lead.
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await closePlayerCard(page);

    const badge = page.getByTestId("star-badge");
    await expect(badge).toHaveCount(1);
    await expect(badge).toBeVisible();
    // The badge sits on the leader's card — and nowhere else.
    await expect(
      page.getByTestId("player-row-Alice").getByTestId("star-badge"),
    ).toHaveCount(1);
    await expect(
      page.getByTestId("player-row-Bob").getByTestId("star-badge"),
    ).toHaveCount(0);
  });

  test("cards carry no Leader! text; the sheet header keeps it", async ({
    page,
  }) => {
    await createStartedGame(page, "Tagless Cards", ["Alice", "Bob"]);
    await expect(page.getByTestId("scoring-view")).toBeVisible();

    // Establish a leader so the mark logic is live.
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await closePlayerCard(page);

    // No card contains "Leader!" — the star badge is the only card mark.
    await expect(page.getByTestId("player-rows")).not.toContainText(
      "Leader!",
    );

    // The adjustment-card header still shows the tag — for the leader only.
    await openPlayerCard(page, "Alice");
    await expect(page.getByTestId("adjust-sheet")).toContainText("Leader!");
    await closePlayerCard(page);
    await openPlayerCard(page, "Bob");
    await expect(page.getByTestId("adjust-sheet")).not.toContainText(
      "Leader!",
    );
  });
});
