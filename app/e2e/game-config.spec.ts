// game-config (docs/features/game-config/PLAN.md): template seeding, the
// leader rule (incl. legacy games), crayon colors at add time, and the
// add-player sheet flow. See also new-game.spec.ts (form order, guards,
// atomic creation) and per-game-picks.spec.ts (pick persistence).
import { expect, test, type Page } from "@playwright/test";

import {
  addPlayerViaSheet,
  applyDraft,
  closePlayerCard,
  openPlayerCard,
} from "./helpers";

/** Read the raw games + players rows straight from IndexedDB. */
async function readRawGamesAndPlayers(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("jc-scoreboard");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const readAll = (store: string) =>
      new Promise<Record<string, unknown>[]>((resolve, reject) => {
        const req = db.transaction(store, "readonly").objectStore(store).getAll();
        req.onsuccess = () => resolve(req.result as Record<string, unknown>[]);
        req.onerror = () => reject(req.error);
      });
    const [games, players] = await Promise.all([readAll("games"), readAll("players")]);
    db.close();
    return { games, players };
  });
}

/** Seed a pre-game-config started game (no leader_rule, no player colors)
 * straight into IndexedDB. Returns the seeded game id. */
async function seedLegacyStartedGame(
  page: Page,
  name: string,
  playerNames: string[],
): Promise<string> {
  await page.goto("/"); // IDB access requires the app origin
  return page.evaluate(
    async ({ gameName, names }) => {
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
          // no leader_rule field — legacy row.
        });
        for (const playerName of names) {
          tx.objectStore("players").add({
            id: crypto.randomUUID(),
            game_id: gameId,
            name: playerName,
            // no color field — legacy player.
          });
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      return gameId;
    },
    { gameName: name, names: playerNames },
  );
}

/** Seed a started game with seeded score events whose totals are exactly the
 * given values. The seeded rows carry no allow_negative, so they resolve to
 * the ALLOW default (D-26) — all-non-positive totals stay reachable from
 * seeded data (same pattern as the legacy seed). Returns the seeded game id. */
