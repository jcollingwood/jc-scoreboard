import { expect, test } from "@playwright/test";

import {
  applyDraft,
  closePlayerCard,
  createStartedGame,
  openPlayerCard,
} from "./helpers";

test.describe("scoring", () => {
  test("quick-pick chips compose a draft; one Apply commits the bundle", async ({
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

    // D-29: chips feed the DRAFT — the hero/badge preview it, nothing
    // commits until Apply. Quick-pick chips (defaults: 1, 5, 10).
    await page.getByTestId("chip-Alice-5").click();
    await expect(page.getByTestId("draft-apply")).toHaveText("Apply +5");
    await page.getByTestId("chip-Alice-10").click();
    await expect(page.getByTestId("draft-apply")).toHaveText("Apply +15");
    await page.getByTestId("chip-Alice-1").click();
    await expect(page.getByTestId("draft-apply")).toHaveText("Apply +16");

    // Other players are unaffected (nothing committed yet).
    await expect(page.getByTestId("total-Bob")).toHaveText("0");

    // Decrement via the −1 quick-pick chip (testid: chip-Alice--1).
    await page.getByTestId("chip-Alice--1").click();
    await expect(page.getByTestId("draft-apply")).toHaveText("Apply +15");

    // One Apply commits the whole composed draft as ONE event.
    await applyDraft(page);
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
    // The clamp cue lives inside the adjustment card — and Apply DISABLES,
    // because the composed delta clamps to zero (D-29 zero edge).
    await expect(page.getByTestId("clamp-cue")).toBeVisible();
    await expect(page.getByTestId("clamp-cue")).toContainText("Bob");
    await expect(page.getByTestId("draft-apply")).toBeDisabled();

    // Scoring again clears the cue: +1 lifts the draft off the floor — but
    // −1 then +1 nets ZERO, so Apply stays DISABLED (the D-29 zero edge:
    // nothing to commit, nothing appended).
    await page.getByTestId("chip-Bob-1").click();
    await expect(page.getByTestId("clamp-cue")).toHaveCount(0);
    await expect(page.getByTestId("draft-apply")).toBeDisabled();

    // A real score (+5) lifts the draft off zero and commits.
    await page.getByTestId("chip-Bob-5").click();
    await expect(page.getByTestId("draft-apply")).toBeEnabled();
    await applyDraft(page);
    await expect(page.getByTestId("total-Bob")).toHaveText("5");
  });

  test("with the option on (the default), −1 taps may go negative", async ({
    page,
  }) => {
    // No allowNegative opt: the game is born with negatives ALLOWED
    // (D-26 default). Quick picks extended with −1 for the decrement chip.
    await createStartedGame(page, "Negative Allowed", ["Alice"], {
      quickPicks: [-1, 1, 5, 10],
    });
    await expect(page.getByTestId("total-Alice")).toHaveText("0");

    await openPlayerCard(page, "Alice");
    // Quick-pick chip path: no clamp — the −1 chip takes the draft negative
    // and Apply carries it through (D-26 allows negatives).
    await page.getByTestId("chip-Alice--1").click();
    await expect(page.getByTestId("draft-apply")).toHaveText("Apply −1");
    await applyDraft(page);
    await expect(page.getByTestId("total-Alice")).toHaveText("-1");
    await expect(page.getByTestId("clamp-cue")).toHaveCount(0);

    // The negative total survives a reopen: the hero's U+2212 figure shows
    // the negative baseline, and a fresh −1 tap (the draft resets to 0 on
    // every sheet open) commits through it to −2.
    await openPlayerCard(page, "Alice");
    await expect(page.getByTestId("draft-preview")).toContainText("−1");
    await page.getByTestId("chip-Alice--1").click();
    await expect(page.getByTestId("draft-apply")).toHaveText("Apply −1");
    await applyDraft(page);
    await expect(page.getByTestId("total-Alice")).toHaveText("-2");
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

  test("adjustment card docks on the side of the player's column in landscape", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await createStartedGame(page, "Landscape Game", ["Alice", "Bob"]);
    // Dismiss the first-run install hint: while visible it pushes the header
    // down, and the docked sheet is viewport-anchored (fixed top).
    await expect(page.getByTestId("install-hint")).toBeVisible();
    await page.getByTestId("dismiss-install-hint").click();
    await expect(page.getByTestId("install-hint")).toHaveCount(0);
    await expect(page.getByTestId("scoring-view")).toBeVisible();

    // Alice is roster index 0 — even, so the 2-column landscape grid puts
    // her card in the LEFT column: the sheet docks LEFT.
    await openPlayerCard(page, "Alice");
    // Let the slide-in transition (240ms) settle before measuring.
    await page.waitForTimeout(400);

    const sheet = page.getByTestId("adjust-sheet");
    const box = await sheet.boundingBox();
    expect(box).not.toBeNull();
    if (!box) return;
    // Docked on the left, expanded to fill available width (min(560px, 100vw-20px))
    // while still leaving a visible strip of the player grid on the right.
    expect(box.x).toBeLessThanOrEqual(20);
    expect(box.x + box.width).toBeLessThan(844 - 100);
    expect(box.y).toBeLessThan(100);
    const header = await page.getByTestId("game-header").boundingBox();
    expect(header).not.toBeNull();
    if (header) {
      // The dock must clear the header bar entirely (no overlap at any size).
      expect(box.y).toBeGreaterThanOrEqual(header.y + header.height);
    }
    await closePlayerCard(page);

    // Bob is roster index 1 — odd, so the RIGHT column: the original
    // right-dock behavior, unchanged.
    await openPlayerCard(page, "Bob");
    await page.waitForTimeout(400);
    const bobBox = await sheet.boundingBox();
    expect(bobBox).not.toBeNull();
    if (!bobBox) return;
    expect(bobBox.x + bobBox.width).toBeGreaterThan(844 - 20);
    expect(bobBox.x).toBeGreaterThan(100);
    await closePlayerCard(page);
  });

  test("adjustment card docks top/bottom by roster half in portrait", async ({
    page,
  }) => {
    await createStartedGame(page, "Dock Split", ["Alice", "Bob"]);
    // Dismiss the first-run install hint (same precedent as the dock specs:
    // measure against a clean header, hint aside).
    await expect(page.getByTestId("install-hint")).toBeVisible();
    await page.getByTestId("dismiss-install-hint").click();
    await expect(page.getByTestId("install-hint")).toHaveCount(0);
    await expect(page.getByTestId("scoring-view")).toBeVisible();

    // Alice is roster index 0 (0*2 < 2 → top half): the sheet docks TOP —
    // hanging below the header (top: 76) at content height.
    await openPlayerCard(page, "Alice");
    await page.waitForTimeout(400);
    const sheet = page.getByTestId("adjust-sheet");
    const aliceBox = await sheet.boundingBox();
    expect(aliceBox).not.toBeNull();
    if (!aliceBox) return;
    expect(aliceBox.y).toBeLessThanOrEqual(100);
    // Content-height card, not full-height: it must not reach the viewport
    // bottom the way the old bottom-docked sheet did.
    expect(aliceBox.y + aliceBox.height).toBeLessThan(844);
    await closePlayerCard(page);

    // Bob is roster index 1 (2*2 < 2 is false → bottom half): the sheet
    // docks BOTTOM as before (bottom: 10 → bottom edge at 834).
    await openPlayerCard(page, "Bob");
    await page.waitForTimeout(400);
    const bobBox = await sheet.boundingBox();
    expect(bobBox).not.toBeNull();
    if (!bobBox) return;
    expect(bobBox.y + bobBox.height).toBeGreaterThanOrEqual(800);
    await closePlayerCard(page);
  });

  test("chip grid wraps to multiple rows in landscape", async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    // 6 chips: at 3 tracks per row they wrap to a second row instead of
    // squeezing into one cramped line (the old flex orphan was 5+1).
    await createStartedGame(page, "Chip Wrap", ["Alice"], {
      quickPicks: [-1, 1, 2, 5, 10, 25],
    });
    await openPlayerCard(page, "Alice");

    const chips = page.locator(".sheet-chips");
    expect(
      await chips.evaluate((el) => getComputedStyle(el).display),
    ).toBe("grid");

    const first = await page.getByTestId("chip-Alice--1").boundingBox();
    const last = await page.getByTestId("chip-Alice-25").boundingBox();
    expect(first).not.toBeNull();
    expect(last).not.toBeNull();
    if (!first || !last) return;
    // Wrapped to ≥2 rows: the last chip sits below the first.
    expect(last.y).toBeGreaterThan(first.y);

    // Tap targets: every quick-pick chip keeps the landscape 48px minimum
    // height (the D-29 reset ghost rides along in the same row).
    const heights = await chips.evaluate((el) =>
      Array.from(el.querySelectorAll("button:not(.ghost)")).map((b) =>
        b.getBoundingClientRect().height,
      ),
    );
    expect(heights).toHaveLength(6);
    for (const h of heights) expect(h).toBeGreaterThanOrEqual(48);
  });

  test("the ±1 default pair fills the row with the reset ghost (no dead tracks)", async ({
    page,
  }) => {
    // Minimum chip set (no quick picks — the chipRowFor fold leaves exactly
    // the ±1 defaults): the row carries the two default chips PLUS the D-29
    // reset ghost — three items across the auto-fit tracks, packed edge to
    // edge with the standard 8px gaps (no dead track).
    await createStartedGame(page, "Minimal Chips", ["Alice"], {
      quickPicks: [],
    });
    await openPlayerCard(page, "Alice");

    const chips = page.locator(".sheet-chips");
    const chipsBox = await chips.boundingBox();
    const first = await page.getByTestId("chip-Alice--1").boundingBox();
    const second = await page.getByTestId("chip-Alice-1").boundingBox();
    const ghost = await page.getByTestId("reset-Alice").boundingBox();
    expect(chipsBox).not.toBeNull();
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    expect(ghost).not.toBeNull();
    if (!chipsBox || !first || !second || !ghost) return;

    // Packed from the container's left edge...
    expect(first.x).toBeGreaterThan(chipsBox.x - 1);
    expect(first.x).toBeLessThanOrEqual(chipsBox.x + 1);
    // ...the two chips fill their tracks edge to edge with the standard
    // 8px grid gap between them (stretch: track width = item width)...
    expect(second.x - (first.x + first.width)).toBeCloseTo(8, 0);
    // ...and the ghost rides in the THIRD track: a 56px box CENTERED in its
    // track (justify-self: center — so the visual gap to chip 2 is larger
    // than the grid gap; the track math is what must hold).
    expect(ghost.width).toBeCloseTo(56, 0);
    // Tap-target floor (the landscape chip-height test exempts .ghost, so
    // the height guarantee is pinned here): ≥48px.
    expect(ghost.height).toBeGreaterThanOrEqual(48);
    const trackWidth = (chipsBox.width - 2 * 8) / 3;
    const track3Center = chipsBox.x + 2 * (trackWidth + 8) + trackWidth / 2;
    expect(ghost.x + ghost.width / 2).toBeCloseTo(track3Center, 0);
    // ...and the third track ends at the container's right edge: no dead
    // track, no overflow.
    const trackRight = chipsBox.x + 3 * trackWidth + 2 * 8;
    expect(trackRight).toBeGreaterThan(chipsBox.x + chipsBox.width - 2);
    expect(trackRight).toBeLessThanOrEqual(chipsBox.x + chipsBox.width + 2);
    // Every track honors the 80px floor.
    expect(first.width).toBeGreaterThanOrEqual(80);
    expect(second.width).toBeGreaterThanOrEqual(80);
  });

  test("an open sheet re-docks on rotation without reopening", async ({
    page,
  }) => {
    await createStartedGame(page, "Rotate Game", ["Alice"]);
    // Dismiss the first-run install hint (measurement precedent).
    await expect(page.getByTestId("install-hint")).toBeVisible();
    await page.getByTestId("dismiss-install-hint").click();
    await expect(page.getByTestId("install-hint")).toHaveCount(0);
    await expect(page.getByTestId("scoring-view")).toBeVisible();

    // Alice (index 0 → top half) opens TOP-docked in portrait.
    await openPlayerCard(page, "Alice");
    await page.waitForTimeout(400);
    const sheet = page.getByTestId("adjust-sheet");
    const portraitBox = await sheet.boundingBox();
    expect(portraitBox).not.toBeNull();
    if (!portraitBox) return;
    expect(portraitBox.y).toBeLessThanOrEqual(100);

    // Rotate WITHOUT reopening: the dock classes are index-derived and the
    // orientation MQs re-map them — Alice re-docks LEFT.
    await page.setViewportSize({ width: 844, height: 390 });
    // Let the re-dock transform transition settle.
    await page.waitForTimeout(400);
    const landscapeBox = await sheet.boundingBox();
    expect(landscapeBox).not.toBeNull();
    if (!landscapeBox) return;
    expect(landscapeBox.x).toBeLessThanOrEqual(20);
  });

  test("adjustment sheet is a two-column grid in landscape, block flow in portrait", async ({
    page,
  }) => {
    // D-28 flat sheet: the landscape dock becomes a two-column grid
    // (left: head/score/chips/More/cue — right: dial column); portrait is
    // plain block flow. (Replaces the old .sheet-cols wrapper check — the
    // wrapper is retired; the sheet itself carries the grid now.)
    await page.setViewportSize({ width: 844, height: 390 });
    await createStartedGame(page, "Cols Game", ["Alice", "Bob"]);
    await openPlayerCard(page, "Alice");
    const sheet = page.getByTestId("adjust-sheet");
    expect(
      await sheet.evaluate((el) => getComputedStyle(el).display),
    ).toBe("grid");
    // Two tracks: a flexible left column + the 206px dial column.
    const tracks = await sheet.evaluate((el) =>
      getComputedStyle(el).gridTemplateColumns.split(" "),
    );
    expect(tracks).toHaveLength(2);
    expect(tracks[1]).toBe("206px");
    await closePlayerCard(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await openPlayerCard(page, "Alice");
    expect(
      await sheet.evaluate((el) => getComputedStyle(el).display),
    ).toBe("block");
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

  test("Cancel discards the draft: sheet closes, no event, no toast, draft resets", async ({
    page,
  }) => {
    await createStartedGame(page, "Cancel Game", ["Alice", "Bob"]);

    // Compose a nonzero draft, then Cancel — the same closeSheet discard
    // path the old Done-in-head used (round-2 refinements moved Cancel
    // next to Apply).
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await expect(page.getByTestId("draft-apply")).toHaveText("Apply +5");
    await page.getByTestId("sheet-cancel").click();
    await expect(page.getByTestId("adjust-sheet")).toHaveCount(0);

    // Nothing committed: total untouched, no commit toast, and the log is
    // empty (history renders its empty state).
    await expect(page.getByTestId("total-Alice")).toHaveText("0");
    await expect(page.getByTestId("toast")).toHaveCount(0);
    await page.getByTestId("history-button").click();
    await expect(page.getByTestId("history-empty")).toBeVisible();
    await page.getByTestId("history-back-button").click();

    // A fresh open starts from a zero draft (the discarded +5 is gone).
    await openPlayerCard(page, "Alice");
    await expect(page.getByTestId("reset-Alice")).toBeDisabled();
    await expect(page.getByTestId("draft-apply")).toBeDisabled();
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

    // Alice takes the lead (D-29: chip feeds the draft, Apply commits).
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await applyDraft(page);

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

    // Establish a leader so the mark logic is live (D-29: Apply commits).
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await applyDraft(page);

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
