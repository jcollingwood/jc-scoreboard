// Template library management + picker (game-templates TASKS 7 / PLAN §4-§6):
// save-as flow, duplicate/edit/delete on #/templates, the snapshot invariant
// (started games are immune to template edits/deletes), and picker-sheet
// behavior (ordering, search filter, selection). Library seeding uses raw
// IndexedDB (the seedLegacyUnstartedGame pattern) where driving the UI would
// be noise rather than signal.
import { expect, test, type Page } from "@playwright/test";

import { addPlayerViaSheet, openPlayerCard } from "./helpers";

/** Seed user templates straight into the templates table (raw IDB — quieter
 * than driving the save-as sheet when the UI flow is not under test). */
async function seedUserTemplates(
  page: Page,
  templates: Array<{
    name: string;
    quick_picks: number[];
    leader_rule: string;
    allow_negative?: boolean;
  }>,
): Promise<void> {
  await page.evaluate(
    async (
      defs: Array<{
        name: string;
        quick_picks: number[];
        leader_rule: string;
        allow_negative?: boolean;
      }>,
    ) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open("jc-scoreboard");
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const now = Date.now();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("templates", "readwrite");
        defs.forEach((def, i) => {
          tx.objectStore("templates").add({
            id: crypto.randomUUID(),
            name: def.name,
            quick_picks: def.quick_picks,
            leader_rule: def.leader_rule,
            // D-26: conditional spread — absent stays absent (legacy-style).
            ...(def.allow_negative !== undefined
              ? { allow_negative: def.allow_negative }
              : {}),
            created_at: now + i,
            updated_at: now + i,
          });
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    templates,
  );
}

/** Read one raw templates row by name (raw-IDB read for D-26 persistence
 * assertions). Undefined when no row carries the name. */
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
    const rows = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
      const req = db
        .transaction("templates", "readonly")
        .objectStore("templates")
        .getAll();
      req.onsuccess = () => resolve(req.result as Record<string, unknown>[]);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows.find((r) => r.name === templateName);
  }, name);
}

/** Read one raw games row straight from IndexedDB (provenance assertions). */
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

