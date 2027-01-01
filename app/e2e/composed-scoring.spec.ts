// Composed scoring (D-29): the single-form scoring sheet. Quick-pick chips
// (with their always-present ±1 defaults) and (custom-delta games) the
// revolve dial ALL feed ONE signed draft; a single Apply commits the whole
// draft as one signed `add` event and raises the commit toast. Covers: the
// composed flow across both input surfaces (including 1.5-revolution spin
// accumulation), toast inline Undo (latest-event semantics), the UNBOUNDED
// draft (no session cap), and the absence of any direction toggle — spin
// direction IS the sign.
import { expect, test, type Page } from "@playwright/test";

import {
  applyDraft,
  createStartedGame,
  openPlayerCard,
  setGameCustomDelta,
  spinDial,
} from "./helpers";

/** A started game carrying the custom_delta flag (dial ON) via the test-side
 * IDB override + reload — production arrives with the Free scoring preset at
 * creation (D-27); this path lets the dial share the sheet WITH quick picks. */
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
  // createStartedGame only waits for the game URL when it carries opts —
  // always wait, or the gameId parses from a stale hash and the override
  // no-ops.
  await page.waitForURL(/#\/game\//);
  const gameId = new URL(page.url()).hash.slice("#/game/".length);
  await setGameCustomDelta(page, gameId, true);
  await page.reload();
  await expect(page.getByTestId("scoring-view")).toBeVisible();
}

test.describe("composed scoring (D-29 single-form sheet)", () => {
  test("chips, ±1 fine-tune, and dial compose ONE draft; Apply commits one event; toast confirms", async ({
    page,
  }) => {
    // A game with BOTH quick picks and the dial: both input surfaces feed
    // the same draft.
    await startDialGame(page, "Mix Night", [5, 10]);
    await openPlayerCard(page, "Alice");

    // Chips feed the draft (no instant commit).
    await page.getByTestId("chip-Alice-5").click();
    await page.getByTestId("chip-Alice-10").click();
    await expect(page.getByTestId("total-Alice")).toHaveText("0");

    // The ±1 default chips fine-tune on top — and the dial readout MIRRORS
    // the draft (the centre number is the source of truth).
    await page.getByTestId("chip-Alice-1").click();
    await page.getByTestId("chip-Alice-1").click();
    await page.getByTestId("chip-Alice-1").click();
    await expect(page.locator(".dial-readout")).toHaveText("+18");

    // The dial spins on top of the SAME draft: 1.5 revolutions = +30
    // (PER_TURN 20 → 540°) — accumulation across the ±180° wrap.
    await spinDial(page, 30);
    await expect(page.locator(".dial-readout")).toHaveText("+48");
    await expect(page.getByTestId("draft-preview")).toContainText("48");
    await expect(page.getByTestId("draft-apply")).toHaveText("Apply +48");

    // ONE Apply commits the whole composed draft; toast confirms.
    await applyDraft(page);
    await expect(page.getByTestId("total-Alice")).toHaveText("48");
    await expect(page.getByTestId("toast")).toContainText(
      "+48 applied to Alice",
    );

    // Exactly ONE event for the whole bundle (chips + dial).
    await page.getByTestId("history-button").click();
    await expect(page.getByTestId(/^event-item-/)).toHaveCount(1);
    await expect(page.getByTestId("event-delta-1")).toHaveText("+48");
  });

  test("toast inline Undo reverts the composed commit (latest-event semantics)", async ({
    page,
  }) => {
    await createStartedGame(page, "Toast Undo", ["Alice"]);
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await applyDraft(page);
    await expect(page.getByTestId("total-Alice")).toHaveText("5");

    // Undo cancels the WHOLE bundle — right after a submit the latest event
    // IS the composed +5, so the compensating event lands the total on 0.
    await page.getByTestId("toast-undo").click();
    await expect(page.getByTestId("toast")).toHaveCount(0);
    await expect(page.getByTestId("total-Alice")).toHaveText("0");

    // The log GREW (append-only): the add and its compensating undo.
    await page.getByTestId("history-button").click();
    await expect(page.getByTestId(/^event-item-/)).toHaveCount(2);
    await expect(page.getByTestId("event-kind-2")).toContainText("undo");
    await expect(page.getByTestId("event-delta-2")).toHaveText("-5");
  });

  test("the draft is UNBOUNDED: a long spin keeps its full value (no session cap)", async ({
    page,
  }) => {
    await startDialGame(page, "Unbounded");
    await openPlayerCard(page, "Alice");

    // +115 = 5.75 revolutions — D-29 decision 5: no cap; the only gate is
    // the D-26 below-zero floor at COMMIT (positives never hit it).
    await spinDial(page, 115);
    await expect(page.locator(".dial-readout")).toHaveText("+115");
    await expect(page.getByTestId("draft-apply")).toHaveText("Apply +115");

    await applyDraft(page);
    await expect(page.getByTestId("total-Alice")).toHaveText("115");
  });

  test("no direction segment: the sign rides the spin direction, not a mode toggle", async ({
    page,
  }) => {
    await createStartedGame(page, "No Toggle", ["Alice"]);
    await openPlayerCard(page, "Alice");

    // The composed sheet carries no add/subtract direction segment (the
    // 04 prototype's direction control was dropped in 05-odometer): spin
    // direction IS the sign; the always-present ±1 chips offer the granular
    // path (the ±1 stepper was removed in the round-2 refinements).
    await expect(
      page.getByTestId("adjust-sheet").locator(".seg"),
    ).toHaveCount(0);
    await expect(page.getByTestId("chip-Alice--1")).toBeVisible();
    await expect(page.getByTestId("chip-Alice-1")).toBeVisible();
  });
});