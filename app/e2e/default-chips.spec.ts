// ±1 default chip fold-in (2026-01 refinements) + sheet no-scroll geometry.
//
// chipRowFor folds the always-present −1/+1 defaults into EVERY game
// format's chip row (deduped, ascending): Classic [1,5,10] → [−1,1,5,10];
// a penalty-style set keeps its own signs; Free scoring ([]) → [−1,1];
// dial-enabled games keep the chips alongside the dial.
//
// The geometry block closes the reviewer gap on the "flat sheet never
// scrolls" property: machine-checked at BOTH orientations for a chip-heavy
// game (sheet scrollHeight <= clientHeight) and a dial-enabled game.
import { expect, test, type Page } from "@playwright/test";

import {
  createStartedGame,
  openPlayerCard,
  setGameCustomDelta,
} from "./helpers";

/** Chip-heavy quick picks: the fold leaves 5 chips (+ the reset ghost) —
 * two full rows of the 3-track grid in BOTH orientations, the tallest chip
 * row the layout budget supports (a third row would overflow the 308px
 * landscape dock). */
const HEAVY_PICKS = [2, 5, 10];

/** Start a started game carrying the custom_delta flag (dial ON) via the
 * test-side IDB override + reload (composed-scoring.spec pattern). */
async function startDialGame(
  page: Page,
  name: string,
  quickPicks?: number[],
): Promise<void> {
  await createStartedGame(
    page,
    name,
    ["Alice"],
    quickPicks ? { quickPicks } : {},
  );
  await page.waitForURL(/#\/game\//);
  const gameId = new URL(page.url()).hash.slice("#/game/".length);
  await setGameCustomDelta(page, gameId, true);
  await page.reload();
  await expect(page.getByTestId("scoring-view")).toBeVisible();
}

/** DOM order of the non-ghost chip labels (sgn glyphs — U+2212 negatives). */
async function chipLabels(page: Page): Promise<string[]> {
  return page.locator(".sheet-chips").evaluate((el) =>
    Array.from(el.querySelectorAll("button:not(.ghost)")).map((b) =>
      b.textContent ?? "",
    ),
  );
}

test.describe("±1 default chips — every game format", () => {
  test("Classic folds ±1 into its quick picks, deduped and ascending", async ({
    page,
  }) => {
    // Classic picks [1,5,10] + the ±1 defaults → [−1, 1, 5, 10]: the folded
    // "+1" must NOT duplicate the pick's own +1 chip.
    await createStartedGame(page, "Classic Chips", ["Alice"]);
    await openPlayerCard(page, "Alice");

    await expect(page.getByTestId("chip-Alice--1")).toHaveText("−1");
    await expect(page.getByTestId("chip-Alice-1")).toHaveText("+1");
    await expect(page.getByTestId("chip-Alice-5")).toHaveText("+5");
    await expect(page.getByTestId("chip-Alice-10")).toHaveText("+10");
    // Ascending DOM order, reset ghost last (not counted as a chip).
    expect(await chipLabels(page)).toEqual(["−1", "+1", "+5", "+10"]);
    // Exactly ONE "+1" chip in the row (dedupe against the pick's own 1)…
    await expect(
      page.locator(".sheet-chips").getByText("+1", { exact: true }),
    ).toHaveCount(1);
    // …and exactly one "−1" (the folded default).
    await expect(
      page.locator(".sheet-chips").getByText("−1", { exact: true }),
    ).toHaveCount(1);
  });

  test("a penalty-style set keeps its signs and folds in ±1 (ascending, deduped)", async ({
    page,
  }) => {
    await createStartedGame(page, "Penalty Chips", ["Alice"], {
      quickPicks: [-5, 1, 5],
    });
    await openPlayerCard(page, "Alice");

    await expect(page.getByTestId("chip-Alice--5")).toHaveText("−5");
    await expect(page.getByTestId("chip-Alice--1")).toHaveText("−1");
    await expect(page.getByTestId("chip-Alice-1")).toHaveText("+1");
    await expect(page.getByTestId("chip-Alice-5")).toHaveText("+5");
    // The set already carried ±1 — the fold adds nothing, everything
    // dedupes to exactly one of each sign, ascending.
    expect(await chipLabels(page)).toEqual(["−5", "−1", "+1", "+5"]);
    await expect(
      page.locator(".sheet-chips").getByText("−1", { exact: true }),
    ).toHaveCount(1);
    await expect(
      page.locator(".sheet-chips").getByText("+1", { exact: true }),
    ).toHaveCount(1);
  });

  test("Free scoring (no quick picks) shows exactly the ±1 defaults", async ({
    page,
  }) => {
    await createStartedGame(page, "Free Chips", ["Alice"], {
      quickPicks: [],
    });
    await openPlayerCard(page, "Alice");

    await expect(page.getByTestId("chip-Alice--1")).toHaveText("−1");
    await expect(page.getByTestId("chip-Alice-1")).toHaveText("+1");
    await expect(page.getByTestId("chip-Alice-5")).toHaveCount(0);
    await expect(page.getByTestId("chip-Alice-10")).toHaveCount(0);
    expect(await chipLabels(page)).toEqual(["−1", "+1"]);
  });

  test("a dial-enabled game keeps the ±1 chips alongside the dial", async ({
    page,
  }) => {
    await startDialGame(page, "Dial Chips");
    await openPlayerCard(page, "Alice");

    await expect(page.locator("svg.dial")).toBeVisible();
    await expect(page.getByTestId("chip-Alice--1")).toHaveText("−1");
    await expect(page.getByTestId("chip-Alice-1")).toHaveText("+1");
    // Tapping a chip still feeds the SAME draft the dial reads.
    await page.getByTestId("chip-Alice-1").click();
    await expect(page.locator(".dial-readout")).toHaveText("+1");
    await page.getByTestId("chip-Alice--1").click();
    await expect(page.locator(".dial-readout")).toHaveText("0");
  });
});

test.describe("sheet no-scroll geometry (flat sheet, both orientations)", () => {
  /** Assert the mounted sheet fits its box without internal scrolling. */
  async function expectSheetFits(page: Page): Promise<void> {
    const sheet = page.getByTestId("adjust-sheet");
    await expect(sheet).toBeVisible();
    // Let the slide-in transition (240ms) settle before measuring.
    await page.waitForTimeout(400);
    const geo = await sheet.evaluate((el) => ({
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
    }));
    expect(geo.scrollHeight).toBeLessThanOrEqual(geo.clientHeight);
  }

  test("portrait 390×844: chip-heavy and dial-enabled sheets never scroll", async ({
    page,
  }) => {
    // Default viewport is 390×844 (playwright.config).
    await createStartedGame(page, "Heavy Portrait", ["Alice"], {
      quickPicks: HEAVY_PICKS,
    });
    await openPlayerCard(page, "Alice");
    // 5 chips + ghost across 3 tracks = two full chip rows.
    expect(await chipLabels(page)).toEqual(["−1", "+1", "+2", "+5", "+10"]);
    await expectSheetFits(page);

    // Tallest sheet variant: the dial rides below the chip row.
    await startDialGame(page, "Dial Portrait", HEAVY_PICKS);
    await openPlayerCard(page, "Alice");
    await expectSheetFits(page);
  });

  test("landscape 844×390: chip-heavy and dial-enabled sheets never scroll", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await createStartedGame(page, "Heavy Landscape", ["Alice"], {
      quickPicks: HEAVY_PICKS,
    });
    await openPlayerCard(page, "Alice");
    // The docked sheet's 306px column fits the same 3 tracks → two rows.
    expect(await chipLabels(page)).toEqual(["−1", "+1", "+2", "+5", "+10"]);
    await expectSheetFits(page);

    // Dial-enabled: the dial column (grid row 1–5) must not push the sheet
    // past its 308px dock height either.
    await startDialGame(page, "Dial Landscape", HEAVY_PICKS);
    await openPlayerCard(page, "Alice");
    await expectSheetFits(page);
  });
});