test.describe("template picker (New Game)", () => {
  test("the collapsed row opens the sheet: presets first, users alphabetical, Custom last", async ({
    page,
  }) => {
    await page.goto("/");
    // Seed order is deliberately NOT alphabetical (Zebra first) — the sheet
    // must sort users case-insensitively regardless of insertion order.
    await seedUserTemplates(page, [
      { name: "Zebra Picks", quick_picks: [3], leader_rule: "low" },
      { name: "alpha picks", quick_picks: [2], leader_rule: "high" },
    ]);
    await page.reload();
    await page.goto("/#/new");

    // Default selection: the Classic preset (pinned first).
    await expect(page.getByTestId("template-chooser-name")).toHaveText(
      "Classic",
    );

    // The collapsed chooser row is the sheet's sole expansion point.
    await page.getByTestId("template-chooser-row").click();
    await expect(page.getByTestId("template-sheet")).toBeVisible();

    // Order: 5 presets in catalog order, then users alphabetical
    // ("alpha picks" < "Zebra Picks", case-insensitive), Custom LAST.
    const rowNames = await page
      .getByTestId("template-sheet")
      .locator(".trow")
      .evaluateAll((rows) =>
        rows.map((r) => r.getAttribute("data-template-name")),
      );
    expect(rowNames).toEqual([
      "Classic",
      "Cornhole",
      "Basketball",
      "Penalty",
      "Free scoring",
      "alpha picks",
      "Zebra Picks",
      "Custom",
    ]);

    // Selection language: the selected row carries aria-pressed (ring + ✓
    // badge are CSS — compared visually in task 8). Preset rows carry the
    // "Preset" tag; the Custom row never does.
    await expect(page.getByTestId("template-row-preset-0")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(
      page.getByTestId("template-row-preset-0").locator(".tag"),
    ).toHaveText("Preset");
    await expect(
      page.getByTestId("template-row-custom").locator(".tag"),
    ).toHaveCount(0);

    // Search filter: case-insensitive substring; no match → empty hint.
    await page.getByTestId("template-search-input").fill("corn");
    await expect(
      page.locator("[data-template-name='Cornhole']"),
    ).toBeVisible();
    await expect(page.getByTestId("template-row-preset-0")).toHaveCount(0);
    await expect(page.getByTestId("template-row-custom")).toHaveCount(0);
    await page.getByTestId("template-search-input").fill("zzz");
    await expect(page.getByTestId("template-empty")).toHaveText(
      "No templates match.",
    );
    await page.getByTestId("template-search-input").fill("");
    await expect(page.getByTestId("template-row-custom")).toBeVisible();

    // Selecting a row: chooser updates, sheet closes, Custom controls appear.
    await page.getByTestId("template-row-custom").click();
    await expect(page.getByTestId("template-sheet")).toHaveCount(0);
    await expect(page.getByTestId("template-chooser-name")).toHaveText(
      "Custom",
    );
    await expect(page.getByTestId("custom-scoring")).toBeVisible();
  });
});

test.describe("template management (#/templates)", () => {
  test("fresh library: presets with Duplicate-only, empty hint, New template card", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByTestId("templates-entry").click();
    await expect(page.getByTestId("templates-screen")).toBeVisible();
    await expect(page.getByTestId("templates-empty")).toBeVisible();
    // Presets render with Duplicate only — no Edit/Delete on preset rows.
    const presetRow = page.getByTestId("template-mgmt-preset-0");
    await expect(presetRow).toBeVisible();
    await expect(presetRow.getByRole("button")).toHaveCount(1); // Duplicate
    // No danger (Delete) button anywhere in a user-free library.
    await expect(page.locator(".mgmt-row .act.danger")).toHaveCount(0);
    // The dashed New template card closes the list.
    await expect(page.getByTestId("new-template-button")).toBeVisible();
  });

  test("duplicating a preset opens a prefilled editor and saves an independent copy", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByTestId("templates-entry").click();
    // Duplicate Classic (preset 0).
    await page.getByTestId("template-mgmt-duplicate-preset-0").click();
    await expect(page.getByTestId("template-editor-sheet")).toBeVisible();
    // Prefilled: "Classic copy", Classic's picks, leader high.
    await expect(page.getByTestId("template-editor-name-input")).toHaveValue(
      "Classic copy",
    );
    await expect(page.getByTestId("pick-toggle-1")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByTestId("pick-toggle-10")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(
      page.getByTestId("template-editor-leader-high"),
    ).toHaveAttribute("aria-pressed", "true");
    // Make the copy distinct: rename + drop 10.
    await page.getByTestId("template-editor-name-input").fill("My Darts");
    await page.getByTestId("pick-toggle-10").click();
    await page.getByTestId("template-editor-save").click();
    await expect(page.getByTestId("template-editor-sheet")).toHaveCount(0);
    // The copy is a full user row: Edit / Duplicate / Delete + its own chips.
    const row = page.locator(".mgmt-row").filter({ hasText: "My Darts" });
    await expect(row).toBeVisible();
    await expect(row.getByRole("button", { name: "Edit" })).toBeVisible();
    await expect(
      row.getByRole("button", { name: "Duplicate" }),
    ).toBeVisible();
    await expect(row.getByRole("button", { name: "Delete" })).toBeVisible();
    // 1, 5 — the dropped 10 is gone from the copy.
    await expect(row.locator(".mini-chip")).toHaveCount(2);
    await expect(row.locator(".leader")).toContainText("High");
    // The presets themselves are untouched (5 tagged rows — the built-in
    // catalog grew to 5 with Free scoring, D-27).
    await expect(page.locator(".mgmt-row .tag")).toHaveCount(5);
  });

  test("template edits persist across a reload", async ({ page }) => {
    await page.goto("/");
    await seedUserTemplates(page, [
      { name: "Darts Night", quick_picks: [3], leader_rule: "high" },
    ]);
    await page.reload();
    await page.getByTestId("templates-entry").click();
    const row = page.locator(".mgmt-row").filter({ hasText: "Darts Night" });
    await row.getByRole("button", { name: "Edit" }).click();
    await expect(page.getByTestId("template-editor-sheet")).toBeVisible();
    await expect(page.getByTestId("template-editor-name-input")).toHaveValue(
      "Darts Night",
    );
    await page.getByTestId("template-editor-name-input").fill("Darts Night v2");
    await page.getByTestId("template-editor-leader-low").click();
    await page.getByTestId("template-editor-save").click();
    await expect(page.getByTestId("template-editor-sheet")).toHaveCount(0);
    // Renamed + leader low now.
    const renamed = page.locator(".mgmt-row").filter({ hasText: "Darts Night v2" });
    await expect(renamed).toBeVisible();
    await expect(renamed.locator(".leader")).toContainText("Low");
    // And it survives a full reload — reload lands back on #/templates,
    // so the screen re-renders from the reloaded store (no nav click).
    await page.reload();
    const afterReload = page
      .locator(".mgmt-row")
      .filter({ hasText: "Darts Night v2" });
    await expect(afterReload).toHaveCount(1);
    await expect(afterReload.locator(".leader")).toContainText("Low");
  });

  test("negative-scores toggle: duplicate carries it and save persists an explicit boolean (D-26)", async ({
    page,
  }) => {
    await page.goto("/");
    await seedUserTemplates(page, [
      {
        name: "Clamped Picks",
        quick_picks: [1, 5],
        leader_rule: "high",
        allow_negative: false,
      },
    ]);
    await page.reload();
    await page.getByTestId("templates-entry").click();
    const row = page.locator(".mgmt-row").filter({ hasText: "Clamped Picks" });

    // Duplicate: the stored OFF value prefills the editor draft…
    await row.getByRole("button", { name: "Duplicate" }).click();
    await expect(page.getByTestId("template-editor-sheet")).toBeVisible();
    await expect(
      page.getByTestId("template-editor-negatives-clamped"),
    ).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("template-editor-name-input").fill("Clamped Copy");
    await page.getByTestId("template-editor-save").click();
    await expect(page.getByTestId("template-editor-sheet")).toHaveCount(0);
    // …and the saved copy carries it: explicit false on the stored row.
    expect((await readTemplateRow(page, "Clamped Copy"))?.allow_negative).toBe(
      false,
    );

    // Edit: the draft resolves the stored OFF value; flipping to Allowed
    // and saving persists an explicit true.
    await row.getByRole("button", { name: "Edit" }).click();
    await expect(
      page.getByTestId("template-editor-negatives-clamped"),
    ).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("template-editor-negatives-allowed").click();
    await page.getByTestId("template-editor-save").click();
    await expect(page.getByTestId("template-editor-sheet")).toHaveCount(0);
    expect((await readTemplateRow(page, "Clamped Picks"))?.allow_negative).toBe(
      true,
    );
  });

  test("delete is two-step: the row's Delete only arms the confirm", async ({
    page,
  }) => {
    await page.goto("/");
    await seedUserTemplates(page, [
      { name: "Temp Picks", quick_picks: [7], leader_rule: "high" },
    ]);
    await page.reload();
    await page.getByTestId("templates-entry").click();
    const row = page.locator(".mgmt-row").filter({ hasText: "Temp Picks" });

    // Arm: the row's Delete opens the confirm overlay naming the template.
    await row.getByRole("button", { name: "Delete" }).click();
    await expect(page.getByTestId("delete-overlay")).toBeVisible();
    await expect(page.getByTestId("delete-overlay-name")).toHaveText(
      '"Temp Picks"',
    );

    // Cancel keeps the row.
    await page.getByTestId("delete-cancel-button").click();
    await expect(page.getByTestId("delete-overlay")).toHaveCount(0);
    await expect(row).toBeVisible();

    // Confirm removes it — and the empty hint returns.
    await row.getByRole("button", { name: "Delete" }).click();
    await page.getByTestId("delete-confirm-button").click();
    await expect(page.getByTestId("delete-overlay")).toHaveCount(0);
    await expect(
      page.locator(".mgmt-row").filter({ hasText: "Temp Picks" }),
    ).toHaveCount(0);
    await expect(page.getByTestId("templates-empty")).toBeVisible();
  });

  test("save-as: a Custom draft becomes a user template and is selected", async ({
    page,
  }) => {
    await page.goto("/#/new");
    // Into Custom, edit the draft, save it.
    await page.getByTestId("template-chooser-row").click();
    await expect(page.getByTestId("template-sheet")).toBeVisible();
    await page.getByTestId("template-row-custom").click();
    await expect(page.getByTestId("template-sheet")).toHaveCount(0);
    await page.getByTestId("pick-toggle-10").click(); // draft: [1, 5]
    await page.getByTestId("leader-rule-low").click();
    await page.getByTestId("save-template-button").click();
    await expect(page.getByTestId("save-template-sheet")).toBeVisible();
    await page.getByTestId("save-template-name-input").fill("Friday Darts");
    await page.getByTestId("save-template-confirm").click();
    await expect(page.getByTestId("save-template-sheet")).toHaveCount(0);

    // The saved template becomes the selection: chooser + read-only view.
    await expect(page.getByTestId("template-chooser-name")).toHaveText(
      "Friday Darts",
    );
    await expect(page.getByTestId("template-view-preset")).toBeVisible();
    await expect(page.getByTestId("template-view-name")).toHaveText(
      "Friday Darts",
    );
    await expect(page.getByTestId("mini-chip-1")).toBeVisible();
    await expect(page.getByTestId("mini-chip-5")).toBeVisible();
    await expect(page.getByTestId("mini-chip-10")).toHaveCount(0);
    await expect(page.getByTestId("template-view-leader")).toContainText(
      "Lowest score",
    );

    // It shows up in the picker (user section) on a fresh mount.
    await page.reload();
    await page.getByTestId("template-chooser-row").click();
    await expect(
      page.locator("[data-template-name='Friday Darts']"),
    ).toBeVisible();
  });

  test("snapshot invariant: a started game is immune to template edits and deletes", async ({
    page,
  }) => {
    await page.goto("/#/new");
    // Custom draft [1, 5, 7] → save as a user template.
    await page.getByTestId("template-chooser-row").click();
    await page.getByTestId("template-row-custom").click();
    await expect(page.getByTestId("template-sheet")).toHaveCount(0);
    await page.getByTestId("pick-toggle-10").click(); // off → [1, 5]
    await page.getByTestId("pick-add-input").fill("7");
    await page.getByTestId("pick-add-button").click(); // → [1, 5, 7]
    await page.getByTestId("save-template-button").click();
    await page.getByTestId("save-template-name-input").fill("Snap Test");
    await page.getByTestId("save-template-confirm").click();
    await expect(page.getByTestId("save-template-sheet")).toHaveCount(0);

    // Start a game FROM the saved template (the selection is the user row).
    // The GAME name is required (Start guards on empty name) — distinct from
    // the template name typed into the save-as sheet.
    await page.getByTestId("new-game-name-input").fill("Snap Game");
    await addPlayerViaSheet(page, "Alice");
    await page.getByTestId("start-game-button").click();
    await expect(page.getByTestId("scoring-view")).toBeVisible();
    const gameId = new URL(page.url()).hash.slice("#/game/".length);

    // The row stores the template's values VERBATIM + provenance (D-25):
    // a user-template game records template_id (presets/Custom store none —
    // asserted in new-game.spec.ts).
    const gameRow = await readGameRow(page, gameId);
    expect(gameRow).toMatchObject({
      quick_picks: [1, 5, 7],
      leader_rule: "high",
    });
    expect(gameRow?.template_id).toBeTruthy();

    // Chips come from the snapshot.
    await openPlayerCard(page, "Alice");
    await expect(page.getByTestId("chip-Alice-1")).toBeVisible();
    await expect(page.getByTestId("chip-Alice-5")).toBeVisible();
    await expect(page.getByTestId("chip-Alice-7")).toBeVisible();
    await expect(page.getByTestId("chip-Alice-10")).toHaveCount(0);

    // Edit the template (rename + add 99): the game is untouched.
    await page.goto("/#/templates");
    await page
      .locator(".mgmt-row")
      .filter({ hasText: "Snap Test" })
      .getByRole("button", { name: "Edit" })
      .click();
    await page.getByTestId("template-editor-name-input").fill("Snap Test v2");
    await page.getByTestId("pick-add-input").fill("99");
    await page.getByTestId("pick-add-button").click();
    await page.getByTestId("template-editor-save").click();
    await expect(page.getByTestId("template-editor-sheet")).toHaveCount(0);

    await page.goto(`/#/game/${gameId}`);
    await openPlayerCard(page, "Alice");
    await expect(page.getByTestId("chip-Alice-1")).toBeVisible();
    await expect(page.getByTestId("chip-Alice-7")).toBeVisible();
    await expect(page.getByTestId("chip-Alice-99")).toHaveCount(0);

    // Delete the template: the game STILL keeps its snapshot.
    await page.goto("/#/templates");
    await page
      .locator(".mgmt-row")
      .filter({ hasText: "Snap Test v2" })
      .getByRole("button", { name: "Delete" })
      .click();
    await page.getByTestId("delete-confirm-button").click();
    await expect(page.getByTestId("delete-overlay")).toHaveCount(0);

    await page.goto(`/#/game/${gameId}`);
    await openPlayerCard(page, "Alice");
    await expect(page.getByTestId("chip-Alice-1")).toHaveText("+1");
    await expect(page.getByTestId("chip-Alice-5")).toBeVisible();
    await expect(page.getByTestId("chip-Alice-7")).toBeVisible();
  });
});
