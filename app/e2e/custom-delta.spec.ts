// Composed scoring sheet (D-27 gate, D-29 composed model): in a custom-delta
// game the REVOLVE dial renders AUTOMATICALLY in the adjustment sheet and
// feeds the SAME signed draft as the chips — one Apply commits the
// whole draft as a plain signed `add` event. Covers the "Free scoring"
// preset (dial-only game), the spin → apply path, the D-28 clamp-at-total
// commit semantics (a draft below 0 clamps the COMMITTED amount at the
// player's total + the standard cue; a draft that clamps to zero DISABLES
// Apply and appends nothing), and the absence of the dial on opted-out games.
import { expect, test, type Page } from "@playwright/test";

import {
  addPlayerViaSheet,
  createStartedGame,
  openPlayerCard,
  setGameAllowNegative,
  spinDial,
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

/** Read the raw score_events for the open game straight from IndexedDB,
 * sorted by seq — proves what was actually appended (delta + kind), or that
 * nothing was (the D-29 zero-clamp edge). */
async function readRawEvents(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("jc-scoreboard");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const rows = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
      const req = db
        .transaction("score_events", "readonly")
        .objectStore("score_events")
        .getAll();
      req.onsuccess = () => resolve(req.result as Record<string, unknown>[]);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows.sort(
      (a, b) =>
        (a.seq as number) - (b.seq as number) ||
        (a.ts as number) - (b.ts as number),
    );
  });
}

test.describe("custom-delta scoring (D-27 gate, D-29 composed sheet)", () => {
  test("the Free scoring preset makes a dial-only game: dial auto-shown, no quick picks", async ({
    page,
  }) => {
    await startFreeScoringGame(page, "Dial Night", ["Alice", "Bob"]);
    await openPlayerCard(page, "Alice");

    // D-29: the dial renders immediately on sheet open — no chip tap.
    await expect(page.locator("svg.dial")).toBeVisible();
    await expect(page.locator(".dial-readout")).toHaveText("0");
    await expect(page.locator(".dial-sub")).toHaveText("spin to score");
    // The preset ships no quick picks — the chip row holds the always-present
    // ±1 defaults (chipRowFor folds them into EVERY format) plus the reset.
    await expect(page.getByTestId("chip-Alice--1")).toHaveText("−1");
    await expect(page.getByTestId("chip-Alice-1")).toHaveText("+1");
    await expect(page.getByTestId("chip-Alice-5")).toHaveCount(0);
    await expect(page.getByTestId("chip-Alice-10")).toHaveCount(0);
    // Draft 0: reset + Apply disabled, hero shows the unchanged total.
    await expect(page.getByTestId("reset-Alice")).toBeDisabled();
    await expect(page.getByTestId("draft-apply")).toBeDisabled();
    await expect(page.getByTestId("draft-preview")).toContainText("0");
  });

  test("spinning the dial and applying scores the composed draft; toast confirms", async ({
    page,
  }) => {
    await startFreeScoringGame(page, "Dial Night", ["Alice", "Bob"]);
    await openPlayerCard(page, "Alice");

    await expect(page.locator("svg.dial")).toBeVisible();
    await expect(page.locator(".dial-readout")).toHaveText("0");

    // Spin CW 50 points → readout +50, hero projects 0 → 50, badge +50.
    await spinDial(page, 50);
    await expect(page.locator(".dial-readout")).toHaveText("+50");
    await expect(page.getByTestId("draft-preview")).toContainText("50");
    await expect(page.getByTestId("draft-apply")).toHaveText("Apply +50");

    // Apply commits the whole draft as ONE event; sheet closes + toast.
    await page.getByTestId("draft-apply").click();
    await expect(page.getByTestId("adjust-sheet")).toHaveCount(0);
    await expect(page.getByTestId("total-Alice")).toHaveText("50");
    await expect(page.getByTestId("toast")).toContainText("+50 applied to Alice");
    // The append is a plain signed `add` event (D-27 unchanged).
    const events = await readRawEvents(page);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ delta: 50, kind: "add" });
  });

  test("subtract below the total clamps at the total, commits the clamped amount + cue (D-28/D-29)", async ({
    page,
  }) => {
    await startFreeScoringGame(page, "Clamp Night", ["Alice"]);
    const gameId = new URL(page.url()).hash.slice("#/game/".length);
    await setGameAllowNegative(page, gameId, false);
    await page.reload();

    await openPlayerCard(page, "Alice");
    // Score +5 through the dial so there is a total to clamp against.
    await spinDial(page, 5);
    await page.getByTestId("draft-apply").click();
    await expect(page.getByTestId("total-Alice")).toHaveText("5");

    // Subtract 10 at a total of 5: the composed delta clamps at −5 — the
    // hero projects 5 → 0, the clamp cue shows, and Apply carries the
    // CLAMPED amount (−5), landing the total at 0.
    await openPlayerCard(page, "Alice");
    await spinDial(page, -10);
    await expect(page.locator(".dial-readout")).toHaveText("−10");
    await expect(page.getByTestId("draft-preview")).toContainText("0");
    const cue = page.getByTestId("clamp-cue");
    await expect(cue).toBeVisible();
    await expect(cue).toContainText("Alice only has 5");
    await expect(page.getByTestId("draft-apply")).toHaveText("Apply −5");
    await page.getByTestId("draft-apply").click();
    await expect(page.getByTestId("total-Alice")).toHaveText("0");
    // The clamped amount was appended as one signed `add` event (−5).
    const events = await readRawEvents(page);
    expect(events).toHaveLength(2);
    expect(events[1]).toMatchObject({ delta: -5, kind: "add" });
  });

  test("subtract at total 0 clamps to zero: cue shown, Apply DISABLED, NO event (D-29 zero edge)", async ({
    page,
  }) => {
    await startFreeScoringGame(page, "Zero Night", ["Alice"]);
    const gameId = new URL(page.url()).hash.slice("#/game/".length);
    await setGameAllowNegative(page, gameId, false);
    await page.reload();

    await openPlayerCard(page, "Alice");
    // Total is 0; a negative draft would go below 0 → the composed delta
    // clamps to 0: the clamp cue shows, Apply DISABLES (nothing to commit),
    // and no event is ever appended.
    await spinDial(page, -10);
    const cue = page.getByTestId("clamp-cue");
    await expect(cue).toBeVisible();
    await expect(cue).toContainText("Alice only has 0");
    await expect(page.getByTestId("draft-apply")).toBeDisabled();
    await expect(page.getByTestId("draft-preview")).toContainText("0");
    const events = await readRawEvents(page);
    expect(events).toHaveLength(0);
  });

  test("games that did not opt in show no dial", async ({ page }) => {
    await createStartedGame(page, "Classic Night", ["Alice"]);
    await openPlayerCard(page, "Alice");
    // Classic game: composed chips + Apply — no dial (D-27 gate).
    await expect(page.locator("svg.dial")).toHaveCount(0);
    await expect(page.getByTestId("draft-apply")).toBeDisabled(); // draft 0
    // Quick picks are present as usual; tapping one feeds the DRAFT.
    await expect(page.getByTestId("chip-Alice-1")).toBeVisible();
    await page.getByTestId("chip-Alice-5").click();
    await expect(page.getByTestId("draft-apply")).toHaveText("Apply +5");
    await expect(page.getByTestId("reset-Alice")).toBeEnabled();
  });
});