// Rounds (D-23): the in-header round chip + game lifecycle sheet on the
// game screen, round stamping on every append, and the round-grouped
// history timeline with the live Round filter. Canonical prototypes:
// docs/features/rounds/design/02-in-header.html (game screen) and
// 03-history-grouped.html (history).
import { expect, test, type Page } from "@playwright/test";

import {
  applyDraft,
  createStartedGame,
  finishGameViaLifecycleSheet,
  openPlayerCard,
  openRoundSheet,
  seedLegacyEvent,
} from "./helpers";

/** Two-round fixture (mirrors the canonical prototypes' shape): R1 —
 * Alice +5 (seq 1), Bob +10 (seq 2); "Start next round"; R2 — Cara +5
 * (seq 3), Alice +5 (seq 4). Lands on the scoring screen, active R2. */
async function createTwoRoundFixture(page: Page): Promise<void> {
  await createStartedGame(page, "Round Night", ["Alice", "Bob", "Cara"]);
  await openPlayerCard(page, "Alice");
  await page.getByTestId("chip-Alice-5").click(); // seq 1, R1
  await applyDraft(page);
  await openPlayerCard(page, "Bob");
  await page.getByTestId("chip-Bob-10").click(); // seq 2, R1
  await applyDraft(page);
  await openRoundSheet(page);
  await page.getByTestId("next-round-button").click();
  await expect(page.getByTestId("round-chip-label")).toHaveText("R2");
  await expect(page.getByTestId("round-sheet")).toHaveCount(0);
  await openPlayerCard(page, "Cara");
  await page.getByTestId("chip-Cara-5").click(); // seq 3, R2
  await applyDraft(page);
  await openPlayerCard(page, "Alice");
  await page.getByTestId("chip-Alice-5").click(); // seq 4, R2
  await applyDraft(page);
}

