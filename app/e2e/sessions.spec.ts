// Task 7: multiple concurrent saved games + resume after full page reload
// with event integrity (PLAN AC: "At least two games can be saved
// simultaneously; closing and reopening the app resumes the last
// in-progress game with all events intact").
import { expect, test } from "@playwright/test";

import {
  applyDraft,
  closePlayerCard,
  createStartedGame,
  openMoreOptions,
  openPlayerCard,
} from "./helpers";

test.describe("session persistence & resume", () => {
  test("saves multiple games concurrently with independent totals", async ({
    page,
  }) => {
    await createStartedGame(page, "Game A", ["Alice"]);
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await applyDraft(page);
    await expect(page.getByTestId("total-Alice")).toHaveText("5");
    await page.getByTestId("back-button").click();

    await createStartedGame(page, "Game B", ["Bob"]);
    await openPlayerCard(page, "Bob");
    await page.getByTestId("chip-Bob-10").click();
    await applyDraft(page);
    await expect(page.getByTestId("total-Bob")).toHaveText("10");

    // Both games coexist in the saved list.
    await page.getByTestId("back-button").click();
    await expect(page.getByTestId("game-item-Game A")).toBeVisible();
    await expect(page.getByTestId("game-item-Game B")).toBeVisible();

    // Each game keeps its own events.
    await page.getByTestId("game-item-Game A").click();
    await expect(page.getByTestId("total-Alice")).toHaveText("5");
    await expect(page.getByTestId("total-Bob")).toHaveCount(0);
    await page.getByTestId("back-button").click();
    await page.getByTestId("game-item-Game B").click();
    await expect(page.getByTestId("total-Bob")).toHaveText("10");
    await expect(page.getByTestId("total-Alice")).toHaveCount(0);
  });

  test("resumes an in-progress game after full reload with event integrity", async ({
    page,
  }) => {
    await createStartedGame(page, "Reload Game", ["Alice", "Bob"]);
    // D-29: Alice's two taps compose ONE draft → one committed event (+15).
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await page.getByTestId("chip-Alice-10").click();
    await applyDraft(page);
    await openPlayerCard(page, "Bob");
    await page.getByTestId("chip-Bob-5").click();
    // Sync point: applyDraft waits for the append + toast — no reload
    // while the last append is still in flight.
    await applyDraft(page);
    await expect(page.getByTestId("total-Bob")).toHaveText("5");

    // Full page reload; hash routing lands back on the scoring view and
    // totals are re-derived from the persisted event log.
    await page.reload();
    await expect(page.getByTestId("total-Alice")).toHaveText("15");
    await expect(page.getByTestId("total-Bob")).toHaveText("5");

    // History preserves every pre-reload event (event integrity): TWO
    // events now, in append order — Alice's composed +15 bundle first,
    // then Bob's +5.
    await page.getByTestId("history-button").click();
    await expect(page.getByTestId("event-item-1")).toBeVisible();
    await expect(page.getByTestId("event-item-2")).toBeVisible();
    await expect(page.getByTestId("event-delta-1")).toHaveText("+15");
    await expect(page.getByTestId("event-delta-2")).toHaveText("+5");

    // Scoring continues after reload: seq keeps growing without gaps.
    // History's back button returns straight to the scoring view.
    await page.getByTestId("history-back-button").click();
    await expect(page.getByTestId("scoring-view")).toBeVisible();
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-1").click();
    await applyDraft(page);
    await expect(page.getByTestId("total-Alice")).toHaveText("16");
    await page.getByTestId("history-button").click();
    await expect(page.getByTestId("event-item-3")).toBeVisible();
    await expect(page.getByTestId("event-delta-3")).toHaveText("+1");
  });

  test("undo after reload compensates a pre-reload event", async ({ page }) => {
    await createStartedGame(page, "Undo Reload", ["Cara"]);
    await openPlayerCard(page, "Cara");
    await page.getByTestId("chip-Cara-5").click();
    await applyDraft(page);
    await expect(page.getByTestId("total-Cara")).toHaveText("5");

    await page.reload();
    await expect(page.getByTestId("total-Cara")).toHaveText("5");

    // Undo uses the log reloaded from storage: compensating event, total 0,
    // and the log grows (append-only) instead of shrinking. Fresh sheet →
    // open the More-options disclosure first (D-28).
    await openPlayerCard(page, "Cara");
    await openMoreOptions(page);
    await page.getByTestId("undo-Cara").click();
    await expect(page.getByTestId("total-Cara")).toHaveText("0");
    await closePlayerCard(page);
    await page.getByTestId("history-button").click();
    await expect(page.getByTestId("event-item-1")).toBeVisible();
    await expect(page.getByTestId("event-item-2")).toBeVisible();
    await expect(page.getByTestId("event-kind-2")).toHaveText("undo");
    await expect(page.getByTestId("event-delta-2")).toHaveText("-5");
  });

  test("closing and reopening the app resumes the last in-progress game", async ({
    page,
  }) => {
    await createStartedGame(page, "Resume Me", ["Solo"]);
    await openPlayerCard(page, "Solo");
    await page.getByTestId("chip-Solo-10").click();
    await applyDraft(page);
    await expect(page.getByTestId("total-Solo")).toHaveText("10");

    // "Close and reopen": fresh load of the app root (home, not a hash
    // continuation of the game screen).
    await page.goto("/");
    await expect(page.getByTestId("resume-card")).toBeVisible();
    await expect(page.getByTestId("resume-card")).toContainText("Resume Me");
    await page.getByTestId("resume-game-button").click();

    // Resumed with all events intact, and scoring continues.
    await expect(page.getByTestId("scoring-view")).toBeVisible();
    await expect(page.getByTestId("total-Solo")).toHaveText("10");
    await openPlayerCard(page, "Solo");
    await page.getByTestId("chip-Solo-5").click();
    await applyDraft(page);
    await expect(page.getByTestId("total-Solo")).toHaveText("15");
  });
});