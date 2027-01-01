// Configurable starting score (docs/features/starting-score/PLAN.md): the
// per-game field seeds from the template default, the created game snapshots
// it, and every displayed total is ABSOLUTE (start + replay-derived). The
// leader star waits for an actual score change (locked D-a — the gate reads
// replay-derived, pre-offset totals). Negative starts are allowed everywhere
// (locked D-b) — including the accepted freeze under "Clamped at 0". Legacy
// rows (no field) resolve to 0; the value is fixed at creation (snapshot
// invariant). NOTE: the "accepted freeze" for negative starts in a
// clamp-at-0 game is superseded by D-28 (clamp-at-total commits) — see the
// negative-start test below.
import { expect, test, type Page } from "@playwright/test";

import {
  addPlayerViaSheet,
  applyDraft,
  closePlayerCard,
  createStartedGame,
  openMoreOptions,
  openPlayerCard,
} from "./helpers";

/** Read the raw score_events rows for one game straight from IndexedDB,
 * sorted by seq (per-game-picks pattern) — proves what was appended. */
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

/** Read one raw games row by id (raw-IDB read for the persistence +
 * snapshot-invariant assertions; templates.spec.ts pattern). */
async function readGameRow(
  page: Page,
  gameId: string,
): Promise<Record<string, unknown> | undefined> {
  return page.evaluate(async (gid: string) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("jc-scoreboard");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const row = await new Promise<Record<string, unknown> | undefined>(
      (resolve, reject) => {
        const req = db
          .transaction("games", "readonly")
          .objectStore("games")
          .get(gid);
        req.onsuccess = () =>
          resolve(req.result as Record<string, unknown> | undefined);
        req.onerror = () => reject(req.error);
      },
    );
    db.close();
    return row;
  }, gameId);
}

/** Read one raw templates row by name (starting-score persistence). */
async function readTemplateRow(
  page: Page,
  name: string,
): Promise<Record<string, unknown> | undefined> {
  return page.evaluate(async (templateName: string) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("jc-scoreboard");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const rows = await new Promise<Record<string, unknown>[]>(
      (resolve, reject) => {
        const req = db
          .transaction("templates", "readonly")
          .objectStore("templates")
          .getAll();
        req.onsuccess = () => resolve(req.result as Record<string, unknown>[]);
        req.onerror = () => reject(req.error);
      },
    );
    db.close();
    return rows.find((r) => r.name === templateName);
  }, name);
}

/** Create a user template through the editor sheet (#/templates) with a
 * starting score. Assumes a fresh library (one user row afterwards). */
async function createTemplateWithStartingScore(
  page: Page,
  name: string,
  startingScore: string,
): Promise<void> {
  await page.goto("/#/templates");
  await page.getByTestId("new-template-button").click();
  await expect(page.getByTestId("template-editor-sheet")).toBeVisible();
  await page.getByTestId("template-editor-name-input").fill(name);
  await page
    .getByTestId("template-editor-starting-score-input")
    .fill(startingScore);
  await page.getByTestId("template-editor-save").click();
  await expect(page.getByTestId("template-editor-sheet")).toHaveCount(0);
}

/** Seed a legacy started game row WITHOUT starting_score (plus one player),
 * straight into IndexedDB — the seedLegacyGame pattern of
 * per-game-picks.spec.ts. Returns the seeded game id. */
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
        // no starting_score field — legacy row (resolves to 0).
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

