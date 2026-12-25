import { expect, type Page } from "@playwright/test";

/** Open a player's adjustment card. Scoring controls (chips, undo, edit)
 * live inside the per-player sheet, so specs must open the card first. */
export async function openPlayerCard(page: Page, name: string): Promise<void> {
  await page.getByTestId(`player-row-${name}`).click();
  await expect(page.getByTestId("adjust-sheet")).toBeVisible();
}

/** Expand the More-options disclosure (D-28 flat sheet): Undo / Edit Score
 * live behind a collapsed-by-default "More options" row and are UNMOUNTED
 * while collapsed, so every spec that clicks a sheet correction must open
 * the disclosure first. Callers open a fresh sheet before calling (the row
 * is a toggle — calling it while expanded collapses it). */
export async function openMoreOptions(page: Page): Promise<void> {
  await page.getByTestId("more-options").click();
}

/** Close the adjustment card via its Done button (the scrim would otherwise
 * intercept taps on header/grid controls). */
export async function closePlayerCard(page: Page): Promise<void> {
  await page.getByTestId("sheet-done").click();
  await expect(page.getByTestId("adjust-sheet")).toHaveCount(0);
}

/** Add one draft player through the add-player sheet (game-config flow):
 * open via the dashed "+" card, fill the name, Add. Waits for the sheet to
 * fully unmount — the closing sheet must not intercept the next tap. */
export async function addPlayerViaSheet(
  page: Page,
  name: string,
): Promise<void> {
  await page.getByTestId("add-player-button").click();
  await expect(page.getByTestId("add-player-sheet")).toBeVisible();
  await page.getByTestId("sheet-player-name-input").fill(name);
  await page.getByTestId("sheet-add-button").click();
  await expect(page.getByTestId("add-player-sheet")).toHaveCount(0);
}

/** Open the game lifecycle sheet from the round chip (D-23 rounds). */
export async function openRoundSheet(page: Page): Promise<void> {
  await page.getByTestId("round-chip").click();
  await expect(page.getByTestId("round-sheet")).toBeVisible();
}

/** End the game through the lifecycle sheet: chip → "End game" →
 * "Confirm end" (the two-step confirm lives inside the sheet, D-23).
 * Waits for the sheet to unmount and the Finished tag to appear. */
export async function finishGameViaLifecycleSheet(
  page: Page,
): Promise<void> {
  await openRoundSheet(page);
  await page.getByTestId("end-game-button").click();
  await page.getByTestId("confirm-end-button").click();
  await expect(page.getByTestId("round-sheet")).toHaveCount(0);
  await expect(page.getByTestId("finished-tag")).toBeVisible();
}

/** Flip a stored game row's allow_negative directly in IndexedDB (D-26).
 * Test-side override for the clamp-path specs: games are born ALLOW by
 * default, so specs asserting the clamp-at-0 behavior flip the stored
 * snapshot and reload — the same raw-IDB pattern the specs use for legacy
 * seeds. (The creation-time toggle UI in NewGameScreen drives the same
 * stored field; this helper is the fast path for clamp-path specs.) */
export async function setGameAllowNegative(
  page: Page,
  gameId: string,
  allowNegative: boolean,
): Promise<void> {
  await page.evaluate(
    async ({ id, allow }: { id: string; allow: boolean }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open("jc-scoreboard");
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("games", "readwrite");
        const store = tx.objectStore("games");
        const getReq = store.get(id);
        getReq.onsuccess = () => {
          const row = getReq.result as Record<string, unknown> | undefined;
          if (row) {
            row.allow_negative = allow;
            store.put(row);
          }
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    { id: gameId, allow: allowNegative },
  );
}

/** Override a stored game row's quick_picks snapshot directly in IndexedDB
 * (same raw-IDB pattern as setGameAllowNegative). Test-side path for specs
 * that need a negative quick pick (e.g. −1): games are born with the
 * template's picks ([1,5,10] for Classic), so specs needing a −1 chip flip
 * the stored snapshot and reload. */
export async function setGameQuickPicks(
  page: Page,
  gameId: string,
  quickPicks: number[],
): Promise<void> {
  await page.evaluate(
    async ({ id, picks }: { id: string; picks: number[] }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open("jc-scoreboard");
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("games", "readwrite");
        const store = tx.objectStore("games");
        const getReq = store.get(id);
        getReq.onsuccess = () => {
          const row = getReq.result as Record<string, unknown> | undefined;
          if (row) {
            row.quick_picks = picks;
            store.put(row);
          }
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    { id: gameId, picks: quickPicks },
  );
}

/** Create a started game with the given players via the New Game page (#/new)
 * and land on its scoring screen. The template selection stays on the default
 * Classic preset: quick picks [1,5,10], leader rule "high" (game-templates
 * D-25 — preset values snapshot verbatim; no template_id is recorded).
 *
 * `opts.allowNegative: false` flips the just-created game's stored snapshot
 * to OFF (setGameAllowNegative + reload) so the scoring screen clamps at 0 —
 * clamp-coverage specs need the option off because new games are born ALLOW
 * (D-26). Omitted/true leaves the born-with-ALLOW default untouched.
 *
 * `opts.quickPicks` overrides the game's stored quick_picks snapshot
 * (setGameQuickPicks + reload) so specs can start a game whose chips include
 * a negative value (e.g. [-1, 1, 5, 10]). Omitted keeps the Classic default
 * [1,5,10] unchanged.
 *
 * `opts.startingScore` fills the New Game Template-card starting-score field
 * (starting-score): screen-level state, uniform across selection kinds — no
 * Custom switch needed. Omitted leaves the field at its "0" draft. */
export async function createStartedGame(
  page: Page,
  gameName: string,
  playerNames: string[],
  opts: {
    allowNegative?: boolean;
    startingScore?: number;
    quickPicks?: number[];
  } = {},
): Promise<void> {
  await page.goto("/");
  await page.getByTestId("new-game-button").click();
  await page.getByTestId("new-game-name-input").fill(gameName);
  if (opts.startingScore !== undefined) {
    await page
      .getByTestId("starting-score-input")
      .fill(String(opts.startingScore));
  }
  for (const name of playerNames) {
    await addPlayerViaSheet(page, name);
  }
  await page.getByTestId("start-game-button").click();
  if (opts.quickPicks !== undefined || opts.allowNegative === false) {
    await page.waitForURL(/#\/game\//);
    const gameId = new URL(page.url()).hash.slice("#/game/".length);
    if (opts.quickPicks !== undefined) {
      await setGameQuickPicks(page, gameId, opts.quickPicks);
    }
    if (opts.allowNegative === false) {
      await setGameAllowNegative(page, gameId, false);
    }
    await page.reload();
  }
}