test.describe("rounds — game screen (D-23)", () => {
  test("round chip defaults to R1 and opens the lifecycle sheet", async ({
    page,
  }) => {
    await createStartedGame(page, "Chip Night", ["Alice"]);
    const chip = page.getByTestId("round-chip");
    await expect(chip).toBeVisible();
    await expect(page.getByTestId("round-chip-label")).toHaveText("R1");
    await expect(chip).toHaveAttribute("aria-label", "Round 1 — choose round");
    await expect(chip).toHaveAttribute("aria-haspopup", "dialog");

    await chip.click();
    const sheet = page.getByTestId("round-sheet");
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText(
      "Scores are recorded in the round you pick",
    );
    // Only Round 1 exists so far — and it is the current round.
    await expect(page.getByTestId("round-row-1")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByTestId("round-row-1")).toContainText(
      "Round 1 — current",
    );
    await expect(page.getByTestId("round-row-2")).toHaveCount(0);
    await expect(page.getByTestId("next-round-button")).toContainText(
      "Start next round",
    );
    await expect(page.getByTestId("end-game-button")).toBeVisible();
    await expect(page.getByTestId("end-confirm-block")).toHaveCount(0);
  });

  test("Start next round advances the active round; rows follow; totals accumulate", async ({
    page,
  }) => {
    await createStartedGame(page, "Advance Night", ["Alice"]);
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await applyDraft(page);

    await openRoundSheet(page);
    await page.getByTestId("next-round-button").click();
    await expect(page.getByTestId("round-sheet")).toHaveCount(0); // slides out + unmounts
    await expect(page.getByTestId("round-chip-label")).toHaveText("R2");

    await openRoundSheet(page);
    await expect(page.getByTestId("round-row-1")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(page.getByTestId("round-row-2")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByTestId("round-row-2")).toContainText(
      "Round 2 — current",
    );
    // Scores accumulate across rounds — no reset.
    await expect(page.getByTestId("total-Alice")).toHaveText("5");
  });

  test("backward jump takes the dashed-ghost chip + hint; back-recorded scores land in the past round; returning to latest clears both", async ({
    page,
  }) => {
    await createStartedGame(page, "Past Night", ["Alice", "Bob"]);
    // R1: Alice +5 (seq 1).
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await applyDraft(page);
    // Advance to R2 and score Bob +10 (seq 2) so both rounds exist in the
    // log — the history then renders grouped.
    await openRoundSheet(page);
    await page.getByTestId("next-round-button").click();
    await expect(page.getByTestId("round-chip-label")).toHaveText("R2");
    await expect(page.getByTestId("round-sheet")).toHaveCount(0);
    await openPlayerCard(page, "Bob");
    await page.getByTestId("chip-Bob-10").click();
    await applyDraft(page);

    // Backward jump to Round 1 — allowed, NO confirmation.
    await openRoundSheet(page);
    await page.getByTestId("round-row-1").click();
    await expect(page.getByTestId("round-sheet")).toHaveCount(0);
    const chip = page.getByTestId("round-chip");
    await expect(page.getByTestId("round-chip-label")).toHaveText("R1");
    // Back-recording cues: dashed-ghost chip (real CSS — dashed border, no
    // shadow) + slim hint line under the bar.
    await expect(chip).toHaveClass(/past/);
    const chipStyle = await chip.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { borderStyle: cs.borderTopStyle, boxShadow: cs.boxShadow };
    });
    expect(chipStyle.borderStyle).toBe("dashed");
    expect(chipStyle.boxShadow).toBe("none");
    const hint = page.getByTestId("round-past-hint");
    await expect(hint).toBeVisible();
    await expect(hint).toHaveText(
      "Back-recording — new scores land in Round 1.",
    );
    // Jumping does not reset totals.
    await expect(page.getByTestId("total-Alice")).toHaveText("5");
    await expect(page.getByTestId("total-Bob")).toHaveText("10");

    // A new score lands in Round 1 — stamped + visible in history.
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await applyDraft(page);
    await expect(page.getByTestId("total-Alice")).toHaveText("10");
    await page.getByTestId("history-button").click();
    await expect(page.getByTestId("round-group-1")).toBeVisible();
    await expect(page.getByTestId("round-group-2")).toBeVisible();
    await expect(page.getByTestId("event-item-3")).toHaveAttribute(
      "data-round",
      "1",
    );
    // The back-recorded event sits in the Round 1 group (newest-first:
    // seq 3 above seq 1).
    const g1 = page.getByTestId("round-group-1").getByTestId(/^event-item-/);
    await expect(g1).toHaveCount(2);
    await expect(g1.nth(0)).toHaveAttribute(
      "data-testid",
      "event-item-3",
    );
    await expect(g1.nth(1)).toHaveAttribute(
      "data-testid",
      "event-item-1",
    );

    // Returning to the latest round clears both cues.
    await page.getByTestId("history-back-button").click();
    await openRoundSheet(page);
    await page.getByTestId("round-row-2").click();
    await expect(page.getByTestId("round-sheet")).toHaveCount(0);
    await expect(page.getByTestId("round-chip-label")).toHaveText("R2");
    await expect(page.getByTestId("round-chip")).not.toHaveClass(/past/);
    await expect(page.getByTestId("round-past-hint")).toHaveCount(0);
  });

  test("End game is two-step inside the sheet: Cancel returns; closing resets; Confirm end finishes", async ({
    page,
  }) => {
    await createStartedGame(page, "End Night", ["Alice"]);
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await applyDraft(page);

    await openRoundSheet(page);
    await page.getByTestId("end-game-button").click();
    const confirm = page.getByTestId("end-confirm-block");
    await expect(confirm).toBeVisible();
    await expect(page.getByTestId("end-confirm-message")).toContainText(
      "End this game? Scoring will be locked.",
    );
    // The plain End game button is replaced by the confirm step.
    await expect(page.getByTestId("end-game-button")).toHaveCount(0);

    // Cancel returns to the plain End game button; the sheet stays open.
    await page.getByTestId("cancel-end-button").click();
    await expect(confirm).toHaveCount(0);
    await expect(page.getByTestId("end-game-button")).toBeVisible();
    await expect(page.getByTestId("round-sheet")).toBeVisible();

    // Closing the sheet (scrim tap) resets the confirm step: reopening
    // shows the plain End game button again, game untouched.
    await page
      .getByTestId("round-sheet-scrim")
      .click({ position: { x: 10, y: 10 } });
    await expect(page.getByTestId("round-sheet")).toHaveCount(0);
    await expect(page.getByTestId("finished-tag")).toHaveCount(0);
    await openRoundSheet(page);
    await expect(page.getByTestId("end-game-button")).toBeVisible();
    await expect(page.getByTestId("end-confirm-block")).toHaveCount(0);

    // Confirm end finishes the game.
    await page.getByTestId("end-game-button").click();
    await page.getByTestId("confirm-end-button").click();
    await expect(page.getByTestId("round-sheet")).toHaveCount(0);
    await expect(page.getByTestId("finished-tag")).toBeVisible();
    await expect(page.getByTestId("total-Alice")).toHaveText("5");
  });

  test("finished state: chip swaps for the Finished tag, lifecycle sheet unreachable, scoring locked with a cue", async ({
    page,
  }) => {
    await createStartedGame(page, "Locked Night", ["Alice", "Bob"]);
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await applyDraft(page);
    await openPlayerCard(page, "Bob");
    await page.getByTestId("chip-Bob-10").click();
    await applyDraft(page);

    await finishGameViaLifecycleSheet(page);

    // The chip swaps for the quiet Finished tag; the lifecycle sheet is
    // unreachable once the game has ended.
    await expect(page.getByTestId("round-chip")).toHaveCount(0);
    await expect(page.getByTestId("finished-tag")).toBeVisible();
    // Scoring locked: tapping a card surfaces the lock cue, opens no sheet.
    await expect(page.getByTestId("lock-cue")).toHaveCount(0);
    await page.getByTestId("player-row-Alice").click();
    await expect(page.getByTestId("lock-cue")).toBeVisible();
    await expect(page.getByTestId("lock-cue")).toHaveText(
      "Game finished — scoring is locked.",
    );
    await expect(page.getByTestId("adjust-sheet")).toHaveCount(0);
    // Totals intact.
    await expect(page.getByTestId("total-Alice")).toHaveText("5");
    await expect(page.getByTestId("total-Bob")).toHaveText("10");
  });

  test("undo stamps the round it is recorded in", async ({ page }) => {
    await createStartedGame(page, "Stamp Night", ["Alice"]);
    // R1: Alice +5 (seq 1).
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await applyDraft(page);
    // Advance to R2; score +15 (seq 2) and undo it via the commit toast's
    // inline Undo (seq 3) — both recorded in Round 2. (The former correct
    // event in this test came from the free-form edit UI, removed in the
    // round-2 refinements; the toast Undo is the surviving undo path.)
    await openRoundSheet(page);
    await page.getByTestId("next-round-button").click();
    await expect(page.getByTestId("round-sheet")).toHaveCount(0);
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await page.getByTestId("chip-Alice-5").click();
    await page.getByTestId("chip-Alice-5").click();
    await applyDraft(page);
    await expect(page.getByTestId("total-Alice")).toHaveText("20");
    await page.getByTestId("toast-undo").click(); // undo the +15, in R2
    await expect(page.getByTestId("total-Alice")).toHaveText("5");

    await page.getByTestId("history-button").click();
    await expect(page.getByTestId("history-view")).toBeVisible();
    // The add and the undo both sit in Round 2 (grouped: R2 on top).
    await expect(page.getByTestId("round-group-2")).toBeVisible();
    await expect(page.getByTestId("event-item-2")).toHaveAttribute(
      "data-round",
      "2",
    );
    await expect(page.getByTestId("event-kind-2")).toContainText("add");
    await expect(page.getByTestId("event-item-3")).toHaveAttribute(
      "data-round",
      "2",
    );
    await expect(page.getByTestId("event-kind-3")).toContainText("undo");
    // Same-round undo (undoes the Round-2 add) → no cross-round note.
    await expect(page.getByTestId("event-xround-3")).toHaveCount(0);
    // The Round-1 event stays in Round 1 (append-only: never re-tagged).
    await expect(page.getByTestId("event-item-1")).toHaveAttribute(
      "data-round",
      "1",
    );
  });
});

