import { expect, type Page } from "@playwright/test";

/** Open a player's adjustment card. Scoring controls (chips, revolve dial)
 * live inside the per-player sheet, so specs must open the card first. */
export async function openPlayerCard(page: Page, name: string): Promise<void> {
  await page.getByTestId(`player-row-${name}`).click();
  await expect(page.getByTestId("adjust-sheet")).toBeVisible();
}

/** Close the adjustment card via its Cancel button (the scrim would
 * otherwise intercept taps on header/grid controls). Cancel takes the same
 * closeSheet discard path: the draft is dropped, nothing is appended. */
export async function closePlayerCard(page: Page): Promise<void> {
  await page.getByTestId("sheet-cancel").click();
  await expect(page.getByTestId("adjust-sheet")).toHaveCount(0);
}

/** Seed a non-`add` score event straight into a game's log (raw-IDB
 * pattern). The free-form edit UI that produced `correct` events and the
 * in-sheet Undo button were removed in the round-2 refinements; this keeps
 * their LEGACY rendering paths (history kind/delta, the cross-round note,
 * absolute-total replay) covered without the removed UI. The event is
 * appended with the next seq and a current timestamp; the player is
 * resolved by name. Returns the seeded seq. */
export async function seedLegacyEvent(
  page: Page,
  gameId: string,
  opts: {
    playerName: string;
    kind: "add" | "undo" | "correct";
    delta: number;
    round?: number;
  },
): Promise<number> {
  return page.evaluate(
    async ({
      gid,
      playerName,
      kind,
      delta,
      round,
    }: {
      gid: string;
      playerName: string;
      kind: "add" | "undo" | "correct";
      delta: number;
      round: number;
    }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open("jc-scoreboard");
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const players = await new Promise<Record<string, unknown>[]>(
        (resolve, reject) => {
          const req = db
            .transaction("players", "readonly")
            .objectStore("players")
            .getAll();
          req.onsuccess = () =>
            resolve(req.result as Record<string, unknown>[]);
          req.onerror = () => reject(req.error);
        },
      );
      const player = players.find(
        (p) => p.game_id === gid && p.name === playerName,
      );
      if (!player) throw new Error(`no player ${playerName} in game ${gid}`);
      const events = await new Promise<Record<string, unknown>[]>(
        (resolve, reject) => {
          const req = db
            .transaction("score_events", "readonly")
            .objectStore("score_events")
            .getAll();
          req.onsuccess = () =>
            resolve(req.result as Record<string, unknown>[]);
          req.onerror = () => reject(req.error);
        },
      );
      const seq =
        events.reduce((max, e) => Math.max(max, (e.seq as number) ?? 0), 0) +
        1;
      const ev = {
        id: crypto.randomUUID(),
        game_id: gid,
        player_id: player.id,
        delta,
        kind,
        round,
        seq,
        ts: Date.now(),
      };
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("score_events", "readwrite");
        tx.objectStore("score_events").put(ev);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      return seq;
    },
    {
      gid: gameId,
      playerName: opts.playerName,
      kind: opts.kind,
      delta: opts.delta,
      round: opts.round ?? 1,
    },
  );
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

/** Commit the composed draft (D-29): click Apply and wait for the sheet to
 * close + the commit toast to raise. Every scoring path (chips, revolve
 * dial) feeds the draft; this is the only thing that appends an
 * event. Specs that need the sheet to STAY open (clamp-cue assertions, the
 * zero-clamp edge) assert before calling this. */
export async function applyDraft(page: Page): Promise<void> {
  await page.getByTestId("draft-apply").click();
  await expect(page.getByTestId("adjust-sheet")).toHaveCount(0);
  await expect(page.getByTestId("toast")).toBeVisible();
}

/** Spin the revolve dial by `points` (D-29: 1 point = 18°, clockwise
 * positive = add, counterclockwise = subtract — relative drag, PER_TURN 20).
 * The drag is simulated with real pointer events in small angular steps so
 * the component's float accumulator picks up every move (a single jump would
 * cross the ±180° wrap and lose the delta). The offset math derives from the
 * rendered box, so the test is resolution/scale-independent.
 *
 * The pointer sequence goes through page.mouse (NOT locator.click): right
 * after the sheet opens, the slide-in transition is still running — the
 * locator click waits for stability, but a multi-step drag needs a stable
 * box up front, so we wait for the box to SETTLE (mid-transform a top-
 * docked sheet can sit the dial above the viewport), then drag from the
 * computed centre/radius. */
export async function spinDial(page: Page, points: number): Promise<void> {
  const dial = page.locator("svg.dial");
  await expect(dial).toBeVisible();
  let prev: { x: number; y: number } | null = null;
  let settled = false;
  for (let i = 0; i < 30; i++) {
    const b = await dial.boundingBox();
    if (!b) throw new Error("dial not found");
    if (
      prev &&
      Math.abs(b.x - prev.x) < 0.5 &&
      Math.abs(b.y - prev.y) < 0.5
    ) {
      settled = true;
      break;
    }
    prev = b;
    await page.waitForTimeout(50);
  }
  if (!settled) {
    throw new Error(
      "dial bounding box never settled within 1.5s — sheet transition may be stuck",
    );
  }
  await dial.scrollIntoViewIfNeeded();
  const box = await dial.boundingBox();
  if (!box) throw new Error("dial not found");
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const r = box.width * (92 / 240); // handle radius in viewBox units → px
  const startAngle = -Math.PI / 2; // 12 o'clock
  const px = (a: number) => cx + r * Math.cos(a);
  const py = (a: number) => cy + r * Math.sin(a);
  await page.mouse.move(px(startAngle), py(startAngle));
  await page.mouse.down();
  // Screen coords (y down): increasing atan2 angle = clockwise = positive.
  const totalRad = (points * 18 * Math.PI) / 180;
  const steps = Math.max(12, Math.ceil(Math.abs(points) * 2));
  for (let i = 1; i <= steps; i++) {
    const a = startAngle + (totalRad * i) / steps;
    await page.mouse.move(px(a), py(a));
  }
  await page.mouse.up();
}

/** Override a stored game row's custom_delta snapshot directly in IndexedDB
 * (same raw-IDB pattern as setGameAllowNegative). Test-side path for specs
 * that need the dial on a game WITH quick picks — in production the opt-in
 * arrives with the Free scoring preset at creation (D-27). */
export async function setGameCustomDelta(
  page: Page,
  gameId: string,
  enabled: boolean,
): Promise<void> {
  await page.evaluate(
    async ({ id, on }: { id: string; on: boolean }) => {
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
            row.custom_delta = on;
            store.put(row);
          }
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    { id: gameId, on: enabled },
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