async function seedGameWithTotals(
  page: Page,
  name: string,
  rule: "high" | "low",
  players: { name: string; total: number }[],
): Promise<string> {
  await page.goto("/"); // IDB access requires the app origin
  return page.evaluate(
    async ({ gameName, leaderRule, roster }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open("jc-scoreboard");
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const gameId = crypto.randomUUID();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(
          ["games", "players", "score_events"],
          "readwrite",
        );
        tx.objectStore("games").add({
          id: gameId,
          name: gameName,
          started: true,
          created_at: Date.now(),
          leader_rule: leaderRule,
        });
        roster.forEach(({ name: playerName, total }, index) => {
          const playerId = crypto.randomUUID();
          tx.objectStore("players").add({
            id: playerId,
            game_id: gameId,
            name: playerName,
          });
          tx.objectStore("score_events").add({
            id: crypto.randomUUID(),
            game_id: gameId,
            player_id: playerId,
            delta: total,
            kind: "add",
            seq: index + 1,
            ts: Date.now(),
          });
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      return gameId;
    },
    { gameName: name, leaderRule: rule, roster: players },
  );
}

/** Create a Custom game with the given leader rule via #/new: select the
 * Custom row in the template picker (game-templates §4), then set the leader
 * rule in the Custom viewing section. */
async function createCustomGame(
  page: Page,
  name: string,
  rule: "high" | "low" | "off",
  players: string[],
): Promise<void> {
  await page.goto("/");
  await page.getByTestId("new-game-button").click();
  await page.getByTestId("new-game-name-input").fill(name);
  await page.getByTestId("template-chooser-row").click();
  await expect(page.getByTestId("template-sheet")).toBeVisible();
  await page.getByTestId("template-row-custom").click();
  await expect(page.getByTestId("template-sheet")).toHaveCount(0);
  await page.getByTestId(`leader-rule-${rule}`).click();
  for (const player of players) {
    await addPlayerViaSheet(page, player);
  }
  await page.getByTestId("start-game-button").click();
  await expect(page.getByTestId("scoring-view")).toBeVisible();
}

/** Score one positive chip for a player through the adjustment card.
 * D-29: the chip feeds the draft; Apply commits it and closes the sheet. */
async function scoreChip(
  page: Page,
  name: string,
  chip: number,
): Promise<void> {
  await openPlayerCard(page, name);
  await page.getByTestId(`chip-${name}-${chip}`).click();
  await applyDraft(page);
}

test.describe("game-config: templates", () => {
  test("The Classic preset shows a read-only summary; Custom reveals the manual controls", async ({
    page,
  }) => {
    await page.goto("/#/new");

    // Classic preset (default): read-only summary of the template's OWN
    // values (verbatim, D-25). Mini chips are ALWAYS SIGNED like every
    // other score display (+ for positives; negatives carry their own −).
    await expect(page.getByTestId("template-view-preset")).toBeVisible();
    for (const [value, text] of [
      ["1", "+1"],
      ["5", "+5"],
      ["10", "+10"],
    ] as const) {
      const chip = page.getByTestId(`mini-chip-${value}`);
      await expect(chip).toBeVisible();
      await expect(chip).toHaveText(text);
    }
    await expect(page.getByTestId("template-view-preset")).toContainText(
      "Highest score",
    );
    await expect(
      page.getByRole("img", { name: "Leader star" }),
    ).toBeVisible();
    // No manual controls under a preset selection.
    await expect(page.getByTestId("custom-scoring")).toHaveCount(0);
    await expect(page.getByTestId("pick-toggle-1")).toHaveCount(0);
    await expect(page.getByTestId("leader-rule-control")).toHaveCount(0);

    // Custom (via the picker sheet) reveals them.
    await page.getByTestId("template-chooser-row").click();
    await expect(page.getByTestId("template-sheet")).toBeVisible();
    await page.getByTestId("template-row-custom").click();
    await expect(page.getByTestId("template-sheet")).toHaveCount(0);
    await expect(page.getByTestId("template-view-preset")).toHaveCount(0);
    await expect(page.getByTestId("custom-scoring")).toBeVisible();
    await expect(page.getByTestId("pick-toggle-1")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByTestId("leader-rule-high")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByTestId("leader-hint")).toHaveText(
      "Star badge marks the top scorer.",
    );
  });

  test("switching templates retains the Custom draft (picks + leader rule)", async ({
    page,
  }) => {
    await page.goto("/#/new");
    // Into Custom via the picker sheet.
    await page.getByTestId("template-chooser-row").click();
    await expect(page.getByTestId("template-sheet")).toBeVisible();
    await page.getByTestId("template-row-custom").click();
    await expect(page.getByTestId("template-sheet")).toHaveCount(0);
    await page.getByTestId("pick-toggle-10").click(); // draft: 10 off
    await page.getByTestId("leader-rule-low").click(); // draft: lowest wins

    // Switch to the Classic preset: its read-only view shows the template's
    // OWN values verbatim (draft retention — selection never rewrites the
    // draft, D-25).
    await page.getByTestId("template-chooser-row").click();
    await page.getByTestId("template-row-preset-0").click();
    await expect(page.getByTestId("template-sheet")).toHaveCount(0);
    await expect(page.getByTestId("template-view-preset")).toBeVisible();
    // Classic's own 10 — the draft's dropped 10 never touched it.
    await expect(page.getByTestId("mini-chip-10")).toBeVisible();

    // And the Custom drafts are still there on the way back.
    await page.getByTestId("template-chooser-row").click();
    await page.getByTestId("template-row-custom").click();
    await expect(page.getByTestId("pick-toggle-10")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(page.getByTestId("leader-rule-low")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByTestId("leader-hint")).toHaveText(
      "Star badge marks the bottom scorer.",
    );
  });

  test("Classic stores leader_rule high even when Lowest was chosen in Custom mode", async ({
    page,
  }) => {
    await page.goto("/#/new");
    await page.getByTestId("new-game-name-input").fill("Classic Wins");
    await page.getByTestId("template-chooser-row").click();
    await expect(page.getByTestId("template-sheet")).toBeVisible();
    await page.getByTestId("template-row-custom").click();
    await expect(page.getByTestId("template-sheet")).toHaveCount(0);
    await page.getByTestId("leader-rule-low").click();
    await page.getByTestId("template-chooser-row").click();
    await page.getByTestId("template-row-preset-0").click();
    await addPlayerViaSheet(page, "Alice");
    await page.getByTestId("start-game-button").click();
    await expect(page.getByTestId("scoring-view")).toBeVisible();

    const { games } = await readRawGamesAndPlayers(page);
    const row = games.find((g) => g.name === "Classic Wins")!;
    expect(row.leader_rule).toBe("high");
  });
});

test.describe("game-config: quick-pick add-row on #/new", () => {
  test("invalid and 0 values get a danger cue; duplicates are silent; -5 fills danger", async ({
    page,
  }) => {
    await page.goto("/#/new");
    await page.getByTestId("template-chooser-row").click();
    await expect(page.getByTestId("template-sheet")).toBeVisible();
    await page.getByTestId("template-row-custom").click();
    await expect(page.getByTestId("template-sheet")).toHaveCount(0);

    // Invalid → cue, nothing added.
    await page.getByTestId("pick-add-input").fill("abc");
    await page.getByTestId("pick-add-button").click();
    await expect(page.getByTestId("pick-error")).toBeVisible();
    await expect(page.getByTestId("pick-toggle-20")).toHaveCount(0);

    // "0" → rejected by parsePickValue, nothing added.
    await page.getByTestId("pick-add-input").fill("0");
    await page.getByTestId("pick-add-button").click();
    await expect(page.getByTestId("pick-error")).toBeVisible();
    await expect(page.getByTestId("pick-toggle-0")).toHaveCount(0);

    // Valid duplicate → silent no-op (no cue, no new chip).
    await page.getByTestId("pick-add-input").fill("1");
    await page.getByTestId("pick-add-button").click();
    await expect(page.getByTestId("pick-error")).toHaveCount(0);
    await expect(page.getByTestId("pick-toggle-1")).toHaveCount(1);

    // "-5" → danger-filled selected chip.
    await page.getByTestId("pick-add-input").fill("-5");
    await page.getByTestId("pick-add-button").click();
    const neg = page.getByTestId("pick-toggle--5");
    await expect(neg).toBeVisible();
    await expect(neg).toHaveAttribute("aria-pressed", "true");
    await expect(neg).toHaveClass(/danger-filled/);
  });

  test("re-adding an unchecked option keeps the Add button enabled (no cap)", async ({
    page,
  }) => {
    await page.goto("/#/new");
    await page.getByTestId("template-chooser-row").click();
    await expect(page.getByTestId("template-sheet")).toBeVisible();
    await page.getByTestId("template-row-custom").click();
    await expect(page.getByTestId("template-sheet")).toHaveCount(0);

    const input = page.getByTestId("pick-add-input");
    const add = page.getByTestId("pick-add-button");

    // Defaults [1, 5, 10] are selected; add a 4th value.
    await input.fill("20");
    await add.click();
    await expect(page.getByTestId("pick-toggle-20")).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // Uncheck +5 → 3 picks.
    await page.getByTestId("pick-toggle-5").click();
    await expect(page.getByTestId("pick-toggle-5")).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    // Re-add 5 through the free-form input: it re-selects, and the Add
    // button stays enabled (regression: the old 4-pick cap silently
    // disabled Add after re-adding — the approved 04 design has no cap).
    await input.fill("5");
    await add.click();
    await expect(page.getByTestId("pick-toggle-5")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(add).toBeEnabled();

    // No cap: a 5th pick works too.
    await input.fill("30");
    await add.click();
    await expect(page.getByTestId("pick-toggle-30")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(add).toBeEnabled();
  });
});

test.describe("game-config: add-player sheet", () => {
  test("opens from the + card; scrim click, Cancel and Escape all close it", async ({
    page,
  }) => {
    await page.goto("/#/new");
    await expect(page.getByTestId("add-player-card")).toBeVisible();

    // Open via the "+" card.
    await page.getByTestId("add-player-button").click();
    const sheet = page.getByTestId("add-player-sheet");
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveAttribute("role", "dialog");
    await expect(sheet).toHaveAttribute("aria-modal", "true");
    await expect(page.getByTestId("swatch-picker")).toBeVisible();

    // Escape closes.
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);

    // Scrim click closes.
    await page.getByTestId("add-player-button").click();
    await expect(sheet).toBeVisible();
    await page
      .getByTestId("add-player-scrim")
      .click({ position: { x: 20, y: 20 } });
    await expect(sheet).toHaveCount(0);

    // Cancel closes.
    await page.getByTestId("add-player-button").click();
    await expect(sheet).toBeVisible();
    await page.getByTestId("sheet-cancel-button").click();
    await expect(sheet).toHaveCount(0);
  });

  test("reopening within the close-unmount window slides the sheet back in", async ({
    page,
  }) => {
    await page.goto("/#/new");
    const sheet = page.getByTestId("add-player-sheet");

    // Open, close, then reopen BEFORE the 260ms unmount grace elapses: the
    // sheet is still mounted, so a mount-keyed slide-in never re-runs — the
    // reopen used to park the sheet off-screen until a page reload.
    await page.getByTestId("add-player-button").click();
    await expect(sheet).toHaveClass(/open/);
    await page.getByTestId("sheet-cancel-button").click();
    await page.getByTestId("add-player-button").click();
    await expect(sheet).toHaveClass(/open/);
    // D-18 keyboard-first focus survives the race reopen.
    await expect(page.getByTestId("sheet-player-name-input")).toBeFocused();

    // The reopened sheet is fully usable: add a player, and a second
    // close/reopen cycle after a FULL unmount still opens.
    await page.getByTestId("sheet-player-name-input").fill("Alice");
    await page.getByTestId("sheet-add-button").click();
    await expect(page.getByTestId("player-item-Alice")).toBeVisible();
    await expect(sheet).toHaveCount(0);
    await page.getByTestId("add-player-button").click();
    await expect(sheet).toHaveClass(/open/);
  });

  test("an empty name adds nothing; added players land above the + card", async ({
    page,
  }) => {
    await page.goto("/#/new");
    await page.getByTestId("new-game-name-input").fill("Sheet Order");

    // Empty name: Add is a no-op, the sheet stays open.
    await page.getByTestId("add-player-button").click();
    await page.getByTestId("sheet-add-button").click();
    await expect(page.getByTestId("add-player-sheet")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("add-player-sheet")).toHaveCount(0);

    // Two players, added in order.
    await addPlayerViaSheet(page, "Alice");
    await addPlayerViaSheet(page, "Bob");

    // Top-to-bottom: Alice, then Bob, then the "+" card (they land above it).
    const y = async (testid: string) => {
      const box = (await page.getByTestId(testid).boundingBox())!;
      return box.y;
    };
    const aliceY = await y("player-item-Alice");
    const bobY = await y("player-item-Bob");
    const addY = await y("add-player-card");
    expect(aliceY).toBeLessThan(bobY);
    expect(bobY).toBeLessThan(addY);
  });
});

test.describe("game-config: crayon colors", () => {
  test("the swatch picker defaults to the first unused color; repeats allowed", async ({
    page,
  }) => {
    await page.goto("/#/new");

    // Empty roster → red is the first unused color.
    await page.getByTestId("add-player-button").click();
    await expect(page.getByTestId("swatch-red")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByTestId("swatch-blue")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await page.getByTestId("sheet-player-name-input").fill("Alice");
    await page.getByTestId("sheet-add-button").click();
    await expect(page.getByTestId("add-player-sheet")).toHaveCount(0);

    // Red used → blue is now the default.
    await page.getByTestId("add-player-button").click();
    await expect(page.getByTestId("swatch-blue")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // Choose green explicitly for Bob.
    await page.getByTestId("swatch-green").click();
    await expect(page.getByTestId("swatch-green")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByTestId("sheet-player-name-input").fill("Bob");
    await page.getByTestId("sheet-add-button").click();
    await expect(page.getByTestId("add-player-sheet")).toHaveCount(0);

    // The pre-game roster shows each draft player's color avatar.
    await expect(
      page.getByTestId("player-item-Alice").locator(".roster-row"),
    ).toHaveClass(/c-red/);
    await expect(
      page.getByTestId("player-item-Bob").locator(".roster-row"),
    ).toHaveClass(/c-green/);

    // Red + green used → blue is still the first unused.
    await page.getByTestId("add-player-button").click();
    await expect(page.getByTestId("swatch-blue")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByTestId("sheet-player-name-input").fill("Cara");
    await page.getByTestId("sheet-add-button").click();
    await expect(page.getByTestId("add-player-sheet")).toHaveCount(0);

    // Red/blue/green used → purple is the first unused.
    await page.getByTestId("add-player-button").click();
    await expect(page.getByTestId("swatch-purple")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByTestId("sheet-player-name-input").fill("Dev");
    await page.getByTestId("sheet-add-button").click();
    await expect(page.getByTestId("add-player-sheet")).toHaveCount(0);

    // All four used → repeats allowed: the picker falls back to red.
    await page.getByTestId("add-player-button").click();
    await expect(page.getByTestId("swatch-red")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("colors are stored per player and used by GameScreen; legacy players index-cycle", async ({
    page,
  }) => {
    // Create via the UI: Alice keeps the default red, Bob gets green.
    await page.goto("/#/new");
    await page.getByTestId("new-game-name-input").fill("Color Night");
    await addPlayerViaSheet(page, "Alice");
    await page.getByTestId("add-player-button").click();
    await page.getByTestId("swatch-green").click();
    await page.getByTestId("sheet-player-name-input").fill("Bob");
    await page.getByTestId("sheet-add-button").click();
    await expect(page.getByTestId("add-player-sheet")).toHaveCount(0);
    await page.getByTestId("start-game-button").click();
    await expect(page.getByTestId("scoring-view")).toBeVisible();

    // Stored per player in IndexedDB.
    const { games, players } = await readRawGamesAndPlayers(page);
    const row = games.find((g) => g.name === "Color Night")!;
    const byName = Object.fromEntries(
      players
        .filter((p) => p.game_id === row.id)
        .map((p) => [p.name, p.color]),
    );
    expect(byName).toEqual({ Alice: "red", Bob: "green" });

    // GameScreen uses the stored colors.
    await expect(page.getByTestId("player-row-Alice")).toHaveClass(/c-red/);
    await expect(page.getByTestId("player-row-Bob")).toHaveClass(/c-green/);

    // Legacy players (no color) fall back to index-cycling: sorted by name,
    // Ada is index 0 → red, Zoe index 1 → blue.
    const legacyId = await seedLegacyStartedGame(page, "Legacy Colors", [
      "Zoe",
      "Ada",
    ]);
    await page.goto(`/#/game/${legacyId}`);
    await expect(page.getByTestId("scoring-view")).toBeVisible();
    await expect(page.getByTestId("player-row-Ada")).toHaveClass(/c-red/);
    await expect(page.getByTestId("player-row-Zoe")).toHaveClass(/c-blue/);
  });
});

test.describe("game-config: leader rule", () => {
  test("low marks the bottom scorer and ties mark every tied player", async ({
    page,
  }) => {
    await createCustomGame(page, "Lowest Wins", "low", [
      "Alice",
      "Bob",
      "Cara",
    ]);

    // Alice scores; Bob and Cara are tied at the bottom (0).
    await scoreChip(page, "Alice", 5);

    // Two star badges — the tied bottom players — and none on Alice.
    await expect(page.getByTestId("star-badge")).toHaveCount(2);
    await expect(
      page.getByTestId("player-row-Bob").getByTestId("star-badge"),
    ).toHaveCount(1);
    await expect(
      page.getByTestId("player-row-Cara").getByTestId("star-badge"),
    ).toHaveCount(1);
    await expect(
      page.getByTestId("player-row-Alice").getByTestId("star-badge"),
    ).toHaveCount(0);

    // The sheet's "Leader!" tag follows the same rule.
    await openPlayerCard(page, "Bob");
    await expect(page.getByTestId("adjust-sheet")).toContainText("Leader!");
    await closePlayerCard(page);
    await openPlayerCard(page, "Alice");
    await expect(page.getByTestId("adjust-sheet")).not.toContainText(
      "Leader!",
    );
    await closePlayerCard(page);

    // Stored at creation.
    const { games } = await readRawGamesAndPlayers(page);
    expect(games.find((g) => g.name === "Lowest Wins")!.leader_rule).toBe(
      "low",
    );
  });

  test("low marks the bottom scorer even when every total is ≤ 0", async ({
    page,
  }) => {
    // An all-non-positive game exists as seeded data here (same pattern as
    // the legacy seeds); the seeded rows resolve to the ALLOW default (D-26).
    const gameId = await seedGameWithTotals(page, "Negative Night", "low", [
      { name: "Alice", total: -1 },
      { name: "Bob", total: -5 },
    ]);
    await page.goto(`/#/game/${gameId}`);
    await expect(page.getByTestId("scoring-view")).toBeVisible();

    // Someone has scored on the low side → the bottom scorer IS marked (the
    // old maxTotal > 0 guard suppressed the mark when every total ≤ 0).
    await expect(
      page.getByTestId("player-row-Bob").getByTestId("star-badge"),
    ).toHaveCount(1);
    await expect(
      page.getByTestId("player-row-Alice").getByTestId("star-badge"),
    ).toHaveCount(0);
  });

  test("a fresh 0-0 game marks nobody and the high rule stays guarded", async ({
    page,
  }) => {
    // Fresh low game: nobody has scored → no mark.
    await createCustomGame(page, "Fresh Low", "low", ["Alice", "Bob"]);
    await expect(page.getByTestId("star-badge")).toHaveCount(0);

    // High rule with all-non-positive totals: unchanged — still no mark.
    const gameId = await seedGameWithTotals(page, "Negative High", "high", [
      { name: "Alice", total: -1 },
      { name: "Bob", total: -5 },
    ]);
    await page.goto(`/#/game/${gameId}`);
    await expect(page.getByTestId("scoring-view")).toBeVisible();
    await expect(page.getByTestId("star-badge")).toHaveCount(0);
  });

  test("off hides every leader mark", async ({ page }) => {
    await createCustomGame(page, "No Marks", "off", ["Alice", "Bob"]);
    await scoreChip(page, "Alice", 10);

    // No star badges anywhere, even though Alice leads on points.
    await expect(page.getByTestId("star-badge")).toHaveCount(0);
    await openPlayerCard(page, "Alice");
    await expect(page.getByTestId("adjust-sheet")).not.toContainText(
      "Leader!",
    );
    await closePlayerCard(page);

    const { games } = await readRawGamesAndPlayers(page);
    expect(games.find((g) => g.name === "No Marks")!.leader_rule).toBe("off");
  });

  test("a legacy game without leader_rule behaves as highest", async ({
    page,
  }) => {
    const gameId = await seedLegacyStartedGame(page, "Legacy Rule", [
      "Alice",
      "Bob",
    ]);
    await page.goto(`/#/game/${gameId}`);
    await expect(page.getByTestId("scoring-view")).toBeVisible();

    // Top scorer gets the mark (today's rule), lowest does not.
    await scoreChip(page, "Alice", 5);
    await scoreChip(page, "Bob", 1);
    await expect(
      page.getByTestId("player-row-Alice").getByTestId("star-badge"),
    ).toHaveCount(1);
    await expect(
      page.getByTestId("player-row-Bob").getByTestId("star-badge"),
    ).toHaveCount(0);
    await openPlayerCard(page, "Alice");
    await expect(page.getByTestId("adjust-sheet")).toContainText("Leader!");
    await closePlayerCard(page);
  });
});