test.describe("starting score", () => {
  test("a game created with starting score 20 shows 20 from the first render; chips, free-form edit, and History all run on absolute totals", async ({
    page,
  }) => {
    await createStartedGame(page, "Head Start", ["Alice"], {
      startingScore: 20,
    });
    await expect(page.getByTestId("scoring-view")).toBeVisible();
    // The game screen displays N from the FIRST render — no synthetic
    // timeline entry, no flash of 0.
    await expect(page.getByTestId("total-Alice")).toHaveText("20");

    // Normal +/- scoring is unchanged against the absolute total: 20 + 5.
    // D-29: the chip feeds the draft; Apply commits it.
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await applyDraft(page);
    await expect(page.getByTestId("total-Alice")).toHaveText("25");

    // Free-form edit to 30 lands as a `correct` diff against the ABSOLUTE
    // total (30 − 25 = +5), not against the derived-only total. Corrections
    // live behind the More-options disclosure (D-28) — reopen the sheet
    // (Apply closed it) and open the disclosure first.
    await openPlayerCard(page, "Alice");
    await openMoreOptions(page);
    await page.getByTestId("edit-Alice").click();
    await page.getByTestId("edit-input-Alice").fill("30");
    await page.getByTestId("save-edit-Alice").click();
    await expect(page.getByTestId("total-Alice")).toHaveText("30");

    const gameId = new URL(page.url()).hash.slice("#/game/".length);
    const events = await readEventsForGame(page, gameId);
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({ delta: 5, kind: "add" });
    expect(events[1]).toMatchObject({ delta: 5, kind: "correct" });

    // History shows the SAME absolute totals (start + totalAfter).
    await closePlayerCard(page);
    await page.getByTestId("history-button").click();
    await expect(page.getByTestId("history-view")).toBeVisible();
    await expect(page.getByTestId("event-item-2")).toContainText("total 30");
    await expect(page.getByTestId("event-item-1")).toContainText("total 25");
  });

  test("template default seeds the per-game field; an override sticks across switches with a 'Template default: N' hint", async ({
    page,
  }) => {
    await createTemplateWithStartingScore(page, "Handicap Night", "15");
    expect((await readTemplateRow(page, "Handicap Night"))?.starting_score).toBe(
      15,
    );

    await page.goto("/#/new");
    // Selecting the template seeds the field from its default (untouched).
    await page.getByTestId("template-chooser-row").click();
    await page.locator("[data-template-name='Handicap Night']").click();
    await expect(page.getByTestId("template-sheet")).toHaveCount(0);
    await expect(page.getByTestId("starting-score-input")).toHaveValue("15");

    // Untouched selection re-seeds: Cornhole (no default) → 0 …
    await page.getByTestId("template-chooser-row").click();
    await page.locator("[data-template-name='Cornhole']").click();
    await expect(page.getByTestId("starting-score-input")).toHaveValue("0");
    // … and back to Handicap Night → 15 again.
    await page.getByTestId("template-chooser-row").click();
    await page.locator("[data-template-name='Handicap Night']").click();
    await expect(page.getByTestId("starting-score-input")).toHaveValue("15");

    // A typed override STICKS across template switches; the quiet hint
    // names the selected row's default while the values differ.
    await page.getByTestId("starting-score-input").fill("30");
    await page.getByTestId("template-chooser-row").click();
    await page.locator("[data-template-name='Basketball']").click();
    await expect(page.getByTestId("starting-score-input")).toHaveValue("30");
    await expect(page.getByTestId("starting-score-default-hint")).toHaveText(
      "Template default: 0",
    );
    await page.getByTestId("template-chooser-row").click();
    await page.locator("[data-template-name='Handicap Night']").click();
    await expect(page.getByTestId("starting-score-input")).toHaveValue("30");
    await expect(page.getByTestId("starting-score-default-hint")).toHaveText(
      "Template default: 15",
    );

    // The override snapshots onto the created game.
    await page.getByTestId("new-game-name-input").fill("Override Game");
    await addPlayerViaSheet(page, "Bob");
    await page.getByTestId("start-game-button").click();
    await expect(page.getByTestId("scoring-view")).toBeVisible();
    await expect(page.getByTestId("total-Bob")).toHaveText("30");
    const gameId = new URL(page.url()).hash.slice("#/game/".length);
    expect((await readGameRow(page, gameId))?.starting_score).toBe(30);
  });

  test("leader star (locked D-a): with start 20 nobody is marked until an actual score change", async ({
    page,
  }) => {
    await createStartedGame(page, "Star Gate", ["Alice", "Bob"], {
      startingScore: 20,
    });
    // The BLOCKER case: a non-zero start must NOT trigger the star — the
    // gate reads replay-derived (pre-offset) totals, all zero here.
    await expect(page.getByTestId("star-badge")).toHaveCount(0);
    await openPlayerCard(page, "Alice");
    await expect(page.getByTestId("adjust-sheet")).not.toContainText(
      "Leader!",
    );
    await closePlayerCard(page);

    // After the first chip + Apply, the star (and the sheet tag) appear on
    // the scoring player.
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await applyDraft(page);
    await expect(page.getByTestId("star-badge")).toHaveCount(1);
    await expect(
      page.getByTestId("player-row-Alice").getByTestId("star-badge"),
    ).toHaveCount(1);
    await expect(
      page.getByTestId("player-row-Bob").getByTestId("star-badge"),
    ).toHaveCount(0);
    await openPlayerCard(page, "Alice");
    await expect(page.getByTestId("adjust-sheet")).toContainText("Leader!");
    await closePlayerCard(page);
    await openPlayerCard(page, "Bob");
    await expect(page.getByTestId("adjust-sheet")).not.toContainText(
      "Leader!",
    );
    await closePlayerCard(page);
  });

  test("editor validation (S2): non-integer rejected with the cue and nothing written; integers (incl. negative) save", async ({
    page,
  }) => {
    await page.goto("/#/templates");
    await page.getByTestId("new-template-button").click();
    await expect(page.getByTestId("template-editor-sheet")).toBeVisible();
    await page.getByTestId("template-editor-name-input").fill("Fractional");

    // Non-integer: fail-fast cue, NOTHING written (the row never exists).
    await page
      .getByTestId("template-editor-starting-score-input")
      .fill("2.5");
    await page.getByTestId("template-editor-save").click();
    await expect(page.getByTestId("template-editor-error")).toBeVisible();
    await expect(page.getByTestId("template-editor-sheet")).toBeVisible();
    expect(await readTemplateRow(page, "Fractional")).toBeUndefined();

    // A valid negative integer (D-b: negatives allowed everywhere) saves.
    await page
      .getByTestId("template-editor-starting-score-input")
      .fill("-5");
    await page.getByTestId("template-editor-save").click();
    await expect(page.getByTestId("template-editor-sheet")).toHaveCount(0);
    expect((await readTemplateRow(page, "Fractional"))?.starting_score).toBe(
      -5,
    );
  });

  test("negative start (D-b): allowed in a clamp-at-0 game (D-28 clamp-at-total supersede the old freeze); an allow-negatives game scores freely", async ({
    page,
  }) => {
    // Clamp-at-0 game (Custom + "Clamped at 0"): a −5 start is creatable
    // with no cue and displays from the first render.
    await page.goto("/#/new");
    await page.getByTestId("new-game-name-input").fill("Frozen");
    await page.getByTestId("template-chooser-row").click();
    await page.getByTestId("template-row-custom").click();
    await expect(page.getByTestId("template-sheet")).toHaveCount(0);
    await page.getByTestId("allow-negative-clamped").click();
    await page.getByTestId("starting-score-input").fill("-5");
    await addPlayerViaSheet(page, "Alice");
    await page.getByTestId("start-game-button").click();
    await expect(page.getByTestId("scoring-view")).toBeVisible();
    await expect(page.getByTestId("total-Alice")).toHaveText("-5");
    await expect(page.getByTestId("starting-score-error")).toHaveCount(0);

    // D-28 supersedes the old "accepted freeze" (starting-score PLAN Known
    // limitations): a draft that would land below 0 now CLAMPS at the
    // player's total — +1 from −5 carries a clamped +5 commit (Apply label
    // "Apply +5"), the standard cue shows, and the total lands on 0.
    // Scoring then continues normally from 0 (no frozen window left).
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-1").click();
    await expect(page.getByTestId("clamp-cue")).toBeVisible();
    await expect(page.getByTestId("clamp-cue")).toContainText(
      "Alice only has -5",
    );
    await expect(page.getByTestId("draft-apply")).toHaveText("Apply +5");
    await applyDraft(page);
    await expect(page.getByTestId("total-Alice")).toHaveText("0");

    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await expect(page.getByTestId("clamp-cue")).toHaveCount(0);
    await applyDraft(page);
    await expect(page.getByTestId("total-Alice")).toHaveText("5");

    // Allow-negatives game (born ALLOW, D-26): scores freely from −5.
    await createStartedGame(page, "Deficit", ["Cara"], {
      startingScore: -5,
    });
    await expect(page.getByTestId("total-Cara")).toHaveText("-5");
    await openPlayerCard(page, "Cara");
    await page.getByTestId("chip-Cara-1").click();
    await applyDraft(page);
    await expect(page.getByTestId("total-Cara")).toHaveText("-4");
  });

  test("a legacy game without the field resolves to 0 — behavior identical to today", async ({
    page,
  }) => {
    await page.goto("/"); // IDB access requires the app origin
    const gameId = await seedLegacyGame(page, "Legacy Start");
    await page.goto(`/#/game/${gameId}`);
    await expect(page.getByTestId("scoring-view")).toBeVisible();

    // No field → 0: the first render shows 0, and normal scoring is
    // unchanged (effectiveStartingScore fallback, no migration).
    await expect(page.getByTestId("total-Alice")).toHaveText("0");
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await applyDraft(page);
    await expect(page.getByTestId("total-Alice")).toHaveText("5");
  });

  test("snapshot invariant: editing or deleting the source template never changes a created game's starting score", async ({
    page,
  }) => {
    await createTemplateWithStartingScore(page, "Snap Start", "12");

    // Start a game FROM the template: the default seeds the field and the
    // creation snapshots it onto the game row.
    await page.goto("/#/new");
    await page.getByTestId("template-chooser-row").click();
    await page.locator("[data-template-name='Snap Start']").click();
    await expect(page.getByTestId("template-sheet")).toHaveCount(0);
    await expect(page.getByTestId("starting-score-input")).toHaveValue("12");
    await page.getByTestId("new-game-name-input").fill("Snap Game");
    await addPlayerViaSheet(page, "Alice");
    await page.getByTestId("start-game-button").click();
    await expect(page.getByTestId("scoring-view")).toBeVisible();
    const gameId = new URL(page.url()).hash.slice("#/game/".length);
    expect((await readGameRow(page, gameId))?.starting_score).toBe(12);
    await expect(page.getByTestId("total-Alice")).toHaveText("12");

    // Edit the template's starting score: the game is untouched.
    await page.goto("/#/templates");
    await page
      .locator(".mgmt-row")
      .filter({ hasText: "Snap Start" })
      .getByRole("button", { name: "Edit" })
      .click();
    await page
      .getByTestId("template-editor-starting-score-input")
      .fill("99");
    await page.getByTestId("template-editor-save").click();
    await expect(page.getByTestId("template-editor-sheet")).toHaveCount(0);

    await page.goto(`/#/game/${gameId}`);
    await expect(page.getByTestId("total-Alice")).toHaveText("12");

    // Delete the template: the game STILL keeps its snapshot.
    await page.goto("/#/templates");
    await page
      .locator(".mgmt-row")
      .filter({ hasText: "Snap Start" })
      .getByRole("button", { name: "Delete" })
      .click();
    await page.getByTestId("delete-confirm-button").click();
    await expect(page.getByTestId("delete-overlay")).toHaveCount(0);

    await page.goto(`/#/game/${gameId}`);
    await expect(page.getByTestId("total-Alice")).toHaveText("12");
  });

  test("Start with a non-integer starting score fails fast: cue shown, nothing created", async ({
    page,
  }) => {
    await page.goto("/#/new");
    await page.getByTestId("new-game-name-input").fill("Bad Start");
    await page.getByTestId("starting-score-input").fill("2.5");
    await addPlayerViaSheet(page, "Alice");
    await page.getByTestId("start-game-button").click();

    // Fail-fast: inline cue under the field, still on the New Game page —
    // no game row is created (integer rule, D-b).
    await expect(page.getByTestId("starting-score-error")).toBeVisible();
    await expect(page.getByTestId("scoring-view")).toHaveCount(0);

    // Editing the field clears the cue; a valid integer starts normally.
    await page.getByTestId("starting-score-input").fill("10");
    await expect(page.getByTestId("starting-score-error")).toHaveCount(0);
    await page.getByTestId("start-game-button").click();
    await expect(page.getByTestId("scoring-view")).toBeVisible();
    await expect(page.getByTestId("total-Alice")).toHaveText("10");
  });
});