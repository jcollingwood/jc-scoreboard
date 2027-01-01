import { expect, test, type Page } from "@playwright/test";

import {
  applyDraft,
  createStartedGame,
  openMoreOptions,
  openPlayerCard,
} from "./helpers";

/** Read the raw score_events rows straight from IndexedDB so the spec can
 * prove the log is append-only (nothing deleted or mutated). */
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
    // getAll returns key (id) order; restore per-game seq order.
    return rows.sort(
      (a, b) => (a.seq as number) - (b.seq as number) || (a.ts as number) - (b.ts as number),
    );
  });
}

test.describe("corrections", () => {
  test("free-form edit records a correct event and the log stays append-only", async ({
    page,
  }) => {
    await createStartedGame(page, "Corrections", ["Alice"]);
    await openPlayerCard(page, "Alice");
    // D-29: the taps compose ONE draft; a single Apply commits the whole
    // bundle as ONE signed `add` event (+8).
    await page.getByTestId("chip-Alice-5").click();
    await page.getByTestId("chip-Alice-1").click();
    await page.getByTestId("chip-Alice-1").click();
    await page.getByTestId("chip-Alice-1").click();
    await applyDraft(page);
    await expect(page.getByTestId("total-Alice")).toHaveText("8");

    const before = await readRawEvents(page);
    expect(before).toHaveLength(1);

    // Edit Alice's score to 10 → correct event with delta +2. Corrections
    // live behind the More-options disclosure (D-28) — open it first. The
    // sheet closed on Apply, so reopen it.
    await openPlayerCard(page, "Alice");
    await openMoreOptions(page);
    await page.getByTestId("edit-Alice").click();
    await page.getByTestId("edit-input-Alice").fill("10");
    await page.getByTestId("save-edit-Alice").click();
    await expect(page.getByTestId("total-Alice")).toHaveText("10");

    const after = await readRawEvents(page);
    expect(after).toHaveLength(2);
    // Original events untouched (same ids, deltas, kinds).
    expect(after.slice(0, 1)).toEqual(before);
    const correct = after[1];
    expect(correct.kind).toBe("correct");
    expect(correct.delta).toBe(2); // signed diff: 10 − 8
    expect(correct.player_id).toBe(before[0].player_id);
  });

  test("undo appends a compensating event for the latest event and preserves the log", async ({
    page,
  }) => {
    // Quick picks extended with −1 so the decrement chip is the tap target.
    await createStartedGame(page, "Undo Game", ["Bob", "Cara"], {
      quickPicks: [-1, 1, 5, 10],
    });

    // D-29: each submission is its own composed event — Bob gets TWO
    // submissions (+5, then −1) so the "latest event" is still the −1.
    await openPlayerCard(page, "Bob");
    await page.getByTestId("chip-Bob-5").click(); // Bob +5
    await applyDraft(page);
    await openPlayerCard(page, "Bob");
    await page.getByTestId("chip-Bob--1").click(); // Bob −1 (latest = −1)
    await applyDraft(page);
    await openPlayerCard(page, "Cara");
    await page.getByTestId("chip-Cara-10").click(); // Cara +10
    await applyDraft(page);

    const before = await readRawEvents(page);
    expect(before).toHaveLength(3);

    // Undo Bob's latest event (the −1) → compensating +1, Bob back to 5.
    // Fresh sheet → open the More-options disclosure first (D-28).
    await openPlayerCard(page, "Bob");
    await openMoreOptions(page);
    await page.getByTestId("undo-Bob").click();
    await expect(page.getByTestId("total-Bob")).toHaveText("5");

    const after = await readRawEvents(page);
    expect(after).toHaveLength(4);
    expect(after.slice(0, 3)).toEqual(before); // nothing deleted or mutated
    const undo = after[3];
    expect(undo.kind).toBe("undo");
    expect(undo.delta).toBe(1); // negation of the undone event (−(−1))
    // Bob's latest event (the −1) is the second append in the log.
    expect(undo.player_id).toBe(before[1].player_id);
    // Cara unaffected.
    await expect(page.getByTestId("total-Cara")).toHaveText("10");
  });

  test("undo after a correction cancels the correction", async ({ page }) => {
    await createStartedGame(page, "Undo After Correct", ["Dave"]);
    await openPlayerCard(page, "Dave");
    await page.getByTestId("chip-Dave-5").click();
    await applyDraft(page);
    await expect(page.getByTestId("total-Dave")).toHaveText("5");

    // The sheet closed on Apply — reopen it for the correction.
    await openPlayerCard(page, "Dave");
    await openMoreOptions(page);
    await page.getByTestId("edit-Dave").click();
    await page.getByTestId("edit-input-Dave").fill("20");
    await page.getByTestId("save-edit-Dave").click();
    await expect(page.getByTestId("total-Dave")).toHaveText("20");

    // Latest event is the correction (+15); undo cancels it → back to 5.
    // (The disclosure stays expanded across the save — no re-open needed.)
    await page.getByTestId("undo-Dave").click();
    await expect(page.getByTestId("total-Dave")).toHaveText("5");

    const rows = await readRawEvents(page);
    expect(rows.map((r) => r.kind)).toEqual(["add", "correct", "undo"]);
  });
});
