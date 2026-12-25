// Regression tests for code-review finding M1 (rapid-tap races).
//
// Before the fix, subtract()/undo()/saveEdit() read a stale React-state
// snapshot and appended unconditionally, so fast double-taps could append
// two events off the same baseline (totals driven below 0, double undo
// compensation, correct-events computed against a stale total). The fix
// guards mutations with an in-flight ref + disabled controls.
//
// The taps are dispatched with `dispatchEvent("click")` (no actionability
// waits) so both land back-to-back within the same tick — exactly the
// double-tap pattern the guard must absorb. Raw IndexedDB reads mirror
// corrections.spec.ts to assert what was actually stored.
import { expect, test, type Page } from "@playwright/test";

import { createStartedGame, openMoreOptions, openPlayerCard } from "./helpers";

/** Read raw score_events rows straight from IndexedDB (same as
 * corrections.spec.ts), sorted per-game seq order. */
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
      (a, b) => (a.seq as number) - (b.seq as number) || (a.ts as number) - (b.ts as number),
    );
  });
}

/** Fire two clicks synchronously within a single task, so both land while
 * the first append is still in flight (the pattern the guard must absorb).
 * Separate dispatchEvent RPCs would race with IndexedDB append latency and
 * could let the second tap arrive after the first append completed — which
 * is a legitimate second mutation, not the race under test. */
async function doubleTap(page: Page, testId: string) {
  await expect(page.getByTestId(testId)).toBeAttached();
  await page.evaluate((id) => {
    const el = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    if (!el) throw new Error(`no element for testid ${id}`);
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  }, testId);
}

test.describe("rapid-tap races (M1 regression)", () => {
  test("double-tapping the −1 chip on a total of 1 never goes below 0 and appends only one event", async ({
    page,
  }) => {
    // Quick picks extended with −1 so the decrement chip is the tap target.
    await createStartedGame(page, "Rapid Decrement", ["Alice"], {
      quickPicks: [-1, 1, 5, 10],
    });
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-1").click();
    await expect(page.getByTestId("total-Alice")).toHaveText("1");

    const before = await readRawEvents(page);
    expect(before).toHaveLength(1);

    await doubleTap(page, "chip-Alice--1");
    await expect(page.getByTestId("total-Alice")).toHaveText("0");

    const after = await readRawEvents(page);
    // Exactly one −1 appended; a stale-snapshot double append would leave
    // two events and a stored total of −1.
    expect(after).toHaveLength(2);
    expect(after.slice(0, 1)).toEqual(before); // original event untouched
    expect(after[1].kind).toBe("add");
    expect(after[1].delta).toBe(-1);
    // The race guard appends exactly one -1 from a total of 1, so the
    // derived total stays at 0 (games are born ALLOW under D-26 — this is
    // not clamp protection; a stale-snapshot double-append would yield -1).
    expect(after.reduce((sum, r) => sum + (r.delta as number), 0)).toBeGreaterThanOrEqual(0);
  });

  test("double-tapping undo appends exactly one compensating event", async ({
    page,
  }) => {
    // Quick picks extended with −1 so the decrement chip is the tap target.
    await createStartedGame(page, "Rapid Undo", ["Bob"], {
      quickPicks: [-1, 1, 5, 10],
    });
    await openPlayerCard(page, "Bob");
    await page.getByTestId("chip-Bob-5").click(); // +5
    await page.getByTestId("chip-Bob--1").click(); // −1 (latest = −1)
    await expect(page.getByTestId("total-Bob")).toHaveText("4");

    const before = await readRawEvents(page);
    expect(before).toHaveLength(2);

    // Undo compensates the latest event (−1) with +1 → total 5. A
    // double-tap on a stale snapshot would append TWO +1 events (total 6).
    // Corrections are behind the More-options disclosure (D-28) — open it
    // first, then double-tap the (now mounted) Undo button.
    await openMoreOptions(page);
    await doubleTap(page, "undo-Bob");
    await expect(page.getByTestId("total-Bob")).toHaveText("5");

    const after = await readRawEvents(page);
    expect(after).toHaveLength(3);
    expect(after.slice(0, 2)).toEqual(before); // log untouched by the race
    expect(after[2].kind).toBe("undo");
    expect(after[2].delta).toBe(1);
  });

  test("double-tapping a quick-pick chip appends only one event", async ({
    page,
  }) => {
    await createStartedGame(page, "Rapid Chip", ["Cara"]);
    await openPlayerCard(page, "Cara");

    await doubleTap(page, "chip-Cara-5");
    await expect(page.getByTestId("total-Cara")).toHaveText("5");

    const rows = await readRawEvents(page);
    expect(rows).toHaveLength(1);
    expect(rows[0].delta).toBe(5);
  });
});