test.describe("rounds — history (D-23)", () => {
  test("history groups events by round: newest-first groups, sticker counts, events newest-first within a group", async ({
    page,
  }) => {
    await createTwoRoundFixture(page);
    await page.getByTestId("history-button").click();
    await expect(page.getByTestId("history-view")).toBeVisible();

    // Groups newest-round-first.
    const groups = page.getByTestId(/^round-group-/);
    await expect(groups).toHaveCount(2);
    const groupIds: string[] = [];
    for (let i = 0; i < 2; i++) {
      groupIds.push(
        (await groups.nth(i).getAttribute("data-testid")) ?? "",
      );
    }
    expect(groupIds).toEqual(["round-group-2", "round-group-1"]);

    // Sticker headers: "Round N · M events".
    await expect(page.getByTestId("round-header-2")).toHaveText(
      "Round 2 · 2 events",
    );
    await expect(page.getByTestId("round-header-1")).toHaveText(
      "Round 1 · 2 events",
    );

    // Events newest-first within a group: R2 → seq 4 then 3; R1 → seq 2
    // then 1.
    const r2 = page
      .getByTestId("round-group-2")
      .getByTestId(/^event-item-/);
    await expect(r2.nth(0)).toHaveAttribute("data-testid", "event-item-4");
    await expect(r2.nth(1)).toHaveAttribute("data-testid", "event-item-3");
    const r1 = page
      .getByTestId("round-group-1")
      .getByTestId(/^event-item-/);
    await expect(r1.nth(0)).toHaveAttribute("data-testid", "event-item-2");
    await expect(r1.nth(1)).toHaveAttribute("data-testid", "event-item-1");
  });

  test("single-round games show no round chrome", async ({ page }) => {
    await createStartedGame(page, "Flat Night", ["Alice"]);
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await applyDraft(page);
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await applyDraft(page);

    await page.getByTestId("history-button").click();
    await expect(page.getByTestId("history-view")).toBeVisible();
    // Round chrome appears only once ≥2 rounds exist.
    await expect(page.getByTestId(/^round-group-/)).toHaveCount(0);
    await expect(page.getByTestId(/^round-header-/)).toHaveCount(0);
    await expect(page.getByTestId(/^event-item-/)).toHaveCount(2);
  });

  test("round filter alone: chips filter the grouped timeline; badge + strip + dimension-aware hints", async ({
    page,
  }) => {
    await createTwoRoundFixture(page);
    await page.getByTestId("history-button").click();

    await page.getByTestId("filter-button").click();
    const sheet = page.getByTestId("filter-sheet");
    await expect(sheet).toBeVisible();
    // One compact chip per round present in the log, quick-pick states.
    await expect(page.getByTestId("filter-chip-round-1")).toBeVisible();
    await expect(page.getByTestId("filter-chip-round-2")).toBeVisible();
    await expect(page.getByTestId("filter-chip-round-1")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(page.getByTestId("filter-chip-round-2")).toContainText(
      "R2",
    );
    // Nothing selected → today's full-timeline hint format.
    await expect(page.getByTestId("filter-hint")).toHaveText(
      "3 players · 4 events",
    );

    // Select Round 2 only; the draft hint is dimension-aware.
    await page.getByTestId("filter-chip-round-2").click();
    await expect(page.getByTestId("filter-chip-round-2")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByTestId("filter-hint")).toHaveText(
      "1 round · 2 events",
    );
    await page.getByTestId("filter-apply").click();
    await expect(sheet).toHaveCount(0);

    // Only Round 2's events remain; the empty Round 1 group is omitted.
    await expect(page.getByTestId(/^event-item-/)).toHaveCount(2);
    await expect(page.getByTestId("round-group-1")).toHaveCount(0);
    await expect(page.getByTestId("round-group-2")).toBeVisible();
    await expect(page.getByTestId("round-header-2")).toHaveText(
      "Round 2 · 2 events",
    );

    // Badge counts the round dimension; the strip carries a removable
    // round chip with the dimension-aware result hint.
    await expect(page.getByTestId("filter-badge")).toHaveText("1");
    await expect(page.getByTestId("filter-button")).toHaveAttribute(
      "aria-label",
      "Filter events — 1 active filter",
    );
    await expect(page.getByTestId("filter-strip")).toBeVisible();
    await expect(page.getByTestId("strip-chip-round-2")).toBeVisible();
    await expect(page.getByTestId("strip-chip-round-2")).toHaveAttribute(
      "aria-label",
      "Remove Round 2 from filter",
    );
    await expect(page.getByTestId("strip-hint")).toHaveText(
      "1 round · 2 events",
    );

    // Tapping the strip chip removes the round filter immediately.
    await page.getByTestId("strip-chip-round-2").click();
    await expect(page.getByTestId("filter-strip")).toHaveCount(0);
    await expect(page.getByTestId(/^event-item-/)).toHaveCount(4);
  });

  test("player + round filters AND together", async ({ page }) => {
    await createTwoRoundFixture(page);
    await page.getByTestId("history-button").click();

    await page.getByTestId("filter-button").click();
    await page.getByTestId("filter-chip-Alice").click();
    await page.getByTestId("filter-chip-round-1").click();
    await expect(page.getByTestId("filter-hint")).toHaveText(
      "1 player · 1 round · 1 event",
    );
    await page.getByTestId("filter-apply").click();
    await expect(page.getByTestId("filter-sheet")).toHaveCount(0);

    // Only Alice's Round-1 event (seq 1) survives the AND.
    await expect(page.getByTestId(/^event-item-/)).toHaveCount(1);
    await expect(page.getByTestId("event-item-1")).toBeVisible();
    await expect(page.getByTestId("filter-badge")).toHaveText("2");
    await expect(page.getByTestId("filter-button")).toHaveAttribute(
      "aria-label",
      "Filter events — 2 active filters",
    );
    // The strip shows both dimensions' removable chips.
    await expect(page.getByTestId("strip-chip-Alice")).toBeVisible();
    await expect(page.getByTestId("strip-chip-round-1")).toBeVisible();
    await expect(page.getByTestId("strip-hint")).toHaveText(
      "1 player · 1 round · 1 event",
    );

    // Clear-all wipes both dimensions at once.
    await page.getByTestId("strip-clear").click();
    await expect(page.getByTestId(/^event-item-/)).toHaveCount(4);
    await expect(page.getByTestId("filter-strip")).toHaveCount(0);
  });

  test("cross-round undo shows the (Round N) note in the recorded round's group", async ({
    page,
  }) => {
    await createStartedGame(page, "XRound Night", ["Alice"]);
    // R1: Alice +5 (seq 1).
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await applyDraft(page);
    // Advance to R2.
    await openRoundSheet(page);
    await page.getByTestId("next-round-button").click();
    await expect(page.getByTestId("round-sheet")).toHaveCount(0);

    // The in-sheet Undo was removed in the round-2 refinements, and the
    // toast Undo can only cancel the event it just committed (always
    // same-round) — so a cross-round undo is seeded into the log directly
    // (raw-IDB pattern): an undo RECORDED in Round 2 (seq 2) compensating
    // Alice's Round-1 +5, plus a same-round undo of it (seq 3, no note).
    const gameId = new URL(page.url()).hash.slice("#/game/".length);
    await seedLegacyEvent(page, gameId, {
      playerName: "Alice",
      kind: "undo",
      delta: -5,
      round: 2,
    });
    await seedLegacyEvent(page, gameId, {
      playerName: "Alice",
      kind: "undo",
      delta: 5,
      round: 2,
    });

    await page.getByTestId("history-button").click();
    await expect(page.getByTestId("history-view")).toBeVisible();
    // The cross-round undo (seq 2) sits in the Round 2 group with the note.
    await expect(page.getByTestId("round-group-2")).toBeVisible();
    await expect(page.getByTestId("event-item-2")).toHaveAttribute(
      "data-round",
      "2",
    );
    await expect(page.getByTestId("event-kind-2")).toContainText("undo");
    await expect(page.getByTestId("event-xround-2")).toHaveText(
      "(Round 1)",
    );
    // The undone R1 event stays in Round 1 (append-only: never re-tagged).
    await expect(page.getByTestId("event-item-1")).toHaveAttribute(
      "data-round",
      "1",
    );

    // Same-round undos carry no note (seq 3 undoes the Round-2 seq 2).
    await expect(page.getByTestId("event-item-3")).toHaveAttribute(
      "data-round",
      "2",
    );
    await expect(page.getByTestId("event-xround-3")).toHaveCount(0);
  });

  test("empty states under filters: a selection with no events shows the message, no groups", async ({
    page,
  }) => {
    // Zed is in the roster but never scores; two rounds exist via Alice.
    await createStartedGame(page, "Empty Night", ["Alice", "Zed"]);
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click(); // seq 1, R1
    await applyDraft(page);
    await openRoundSheet(page);
    await page.getByTestId("next-round-button").click();
    await expect(page.getByTestId("round-sheet")).toHaveCount(0);
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click(); // seq 2, R2
    await applyDraft(page);
    await page.getByTestId("history-button").click();
    await expect(page.getByTestId("history-view")).toBeVisible();

    // Zed + Round 1 → nothing matches: a message, not a blank list, and no
    // empty groups survive any filter combination.
    await page.getByTestId("filter-button").click();
    await page.getByTestId("filter-chip-Zed").click();
    await page.getByTestId("filter-chip-round-1").click();
    await page.getByTestId("filter-apply").click();
    await expect(page.getByTestId("filter-sheet")).toHaveCount(0);
    await expect(page.getByTestId(/^event-item-/)).toHaveCount(0);
    await expect(page.getByTestId(/^round-group-/)).toHaveCount(0);
    await expect(page.getByTestId("history-empty")).toHaveCount(0);
    const emptyMsg = page.getByTestId("history-filter-empty");
    await expect(emptyMsg).toBeVisible();
    await expect(emptyMsg).toHaveText(
      "No events match the selected filters.",
    );
    await expect(page.getByTestId("strip-hint")).toHaveText(
      "1 player · 1 round · 0 events",
    );

    // Clearing restores the full grouped timeline.
    await page.getByTestId("strip-clear").click();
    await expect(page.getByTestId(/^event-item-/)).toHaveCount(2);
    await expect(page.getByTestId(/^round-group-/)).toHaveCount(2);
  });
});