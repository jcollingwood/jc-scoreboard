// Custom-delta scoring (D-27, flattened by D-28): in a custom-delta game the
// rotary dial renders AUTOMATICALLY in the adjustment sheet — no "+/−" chip
// tap — and records as a plain signed `add` event. Covers the "Free scoring"
// preset (dial-only game), the dial → apply path, the D-28 clamp-at-total
// commit semantics (subtract below 0 clamps at the player's total, commits
// the clamped amount + the standard cue; a clamped-to-zero delta appends no
// event), and the absence of the dial on opted-out games.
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
 * degrees (0 = 12 o'clock); v=50 is straight up. The click offset is derived
 * from the rendered box so the test is resolution/scale-independent (the
 * 240-unit viewBox geometry is unchanged by the flat-sheet rework).
 *
 * The tap goes through the locator click (NOT page.mouse.click): right after
 * the sheet opens, the slide-in transition is still running and the dial can
 * sit off-viewport (the dock-top sheet slides in from ABOVE) — a raw mouse
 * click would land at stale coordinates on nothing. The locator click waits
 * for the element to be stable (unchanged box across two consecutive frames)
 * before dispatching. `position` is relative to the element's top-left, and
 * the slide only translates the sheet (no scaling), so the offset computed
 * from the box is valid whenever the click lands. */
async function tapDialValue(page: Page, value: number): Promise<void> {
  const dial = page.locator("svg.dial");
  await dial.scrollIntoViewIfNeeded();
  const box = await dial.boundingBox();
  if (!box) throw new Error("dial not found");
  const theta = ((-135 + (value / 100) * 270) * Math.PI) / 180;
  const vx = 120 + 92 * Math.sin(theta);
  const vy = 120 - 92 * Math.cos(theta);
  await dial.click({
    position: { x: (vx / 240) * box.width, y: (vy / 240) * box.height },
  });
}

/** Read the raw score_events for the open game straight from IndexedDB,
 * sorted by seq — proves what was actually appended (delta + kind), or that
 * nothing was (the D-28 zero-clamp edge). */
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

test.describe("custom-delta scoring (D-27/D-28 flat sheet)", () => {
  test("the Free scoring preset makes a dial-only game: dial auto-shown, no quick picks, no ± chip", async ({
    page,
  }) => {
    await startFreeScoringGame(page, "Dial Night", ["Alice", "Bob"]);
    await openPlayerCard(page, "Alice");

    // D-28: the dial renders immediately on sheet open — no chip tap.
    await expect(page.locator("svg.dial")).toBeVisible();
    await expect(page.locator(".dial-readout")).toHaveText("+1"); // default amount
    // The "+/−" chip is retired entirely (no chip-custom-* testids anywhere).
    await expect(page.locator('[data-testid^="chip-custom-"]')).toHaveCount(0);
    // The preset ships no quick picks — the chip row is empty.
    await expect(page.getByTestId("chip-Alice-1")).toHaveCount(0);
    await expect(page.getByTestId("chip-Alice-5")).toHaveCount(0);
    await expect(page.getByTestId("chip-Alice-10")).toHaveCount(0);
  });

  test("tapping a dial value and applying scores it; the dial stays (auto-shown)", async ({
    page,
  }) => {
    await startFreeScoringGame(page, "Dial Night", ["Alice", "Bob"]);
    await openPlayerCard(page, "Alice");

    // Auto-shown with the signed readout — no chip tap needed (D-28).
    await expect(page.locator("svg.dial")).toBeVisible();
    await expect(page.locator(".dial-readout")).toHaveText("+1");

    // Tap the ring at 50 → readout flips to +50 (pointer→angle math).
    await tapDialValue(page, 50);
    await expect(page.locator(".dial-readout")).toHaveText("+50");

    // Apply routes through applyDelta → score updates. The picker is a
    // permanent part of the sheet now, so it stays visible (D-28 — nothing
    // to close on success).
    await page.getByTestId("delta-apply").click();
    await expect(page.locator(".sheet-score")).toHaveText("50");
    await expect(page.locator("svg.dial")).toBeVisible();
    // The append is a plain signed `add` event (D-27 unchanged).
    const events = await readRawEvents(page);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ delta: 50, kind: "add" });
  });

  test("subtract below the total clamps at the total, commits the clamped amount + cue (D-28)", async ({
    page,
  }) => {
    await startFreeScoringGame(page, "Clamp Night", ["Alice"]);
    const gameId = new URL(page.url()).hash.slice("#/game/".length);
    await setGameAllowNegative(page, gameId, false);
    await page.reload();

    await openPlayerCard(page, "Alice");
    // Score +5 through the dial so there is a total to clamp against.
    await tapDialValue(page, 5);
    await page.getByTestId("delta-apply").click();
    await expect(page.locator(".sheet-score")).toHaveText("5");

    // Subtract 10 at a total of 5: D-28 clamps at the total — the standard
    // clamp cue shows AND the clamped amount (−5) is committed, landing the
    // total at 0 (the old D-27 behavior rejected the whole delta).
    await page.getByTestId("delta-dir-sub").click();
    await tapDialValue(page, 10);
    await expect(page.locator(".dial-readout")).toHaveText("−10");
    await page.getByTestId("delta-apply").click();
    const cue = page.getByTestId("clamp-cue");
    await expect(cue).toBeVisible();
    await expect(cue).toContainText("Alice only has 5");
    await expect(page.locator(".sheet-score")).toHaveText("0");
    // The clamped amount was appended as one signed `add` event (−5).
    const events = await readRawEvents(page);
    expect(events).toHaveLength(2);
    expect(events[1]).toMatchObject({ delta: -5, kind: "add" });
  });

  test("subtract at total 0 clamps to zero: cue shown, NO event appended (D-28 zero edge)", async ({
    page,
  }) => {
    await startFreeScoringGame(page, "Zero Night", ["Alice"]);
    const gameId = new URL(page.url()).hash.slice("#/game/".length);
    await setGameAllowNegative(page, gameId, false);
    await page.reload();

    await openPlayerCard(page, "Alice");
    // Total is 0; subtracting the default 1 would go below 0 → the delta
    // clamps to 0 and appends NOTHING, but the standard clamp cue still
    // shows (prototype applyDelta semantics, mirrored exactly).
    await page.getByTestId("delta-dir-sub").click();
    await page.getByTestId("delta-apply").click();
    const cue = page.getByTestId("clamp-cue");
    await expect(cue).toBeVisible();
    await expect(cue).toContainText("Alice only has 0");
    await expect(page.locator(".sheet-score")).toHaveText("0");
    const events = await readRawEvents(page);
    expect(events).toHaveLength(0);
  });

  test("games that did not opt in show no dial", async ({ page }) => {
    await createStartedGame(page, "Classic Night", ["Alice"]);
    await openPlayerCard(page, "Alice");
    // Classic game: chips only — no dial, no ± chip (D-28 retires the chip).
    await expect(page.locator("svg.dial")).toHaveCount(0);
    await expect(page.locator('[data-testid^="chip-custom-"]')).toHaveCount(0);
    // Quick picks are present as usual.
    await expect(page.getByTestId("chip-Alice-1")).toBeVisible();
  });
});