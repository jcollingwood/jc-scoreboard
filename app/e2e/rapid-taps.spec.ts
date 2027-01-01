// Regression tests for code-review finding M1 (rapid-tap races).
//
// Before the fix, subtract()/undo()/saveEdit() read a stale React-state
// snapshot and appended unconditionally, so fast double-taps could append
// two events off the same baseline (totals driven below 0, double undo
// compensation, correct-events computed against a stale total). The fix
// guards mutations with an in-flight ref + disabled controls.
//
// D-29 moved the race surface: chip/dial taps only compose the local draft
// (no append, no race), so the double-tap targets are now the composed
// Apply button (submitDraft → applyDelta → guard) and the commit toast's
// inline Undo (the in-sheet corrections were removed in the round-2
// refinements). The round-2 refinements also added a touch-pipeline
// regression: `touch-action: manipulation` on sheet buttons keeps N rapid
// taps = N steps (no phantom double-tap-zoom events).
//
// The taps are dispatched with `dispatchEvent("click")` (no actionability
// waits) so both land back-to-back within the same tick — exactly the
// double-tap pattern the guard must absorb. Raw IndexedDB reads mirror
// per-game-picks.spec.ts to assert what was actually stored.
import { expect, test, type Page } from "@playwright/test";

import { applyDraft, createStartedGame, openPlayerCard } from "./helpers";

/** Read raw score_events rows straight from IndexedDB (same raw-IDB
 * pattern as per-game-picks.spec.ts), sorted per-game seq order. */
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
  test("double-tapping Apply on a −1 draft appends only one event", async ({
    page,
  }) => {
    // Quick picks extended with −1 so the decrement chip is the tap target.
    await createStartedGame(page, "Rapid Decrement", ["Alice"], {
      quickPicks: [-1, 1, 5, 10],
    });
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-1").click();
    await applyDraft(page);
    await expect(page.getByTestId("total-Alice")).toHaveText("1");

    // Compose a −1 draft, then double-tap the composed Apply — the guard
    // must absorb the second submit (D-29: Apply is the race surface).
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice--1").click();

    const before = await readRawEvents(page);
    expect(before).toHaveLength(1);

    await doubleTap(page, "draft-apply");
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

  test("double-tapping the toast Undo appends exactly one compensating event", async ({
    page,
  }) => {
    // Quick picks extended with −1 so the decrement chip is the tap target.
    await createStartedGame(page, "Rapid Undo", ["Bob"], {
      quickPicks: [-1, 1, 5, 10],
    });
    // D-29: each submission is its own composed event — Bob gets TWO
    // submissions (+5, then −1) so the "latest event" is still the −1.
    await openPlayerCard(page, "Bob");
    await page.getByTestId("chip-Bob-5").click(); // +5
    await applyDraft(page);
    await openPlayerCard(page, "Bob");
    await page.getByTestId("chip-Bob--1").click(); // −1 (latest = −1)
    await applyDraft(page);
    await expect(page.getByTestId("total-Bob")).toHaveText("4");

    const before = await readRawEvents(page);
    expect(before).toHaveLength(2);

    // Undo compensates the latest event (−1) with +1 → total 5. A
    // double-tap on a stale snapshot would append TWO +1 events (total 6).
    // The race surface is now the commit toast's inline Undo (the in-sheet
    // button was removed in the round-2 refinements): double-tap it while
    // the toast is still up — the in-flight guard must absorb the second
    // click even though both handlers read the same pre-render state.
    await doubleTap(page, "toast-undo");
    await expect(page.getByTestId("total-Bob")).toHaveText("5");

    const after = await readRawEvents(page);
    expect(after).toHaveLength(3);
    expect(after.slice(0, 2)).toEqual(before); // log untouched by the race
    expect(after[2].kind).toBe("undo");
    expect(after[2].delta).toBe(1);
  });

  test("double-tapping a quick-pick chip composes the draft; one Apply appends one event", async ({
    page,
  }) => {
    await createStartedGame(page, "Rapid Chip", ["Cara"]);
    await openPlayerCard(page, "Cara");

    // D-29: chip taps only feed the local draft — even a same-tick double
    // tap appends NOTHING (the draft just accumulates to +10).
    await doubleTap(page, "chip-Cara-5");
    const draftRows = await readRawEvents(page);
    expect(draftRows).toHaveLength(0);
    await expect(page.getByTestId("draft-apply")).toHaveText("Apply +10");

    await page.getByTestId("draft-apply").click();
    const rows = await readRawEvents(page);
    expect(rows).toHaveLength(1);
    expect(rows[0].delta).toBe(10);
  });

  test("two rapid touch taps on the same chip = exactly two steps (N taps = N steps)", async ({
    browser,
  }) => {
    // hasTouch context: taps go through the browser's touch pipeline — the
    // double-tap-zoom detection path the round-2 refinements opted sheet
    // buttons out of (`touch-action: manipulation` + user-select:none). Two
    // rapid taps must compose exactly two steps: no phantom third increment
    // from synthesized double-clicks, no dropped tap either.
    const context = await browser.newContext({
      hasTouch: true,
      viewport: { width: 390, height: 844 },
    });
    const touchPage = await context.newPage();
    await createStartedGame(touchPage, "Touch Taps", ["Alice"]);
    await openPlayerCard(touchPage, "Alice");

    const chip = touchPage.getByTestId("chip-Alice-1");
    // Count the CLICK events the chip actually receives across the taps.
    await touchPage.evaluate(() => {
      const el = document.querySelector('[data-testid="chip-Alice-1"]');
      if (!el) throw new Error("chip-Alice-1 not found");
      const w = window as unknown as { __chipClicks: number };
      w.__chipClicks = 0;
      el.addEventListener("click", () => {
        w.__chipClicks += 1;
      });
    });

    await chip.tap();
    await chip.tap(); // rapid second tap — inside the double-tap window

    expect(
      await touchPage.evaluate(() => (window as unknown as { __chipClicks: number }).__chipClicks),
    ).toBe(2);
    // Exactly two steps composed: the draft reads +2 (badge would read +2).
    await expect(touchPage.getByTestId("draft-apply")).toHaveText("Apply +2");
    await touchPage.getByTestId("draft-apply").click();
    await expect(touchPage.getByTestId("total-Alice")).toHaveText("2");
    // ONE committed event carrying both steps — no phantom appends.
    const rows = await readRawEvents(touchPage);
    expect(rows).toHaveLength(1);
    expect(rows[0].delta).toBe(2);
    await context.close();
  });
});