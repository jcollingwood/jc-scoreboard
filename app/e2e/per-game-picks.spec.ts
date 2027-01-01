// Per-game quick picks with negative penalties (PLAN §2): per-game chip sets,
// legacy fallback to the built-in Classic default, penalty events with signed
// delta, and the clamp invariant for negatives. See
// docs/features/game-setup-and-settings/PLAN.md §2.
import { expect, test, type Page } from "@playwright/test";

import {
  addPlayerViaSheet,
  applyDraft,
  closePlayerCard,
  createStartedGame,
  openPlayerCard,
  setGameAllowNegative,
} from "./helpers";

/** Create a started game whose pick set is [1, 5, -5]: select the Custom row
 * in the template picker on #/new (game-templates §4 — manual controls live
 * under Custom), toggle the default +10 off and add "-5" via the PickSelector
 * custom-add row. */
async function createPenaltyGame(
  page: Page,
  name: string,
  players: string[],
  opts: { allowNegative?: boolean } = {},
): Promise<void> {
  await page.goto("/");
  await page.getByTestId("new-game-button").click();
  await page.getByTestId("new-game-name-input").fill(name);
  await page.getByTestId("template-chooser-row").click();
  await expect(page.getByTestId("template-sheet")).toBeVisible();
  await page.getByTestId("template-row-custom").click();
  await expect(page.getByTestId("template-sheet")).toHaveCount(0);
  await page.getByTestId("pick-toggle-10").click(); // off → [1, 5]
  await page.getByTestId("pick-add-input").fill("-5");
  await page.getByTestId("pick-add-button").click(); // → [1, 5, -5]
  for (const player of players) {
    await addPlayerViaSheet(page, player);
  }
  await page.getByTestId("start-game-button").click();
  await expect(page.getByTestId("scoring-view")).toBeVisible();
  // Clamp-coverage specs need the option OFF (games are born ALLOW, D-26):
  // flip the stored snapshot and reload, same as helpers.createStartedGame.
  if (opts.allowNegative === false) {
    const gameId = new URL(page.url()).hash.slice("#/game/".length);
    await setGameAllowNegative(page, gameId, false);
    await page.reload();
    await expect(page.getByTestId("scoring-view")).toBeVisible();
  }
}

/** Read the raw score_events for one game straight from IndexedDB, sorted by
 * seq — proves what was actually appended (delta + kind). */
async function readEventsForGame(page: Page, gameId: string) {
  return page.evaluate(async (gid: string) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("jc-scoreboard");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const events = await new Promise<Record<string, unknown>[]>(
      (resolve, reject) => {
        const req = db
          .transaction("score_events", "readonly")
          .objectStore("score_events")
          .getAll();
        req.onsuccess = () => resolve(req.result as Record<string, unknown>[]);
        req.onerror = () => reject(req.error);
      },
    );
    db.close();
    return events
      .filter((e) => e.game_id === gid)
      .sort((a, b) => (a.seq as number) - (b.seq as number));
  }, gameId);
}

/** Seed a legacy started game row WITHOUT quick_picks plus one player,
 * straight into IndexedDB. Returns the seeded game id. */
async function seedLegacyGame(page: Page, name: string): Promise<string> {
  return page.evaluate(async (gameName) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("jc-scoreboard");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const gameId = crypto.randomUUID();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["games", "players"], "readwrite");
      tx.objectStore("games").add({
        id: gameId,
        name: gameName,
        started: true,
        created_at: Date.now(),
        // no quick_picks field — legacy row.
      });
      tx.objectStore("players").add({
        id: crypto.randomUUID(),
        game_id: gameId,
        name: "Alice",
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return gameId;
  }, name);
}

