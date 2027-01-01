import { expect, test, type Page } from "@playwright/test";

import {
  applyDraft,
  createStartedGame,
  openPlayerCard,
  seedLegacyEvent,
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
      seq: 99, // high seq → renders first (newest-first); testid is event-ts-99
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

/** Standard filter fixture (history-player-filter e2e): game with Alice +
 * Bob and three interleaved events — Alice +5 (seq 1), Bob +10 (seq 2),
 * Alice +5 (seq 3) — landed on the history screen. */
async function createFilterFixture(page: Page): Promise<void> {
  await createStartedGame(page, "Filter Night", ["Alice", "Bob"]);
  await openPlayerCard(page, "Alice");
  await page.getByTestId("chip-Alice-5").click();
  await applyDraft(page);
  await openPlayerCard(page, "Bob");
  await page.getByTestId("chip-Bob-10").click();
  await applyDraft(page);
  await openPlayerCard(page, "Alice");
  await page.getByTestId("chip-Alice-5").click();
  await applyDraft(page);
  await page.getByTestId("history-button").click();
  await expect(page.getByTestId("history-view")).toBeVisible();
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
    await applyDraft(page);
    await expect(page.getByTestId("total-Alice")).toHaveText("5");

    await page.getByTestId("history-button").click();
    await expect(page.getByTestId("history-view")).toBeVisible();
    const back = page.getByTestId("history-back-button");
    await expect(back).toContainText("← Back to Back Nav");

    // One tap back to scoring; totals intact.
    await back.click();
    await expect(page.getByTestId("scoring-view")).toBeVisible();
    await expect(page.getByTestId("total-Alice")).toHaveText("5");
  });

  test("lists events newest-first with player, delta, kind, timestamp", async ({
    page,
  }) => {
    // Quick picks extended with −1 so the decrement chip is the tap target.
    await createStartedGame(page, "Timeline", ["Alice", "Bob"], {
      quickPicks: [-1, 1, 5, 10],
    });

    // Interleave players (A, B, A, B) so a timeline that grouped events by
    // player instead of by append order could not pass the assertions below.
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click(); // +5 add (Alice)
    await applyDraft(page);

    await openPlayerCard(page, "Bob");
    await page.getByTestId("chip-Bob-10").click(); // +10 add (Bob)
    await applyDraft(page);

    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice--1").click(); // −1 add (Alice)
    await applyDraft(page);

    // Bob corrected to 12 → correct event (+2), seq 4. The free-form edit
    // UI that produced `correct` events was removed in the round-2
    // refinements; the legacy rendering path stays covered by seeding the
    // event straight into the log (raw-IDB pattern).
    const gameId = new URL(page.url()).hash.slice("#/game/".length);
    await seedLegacyEvent(page, gameId, {
      playerName: "Bob",
      kind: "correct",
      delta: 2,
    });

    await page.getByTestId("history-button").click();
    await expect(page.getByTestId("history-view")).toBeVisible();

    const items = page.getByTestId(/^event-item-/);
    await expect(items).toHaveCount(4);

    // Newest-first: order is the reverse of the seq-assigned append order.
    const seqs: number[] = [];
    for (let i = 0; i < 4; i++) {
      const testId = await items.nth(i).getAttribute("data-testid");
      seqs.push(Number(testId?.replace("event-item-", "")));
    }
    expect(seqs).toEqual([...seqs].sort((a, b) => b - a));

    // Newest event: Bob correct +2 (seq 4).
    await expect(page.getByTestId("event-delta-4")).toHaveText("+2");
    await expect(page.getByTestId("event-kind-4")).toHaveText("correct");
    await expect(items.nth(0)).toContainText("Bob");

    // seq 3: Alice −1 (add) — interleaved, not grouped by player.
    await expect(page.getByTestId("event-delta-3")).toHaveText("-1");
    await expect(page.getByTestId("event-kind-3")).toHaveText("add");
    await expect(items.nth(1)).toContainText("Alice");

    // seq 2: Bob +10 (add); oldest: Alice +5 (add) renders last.
    await expect(page.getByTestId("event-delta-2")).toHaveText("+10");
    await expect(page.getByTestId("event-kind-2")).toHaveText("add");
    await expect(items.nth(2)).toContainText("Bob");
    await expect(page.getByTestId("event-delta-1")).toHaveText("+5");
    await expect(page.getByTestId("event-kind-1")).toHaveText("add");
    await expect(items.nth(3)).toContainText("Alice");

    // Every entry shows a non-empty timestamp and its running total.
    for (let i = 1; i <= 4; i++) {
      await expect(page.getByTestId(`event-ts-${i}`)).not.toHaveText("");
    }
    await expect(items.nth(0)).toContainText("total 12");
  });

  test("undo events appear in the timeline with kind undo", async ({ page }) => {
    await createStartedGame(page, "Undo Timeline", ["Cara"]);
    await openPlayerCard(page, "Cara");
    await page.getByTestId("chip-Cara-5").click();
    await applyDraft(page); // D-29: commit the +5 before undoing it
    // The commit toast's inline Undo (the surviving undo path — the
    // in-sheet button was removed in the round-2 refinements) appends the
    // compensating event. Clicked immediately: the toast lives 5s.
    await page.getByTestId("toast-undo").click();
    await expect(page.getByTestId("toast")).toHaveCount(0);

    await page.getByTestId("history-button").click();
    await expect(page.getByTestId("history-view")).toBeVisible();

    await expect(page.getByTestId(/^event-item-/)).toHaveCount(2);
    await expect(page.getByTestId("event-kind-1")).toHaveText("add");
    await expect(page.getByTestId("event-delta-1")).toHaveText("+5");
    await expect(page.getByTestId("event-kind-2")).toHaveText("undo");
    await expect(page.getByTestId("event-delta-2")).toHaveText("-5");
    // Newest-first: the undo (seq 2, running total ends at 0) renders first.
    await expect(page.getByTestId(/^event-item-/).nth(0)).toContainText(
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
    await applyDraft(page);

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

  // ---- history-player-filter (D-22): filter pill + sheet ----

  test("filter: default view is the full timeline with no strip or badge", async ({
    page,
  }) => {
    await createFilterFixture(page);
    await expect(page.getByTestId(/^event-item-/)).toHaveCount(3);
    await expect(page.getByTestId("filter-strip")).toHaveCount(0);
    await expect(page.getByTestId("filter-badge")).toBeHidden();
    await expect(page.getByTestId("filter-button")).toHaveAttribute(
      "aria-label",
      "Filter events",
    );
  });

  test("filter: sheet opens from the pill; Apply commits the draft and filters the timeline + badge", async ({
    page,
  }) => {
    await createFilterFixture(page);

    await page.getByTestId("filter-button").click();
    const sheet = page.getByTestId("filter-sheet");
    await expect(sheet).toBeVisible();
    await expect(page.getByTestId("filter-button")).toHaveAttribute(
      "aria-expanded",
      "true",
    );

    // Draft starts from the committed set (empty): every chip unpressed,
    // hint describes the full timeline.
    await expect(page.getByTestId("filter-chip-Alice")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(page.getByTestId("filter-chip-Bob")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(page.getByTestId("filter-hint")).toHaveText(
      "2 players · 3 events",
    );

    // Select Bob only; the in-sheet hint reflects the draft, but the
    // committed view behind the scrim is untouched until Apply.
    await page.getByTestId("filter-chip-Bob").click();
    await expect(page.getByTestId("filter-chip-Bob")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByTestId("filter-hint")).toHaveText(
      "1 player · 1 event",
    );
    await expect(page.getByTestId(/^event-item-/)).toHaveCount(3);

    await page.getByTestId("filter-apply").click();
    await expect(sheet).toHaveCount(0); // unmounts after the slide-out

    // Timeline filtered to Bob's events; the running total is preserved
    // from the FULL replay (Bob: 10 after his seq-2 event).
    const items = page.getByTestId(/^event-item-/);
    await expect(items).toHaveCount(1);
    await expect(items.nth(0)).toContainText("Bob");
    await expect(items.nth(0)).toContainText("total 10");
    await expect(page.getByTestId("event-delta-2")).toBeVisible();
    await expect(page.getByTestId("event-delta-1")).toHaveCount(0);

    // Badge shows the committed count; the pill's accessible label folds
    // the count in (review follow-up N1).
    await expect(page.getByTestId("filter-badge")).toBeVisible();
    await expect(page.getByTestId("filter-badge")).toHaveText("1");
    await expect(page.getByTestId("filter-button")).toHaveAttribute(
      "aria-label",
      "Filter events — 1 active filter",
    );
    await expect(page.getByTestId("filter-button")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  test("filter: Clear resets the draft (sheet stays open); scrim tap cancels", async ({
    page,
  }) => {
    await createFilterFixture(page);

    await page.getByTestId("filter-button").click();
    await page.getByTestId("filter-chip-Alice").click();
    await page.getByTestId("filter-chip-Bob").click();
    await page.getByTestId("filter-chip-round-1").click();
    await expect(page.getByTestId("filter-hint")).toHaveText(
      "2 players · 1 round · 3 events",
    );

    // Clear resets the draft — BOTH dimensions — the sheet stays open.
    await page.getByTestId("filter-sheet-clear").click();
    await expect(page.getByTestId("filter-sheet")).toBeVisible();
    await expect(page.getByTestId("filter-chip-Alice")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(page.getByTestId("filter-chip-Bob")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(page.getByTestId("filter-chip-round-1")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(page.getByTestId("filter-hint")).toHaveText(
      "2 players · 3 events",
    );

    // Scrim tap cancels: discards the draft, closes, nothing committed.
    await page.getByTestId("filter-chip-Alice").click();
    await page
      .getByTestId("filter-scrim")
      .click({ position: { x: 10, y: 10 } });
    await expect(page.getByTestId("filter-sheet")).toHaveCount(0);
    await expect(page.getByTestId(/^event-item-/)).toHaveCount(3);
    await expect(page.getByTestId("filter-badge")).toBeHidden();

    // Reopening seeds the draft from the committed set (empty) — the
    // cancelled draft selection is gone.
    await page.getByTestId("filter-button").click();
    await expect(page.getByTestId("filter-chip-Alice")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  test("filter: Escape closes the sheet and restores focus to the pill", async ({
    page,
  }) => {
    await createFilterFixture(page);

    await page.getByTestId("filter-button").click();
    await expect(page.getByTestId("filter-sheet")).toBeVisible();
    // Focus follows the sheet in (review follow-up N2).
    await expect(page.getByTestId("filter-sheet")).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(page.getByTestId("filter-sheet")).toHaveCount(0);
    // Focus returns to the pill that opened the dialog.
    await expect(page.getByTestId("filter-button")).toBeFocused();
  });

  test("filter: strip shows removable chips in committed order; tap removes immediately", async ({
    page,
  }) => {
    await createFilterFixture(page);

    // Commit Alice → strip appears with one removable chip.
    await page.getByTestId("filter-button").click();
    await page.getByTestId("filter-chip-Alice").click();
    await page.getByTestId("filter-apply").click();

    const strip = page.getByTestId("filter-strip");
    await expect(strip).toBeVisible();
    await expect(strip).toHaveAttribute("aria-label", "Active filters");
    await expect(page.getByTestId("strip-chip-Alice")).toBeVisible();
    await expect(page.getByTestId("strip-chip-Alice")).toHaveAttribute(
      "aria-label",
      "Remove Alice from filter",
    );
    await expect(page.getByTestId("filter-badge")).toHaveText("1");
    await expect(page.getByTestId("strip-hint")).toHaveText("1 player · 2 events");
    await expect(page.getByTestId(/^event-item-/)).toHaveCount(2);

    // Commit Bob on top (draft seeds from committed; Bob appends after).
    await page.getByTestId("filter-button").click();
    await expect(page.getByTestId("filter-chip-Alice")).toHaveAttribute(
      "aria-pressed",
      "true",
    ); // draft seeded from the committed set
    await page.getByTestId("filter-chip-Bob").click();
    await page.getByTestId("filter-apply").click();

    // Both chips, in committed order (Alice first).
    const chips = strip.locator(".fchip");
    await expect(chips).toHaveCount(2);
    await expect(chips.nth(0)).toHaveAttribute(
      "data-testid",
      "strip-chip-Alice",
    );
    await expect(chips.nth(1)).toHaveAttribute(
      "data-testid",
      "strip-chip-Bob",
    );
    await expect(page.getByTestId("filter-badge")).toHaveText("2");
    await expect(page.getByTestId("strip-hint")).toHaveText("2 players · 3 events");

    // Tapping a chip removes that player immediately — no confirmation —
    // and updates timeline + badge + hint in one step.
    await page.getByTestId("strip-chip-Alice").click();
    await expect(chips).toHaveCount(1);
    await expect(chips.nth(0)).toHaveAttribute(
      "data-testid",
      "strip-chip-Bob",
    );
    await expect(page.getByTestId("filter-badge")).toHaveText("1");
    await expect(page.getByTestId("strip-hint")).toHaveText("1 player · 1 event");
    const items = page.getByTestId(/^event-item-/);
    await expect(items).toHaveCount(1);
    await expect(items.nth(0)).toContainText("Bob");
  });

  test("filter: strip hides at zero committed; Clear ghost clears all", async ({
    page,
  }) => {
    await createFilterFixture(page);

    // One committed player → strip visible.
    await page.getByTestId("filter-button").click();
    await page.getByTestId("filter-chip-Bob").click();
    await page.getByTestId("filter-apply").click();
    await expect(page.getByTestId("filter-strip")).toBeVisible();

    // Removing the LAST player hides the strip and reclaims the space.
    await page.getByTestId("strip-chip-Bob").click();
    await expect(page.getByTestId("filter-strip")).toHaveCount(0);
    await expect(page.getByTestId("filter-badge")).toBeHidden();
    await expect(page.getByTestId(/^event-item-/)).toHaveCount(3);
    await expect(page.getByTestId("filter-button")).toHaveAttribute(
      "aria-label",
      "Filter events",
    );

    // Commit again, then Clear-all via the dashed ghost.
    await page.getByTestId("filter-button").click();
    await page.getByTestId("filter-chip-Bob").click();
    await page.getByTestId("filter-apply").click();
    await expect(page.getByTestId("filter-strip")).toBeVisible();
    await expect(page.getByTestId("strip-clear")).toHaveAttribute(
      "aria-label",
      "Clear all filters",
    );

    await page.getByTestId("strip-clear").click();
    await expect(page.getByTestId("filter-strip")).toHaveCount(0);
    await expect(page.getByTestId("filter-badge")).toBeHidden();
    await expect(page.getByTestId(/^event-item-/)).toHaveCount(3);
  });

  test("filter: Round group is live with a chip per round present in the log", async ({
    page,
  }) => {
    // The reserved "Round — soon" group from D-22 is LIVE (D-23): one
    // compact quick-pick chip per round present in the log. This fixture
    // is entirely Round 1, so a single R1 chip is offered.
    await createFilterFixture(page);
    await page.getByTestId("filter-button").click();

    const roundChip = page.getByTestId("filter-chip-round-1");
    await expect(roundChip).toBeVisible();
    await expect(roundChip).toContainText("R1");
    await expect(roundChip).toHaveAttribute("aria-pressed", "false");
    await roundChip.click();
    await expect(roundChip).toHaveAttribute("aria-pressed", "true");

    // The reserved placeholder is gone.
    await expect(
      page.getByTestId("filter-sheet").locator("span.soon"),
    ).toHaveCount(0);

    // Applying the only round keeps the full timeline (every event is R1).
    await page.getByTestId("filter-apply").click();
    await expect(page.getByTestId(/^event-item-/)).toHaveCount(3);
    await expect(page.getByTestId("filter-badge")).toHaveText("1");
    await expect(page.getByTestId("strip-chip-round-1")).toBeVisible();
    await expect(page.getByTestId("strip-hint")).toHaveText(
      "1 round · 3 events",
    );
  });

  // ---- history-player-filter: conformance polish (DESIGN.md v1.5) ----

  test("history cards carry a decorative crayon dot and tabular running totals", async ({
    page,
  }) => {
    await createFilterFixture(page);

    const item = page.getByTestId(/^event-item-/).nth(0);
    // 10px decorative crayon dot precedes the player name, carrying a
    // crayon identity class (decorative only — aria-hidden).
    const dot = item.locator(".player-name .pdot");
    await expect(dot).toBeVisible();
    await expect(dot).toHaveAttribute("aria-hidden", "true");
    const dotClass = (await dot.getAttribute("class")) ?? "";
    expect(dotClass).toMatch(/(^|\s)c-(red|blue|green|purple)(\s|$)/);

    // "total N" renders with tabular numerals (review follow-up N3).
    const totalSpan = item.locator(".list-item-meta");
    await expect(totalSpan).toContainText("total ");
    const variant = await totalSpan.evaluate((el) =>
      getComputedStyle(el).fontVariantNumeric,
    );
    expect(variant).toContain("tabular-nums");
  });

  test("a selection with no events shows a filtered-empty message, not a blank list", async ({
    page,
  }) => {
    // Zed is in the roster but never scores.
    await createStartedGame(page, "Zed Game", ["Alice", "Zed"]);
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await applyDraft(page);
    await page.getByTestId("history-button").click();
    await expect(page.getByTestId("history-view")).toBeVisible();

    // Filter to Zed only → no events match.
    await page.getByTestId("filter-button").click();
    await page.getByTestId("filter-chip-Zed").click();
    await page.getByTestId("filter-apply").click();

    await expect(page.getByTestId(/^event-item-/)).toHaveCount(0);
    await expect(page.getByTestId("history-empty")).toHaveCount(0);
    const emptyMsg = page.getByTestId("history-filter-empty");
    await expect(emptyMsg).toBeVisible();
    await expect(emptyMsg).toHaveText(
      "No events match the selected filters.",
    );
    await expect(page.getByTestId("strip-hint")).toHaveText(
      "1 player · 0 events",
    );
    await expect(page.getByTestId("filter-badge")).toHaveText("1");

    // Clearing restores the unfiltered timeline and the plain empty state
    // logic stays intact for games without events.
    await page.getByTestId("strip-clear").click();
    await expect(page.getByTestId("history-filter-empty")).toHaveCount(0);
    await expect(page.getByTestId(/^event-item-/)).toHaveCount(1);
  });
});
