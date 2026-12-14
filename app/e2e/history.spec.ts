import { expect, test, type Page } from "@playwright/test";

import {
  closePlayerCard,
  createStartedGame,
  openPlayerCard,
} from "./helpers";

/** Append a backdated score_event (old `ts`, high `seq`) straight into
 * IndexedDB so the history view must render its date via formatEventTime.
 * Reuses an existing event's game_id + player_id. Returns the seeded ts. */
async function seedBackdatedEvent(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("jc-scoreboard");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const existing = await new Promise<Record<string, unknown> | undefined>(
      (resolve, reject) => {
        const req = db
          .transaction("score_events", "readonly")
          .objectStore("score_events")
          .getAll();
        req.onsuccess = () => resolve(req.result[0]);
        req.onerror = () => reject(req.error);
      },
    );
    if (!existing) throw new Error("no existing event to copy ids from");
    const oldTs = Date.now() - 1000 * 60 * 60 * 24 * 3; // ~3 days ago
    const ev = {
      id: crypto.randomUUID(),
      game_id: existing.game_id,
      player_id: existing.player_id,
      delta: 7,
      kind: "add",
      seq: 99, // high seq → renders last; testid is event-ts-99
      ts: oldTs,
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("score_events", "readwrite");
      tx.objectStore("score_events").put(ev);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return oldTs;
  });
}

test.describe("history", () => {
  test("is reachable from the game screen", async ({ page }) => {
    await createStartedGame(page, "History Nav", ["Alice"]);
    await expect(page.getByTestId("scoring-view")).toBeVisible();

    await page.getByTestId("history-button").click();
    await expect(page.getByTestId("history-view")).toBeVisible();
  });

  test("back button returns to the game's scoring view with totals intact", async ({
    page,
  }) => {
    await createStartedGame(page, "Back Nav", ["Alice"]);
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await expect(page.getByTestId("total-Alice")).toHaveText("5");
    await closePlayerCard(page);

    await page.getByTestId("history-button").click();
    await expect(page.getByTestId("history-view")).toBeVisible();
    const back = page.getByTestId("history-back-button");
    await expect(back).toContainText("← Back to Back Nav");

    // One tap back to scoring; totals intact.
    await back.click();
    await expect(page.getByTestId("scoring-view")).toBeVisible();
    await expect(page.getByTestId("total-Alice")).toHaveText("5");
  });

  test("lists events chronologically with player, delta, kind, timestamp", async ({
    page,
  }) => {
    await createStartedGame(page, "Timeline", ["Alice", "Bob"]);

    // Interleave players (A, B, A, B) so a timeline that grouped events by
    // player instead of by append order could not pass the assertions below.
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click(); // +5 add (Alice)
    await closePlayerCard(page);

    await openPlayerCard(page, "Bob");
    await page.getByTestId("chip-Bob-10").click(); // +10 add (Bob)
    await closePlayerCard(page);

    await openPlayerCard(page, "Alice");
    await page.getByTestId("sub-Alice").click(); // −1 add (Alice)
    await closePlayerCard(page);

    await openPlayerCard(page, "Bob");
    // Edit Bob to 12 → correct event (+2).
    await page.getByTestId("edit-Bob").click();
    await page.getByTestId("edit-input-Bob").fill("12");
    await page.getByTestId("save-edit-Bob").click();
    await expect(page.getByTestId("total-Bob")).toHaveText("12");
    await closePlayerCard(page);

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

    // Second event: Bob +10 (add) — interleaved, not grouped by player.
    await expect(page.getByTestId("event-delta-2")).toHaveText("+10");
    await expect(page.getByTestId("event-kind-2")).toHaveText("add");
    await expect(items.nth(1)).toContainText("Bob");

    // Third: Alice −1 (add); fourth: Bob correct +2.
    await expect(page.getByTestId("event-delta-3")).toHaveText("-1");
    await expect(page.getByTestId("event-kind-3")).toHaveText("add");
    await expect(items.nth(2)).toContainText("Alice");
    await expect(page.getByTestId("event-delta-4")).toHaveText("+2");
    await expect(page.getByTestId("event-kind-4")).toHaveText("correct");
    await expect(items.nth(3)).toContainText("Bob");

    // Every entry shows a non-empty timestamp and its running total.
    for (let i = 1; i <= 4; i++) {
      await expect(page.getByTestId(`event-ts-${i}`)).not.toHaveText("");
    }
    await expect(items.nth(3)).toContainText("total 12");
  });

  test("undo events appear in the timeline with kind undo", async ({ page }) => {
    await createStartedGame(page, "Undo Timeline", ["Cara"]);
    await openPlayerCard(page, "Cara");
    await page.getByTestId("chip-Cara-5").click();
    await page.getByTestId("undo-Cara").click();
    await closePlayerCard(page);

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

  test("today's events render time-only; a backdated event renders its date", async ({
    page,
  }) => {
    await createStartedGame(page, "Dated", ["Alice"]);
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click(); // seq 1, today
    await closePlayerCard(page);

    const oldTs = await seedBackdatedEvent(page); // seq 99, ~3 days ago
    await page.getByTestId("history-button").click();
    await expect(page.getByTestId("history-view")).toBeVisible();

    // Today's event (seq 1) is time-only: no date separator.
    const todayText = (await page.getByTestId("event-ts-1").textContent()) ?? "";
    expect(todayText.trim().length).toBeGreaterThan(0);
    expect(todayText).not.toContain("/");

    // Backdated event (seq 99) shows date + time, computed in-page so the
    // locale matches the app's rendering exactly.
    const expected = await page.evaluate((ts: number) => {
      const d = new Date(ts);
      return `${d.toLocaleDateString()} ${d.toLocaleTimeString()}`;
    }, oldTs);
    await expect(page.getByTestId("event-ts-99")).toHaveText(expected);
  });
});