test.describe("per-game quick picks + penalties", () => {
  test("a per-game set renders its own chips while a default game keeps the Classic set", async ({
    page,
  }) => {
    // Game A: [1, 5, -5] — explicit signs on every chip (in Alice's card).
    await createPenaltyGame(page, "Penalty Night", ["Alice"]);
    await openPlayerCard(page, "Alice");
    await expect(page.getByTestId("chip-Alice-1")).toHaveText("+1");
    await expect(page.getByTestId("chip-Alice-5")).toHaveText("+5");
    await expect(page.getByTestId("chip-Alice--5")).toHaveText("−5");
    await expect(page.getByTestId("chip-Alice-10")).toHaveCount(0);
    await closePlayerCard(page);

    // Game B (side by side in the same DB): default selection = Classic preset.
    await page.getByTestId("back-button").click();
    await createStartedGame(page, "Default Night", ["Bob"]);
    await openPlayerCard(page, "Bob");
    await expect(page.getByTestId("chip-Bob-1")).toHaveText("+1");
    await expect(page.getByTestId("chip-Bob-5")).toHaveText("+5");
    await expect(page.getByTestId("chip-Bob-10")).toHaveText("+10");
    await expect(page.getByTestId("chip-Bob--5")).toHaveCount(0);
    await closePlayerCard(page);
  });

  test("a legacy row without quick_picks renders the built-in Classic chips", async ({
    page,
  }) => {
    await page.goto("/"); // IDB access requires the app origin
    const gameId = await seedLegacyGame(page, "Legacy Picks");
    await page.goto(`/#/game/${gameId}`);
    await expect(page.getByTestId("scoring-view")).toBeVisible();

    // App-level default [1, 5, 10] — no penalty chip (in Alice's card).
    await openPlayerCard(page, "Alice");
    await expect(page.getByTestId("chip-Alice-1")).toHaveText("+1");
    await expect(page.getByTestId("chip-Alice-5")).toHaveText("+5");
    await expect(page.getByTestId("chip-Alice-10")).toHaveText("+10");
    await expect(page.getByTestId("chip-Alice--5")).toHaveCount(0);
  });

  test("penalty tap at total 8 lands on 3 with a delta:-5 kind:add event; History shows -5; toast Undo restores to 8", async ({
    page,
  }) => {
    await createPenaltyGame(page, "Darts", ["Alice"]);
    const gameId = new URL(page.url()).hash.slice("#/game/".length);

    await openPlayerCard(page, "Alice");
    // +5 +1 +1 +1 → ONE composed draft (+8) → Apply → total 8 (D-29).
    await page.getByTestId("chip-Alice-5").click();
    await page.getByTestId("chip-Alice-1").click();
    await page.getByTestId("chip-Alice-1").click();
    await page.getByTestId("chip-Alice-1").click();
    await applyDraft(page);
    await expect(page.getByTestId("total-Alice")).toHaveText("8");

    // Penalty tap: 8 → 3, appended as an add event with delta -5.
    // (Apply closed the sheet — reopen for the penalty chip.)
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice--5").click();
    await applyDraft(page);
    await expect(page.getByTestId("total-Alice")).toHaveText("3");
    const events = await readEventsForGame(page, gameId);
    expect(events).toHaveLength(2); // composed +8, then the -5 penalty
    expect(events[1]).toMatchObject({ delta: -5, kind: "add" });

    // The surviving undo path is the commit toast's inline Undo (the
    // in-sheet button was removed in the round-2 refinements): it cancels
    // the player's latest event — the −5 penalty — restoring 8. The log
    // grows (append-only): the compensating +5 lands as an `undo` event.
    // (Clicked immediately: the toast lives 5s and GameScreen — with its
    // toast state — unmounts on history navigation.)
    await page.getByTestId("toast-undo").click();
    await expect(page.getByTestId("total-Alice")).toHaveText("8");
    const afterUndo = await readEventsForGame(page, gameId);
    expect(afterUndo).toHaveLength(3);
    expect(afterUndo[2]).toMatchObject({ delta: 5, kind: "undo" });

    // History renders all three: the +8 bundle, the signed −5 penalty, and
    // the compensating +5 undo.
    await page.getByTestId("history-button").click();
    await expect(page.getByTestId("history-view")).toBeVisible();
    await expect(page.getByTestId("event-delta-2")).toHaveText("-5");
    await expect(page.getByTestId("event-kind-2")).toHaveText("add");
    await expect(page.getByTestId("event-kind-3")).toHaveText("undo");
    await expect(page.getByTestId("event-delta-3")).toHaveText("+5");
  });

  test("-5 at total 3 clamps at the total: cue shown, −3 committed, total lands on 0 (D-28)", async ({
    page,
  }) => {
    await createPenaltyGame(page, "Clamped", ["Alice"], {
      allowNegative: false,
    });
    const gameId = new URL(page.url()).hash.slice("#/game/".length);

    await openPlayerCard(page, "Alice");
    // +1 ×3 → ONE composed draft (+3) → Apply → total 3 (D-29).
    for (let i = 0; i < 3; i++) {
      await page.getByTestId("chip-Alice-1").click();
    }
    await applyDraft(page);
    await expect(page.getByTestId("total-Alice")).toHaveText("3");

    // −5 would go below 0 (D-28 clamp semantics, shared by chips and dial):
    // the draft carries a CLAMPED −3 commit — Apply reads "Apply −3", the
    // standard clamp cue shows pre-submit, and committing lands the total
    // on 0. (The pre-D-28 behavior rejected the whole delta; the quick-pick
    // chips share applyDelta's gate, so they clamp too — intended.)
    // (Apply closed the sheet — reopen for the penalty chip.)
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice--5").click();
    const cue = page.getByTestId("clamp-cue");
    await expect(cue).toBeVisible();
    await expect(cue).toContainText("Alice only has 3");
    await expect(page.getByTestId("draft-apply")).toHaveText("Apply −3");
    await applyDraft(page);
    await expect(page.getByTestId("total-Alice")).toHaveText("0");

    // Exactly two events: the composed +3 and the clamped −3 (append-only
    // log intact).
    const events = await readEventsForGame(page, gameId);
    expect(events).toHaveLength(2);
    expect(events[1]).toMatchObject({ delta: -3, kind: "add" });
  });

  test("-5 at total 5 lands exactly on 0", async ({ page }) => {
    await createPenaltyGame(page, "Bullseye", ["Alice"]);
    const gameId = new URL(page.url()).hash.slice("#/game/".length);

    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await applyDraft(page);
    await expect(page.getByTestId("total-Alice")).toHaveText("5");

    // Apply closed the sheet — reopen for the penalty chip.
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice--5").click();
    await applyDraft(page);
    await expect(page.getByTestId("total-Alice")).toHaveText("0");
    const events = await readEventsForGame(page, gameId);
    expect(events).toHaveLength(2);
    expect(events[1]).toMatchObject({ delta: -5, kind: "add" });
  });
});
