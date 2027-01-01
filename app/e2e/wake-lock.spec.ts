// keep-screen-on PLAN §4: Playwright cannot truly background a page, so the
// spec installs a fake navigator.wakeLock via page.addInitScript — it records
// request/release calls, and a mutable document.visibilityState (Object.
// defineProperty) driven by dispatched visibilitychange events. The mock MUST
// simulate the browser's auto-release: when visibilityState flips to hidden,
// the fake sentinel's released is set to true — otherwise the controller's
// "never double-request while held" guard correctly skips re-acquisition and
// the re-acquire case fails by construction (reviewer S1).
//
// Runs against the PRODUCTION preview (:4173), like the PWA specs: React's
// StrictMode effect double-invocation is dev-only, so the prod build mounts
// App exactly once — case (a)'s "one request on load" holds exactly. (On the
// dev server the double-mount yields two requests, both handled silently.)
import { expect, test, type Page } from "@playwright/test";

import { addPlayerViaSheet, applyDraft, openPlayerCard } from "./helpers";
import { PREVIEW_BASE } from "./preview-server";

interface WakeLockCalls {
  requests: number;
  releases: number;
  types: string[];
  sentinel: { released: boolean } | null;
}

declare global {
  interface Window {
    __wakeLock: WakeLockCalls;
    __setPageVisibility(state: "visible" | "hidden"): void;
  }
}

interface WakeLockMockOptions {
  /** request() rejects instead of resolving (case d). */
  reject?: boolean;
  /** navigator.wakeLock is absent (case c). */
  absent?: boolean;
}

/** Init-script source installing the fake navigator.wakeLock + the
 * visibilityState driver (see file header). */
function wakeLockInitScript(options: WakeLockMockOptions = {}): string {
  const { reject = false, absent = false } = options;
  return `
    window.__wakeLock = { requests: 0, releases: 0, types: [], sentinel: null };
    ${
      absent
        ? `// Case (c): navigator.wakeLock absent. In Chromium wakeLock is a getter
    // on Navigator.prototype, so a plain delete/assignment cannot remove it —
    // redefine the prototype getter to yield undefined (reviewer N2). The
    // controller's feature-detect on deps.wakeLock presence then no-ops.`
        : `Object.defineProperty(Navigator.prototype, "wakeLock", {
      configurable: true,
      get() {
        return {
          request(type) {
            window.__wakeLock.requests += 1;
            window.__wakeLock.types.push(type);
            ${
              reject
                ? `return Promise.reject(new Error("NotAllowedError (mock)"));`
                : `const sentinel = {
                  released: false,
                  release: async () => {
                    window.__wakeLock.releases += 1;
                    sentinel.released = true;
                  },
                };
                window.__wakeLock.sentinel = sentinel;
                return Promise.resolve(sentinel);`
            }
          },
        };
      },
    });`
    }
    // Mutable visibilityState: the spec drives hidden/visible transitions by
    // redefining the getter and dispatching visibilitychange events.
    let visibility = "visible";
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get() {
        return visibility;
      },
    });
    window.__setPageVisibility = (state) => {
      if (state === "hidden" && window.__wakeLock.sentinel) {
        // Simulate the browser's AUTO-RELEASE of the sentinel on hidden
        // (PLAN §2/§4) — without this the re-acquire case fails by
        // construction (reviewer S1).
        window.__wakeLock.sentinel.released = true;
      }
      visibility = state;
      document.dispatchEvent(new Event("visibilitychange"));
    };
  `;
}

/** New Game flow against the current (preview) page — same steps as the
 * createStartedGame helper, minus its goto("/") (which would resolve against
 * the dev-server baseURL instead of PREVIEW_BASE). */
async function startGameOnCurrentPage(
  page: Page,
  gameName: string,
  playerName: string,
): Promise<void> {
  await page.getByTestId("new-game-button").click();
  await page.getByTestId("new-game-name-input").fill(gameName);
  await addPlayerViaSheet(page, playerName);
  await page.getByTestId("start-game-button").click();
  await page.waitForURL(/#\/game\//);
}

test.describe("keep-screen-on (screen wake lock)", () => {
  test("(a) requests a screen wake lock on load", async ({ page }) => {
    await page.addInitScript(wakeLockInitScript());
    await page.goto(`${PREVIEW_BASE}/`);

    await expect
      .poll(() => page.evaluate(() => window.__wakeLock.requests))
      .toBe(1);
    expect(await page.evaluate(() => window.__wakeLock.types)).toEqual([
      "screen",
    ]);
    // The app booted normally alongside the lock.
    await expect(page.getByTestId("new-game-button")).toBeVisible();
  });

  test("(b) hidden → visible triggers a second request (re-acquire)", async ({
    page,
  }) => {
    await page.addInitScript(wakeLockInitScript());
    await page.goto(`${PREVIEW_BASE}/`);
    await expect
      .poll(() => page.evaluate(() => window.__wakeLock.requests))
      .toBe(1);

    // Hidden: the controller runs no code (browser auto-releases; the mock
    // sets the sentinel's released flag — reviewer S1).
    await page.evaluate(() => window.__setPageVisibility("hidden"));
    await expect
      .poll(() => page.evaluate(() => window.__wakeLock.sentinel?.released ?? null))
      .toBe(true);
    await expect
      .poll(() => page.evaluate(() => window.__wakeLock.requests))
      .toBe(1); // no release()/request() churn on the hidden path

    // Visible again: a fresh request() is required (the hidden transition
    // released the sentinel).
    await page.evaluate(() => window.__setPageVisibility("visible"));
    await expect
      .poll(() => page.evaluate(() => window.__wakeLock.requests))
      .toBe(2);
    // The fresh sentinel is held.
    await expect
      .poll(() => page.evaluate(() => window.__wakeLock.sentinel?.released ?? null))
      .toBe(false);
  });

  test("(c) navigator.wakeLock absent → app boots and scoring works", async ({
    page,
  }) => {
    await page.addInitScript(wakeLockInitScript({ absent: true }));
    await page.goto(`${PREVIEW_BASE}/`);

    // Silent degradation: no crash, app boots on the no-op path.
    await expect(page.getByTestId("new-game-button")).toBeVisible();

    // Scoring works end to end (a chip tap + Apply still appends).
    await startGameOnCurrentPage(page, "No WakeLock Game", "Alice");
    await openPlayerCard(page, "Alice");
    await page.getByTestId("chip-Alice-5").click();
    await applyDraft(page);
    await expect(page.getByTestId("total-Alice")).toHaveText("5");
  });

  test("(d) request() rejects → app boots and scoring works", async ({
    page,
  }) => {
    await page.addInitScript(wakeLockInitScript({ reject: true }));
    await page.goto(`${PREVIEW_BASE}/`);

    // The rejection is caught and ignored silently — app boots.
    await expect(page.getByTestId("new-game-button")).toBeVisible();

    // Scoring still works (a chip tap + Apply still appends).
    await startGameOnCurrentPage(page, "Rejecting Game", "Bob");
    await openPlayerCard(page, "Bob");
    await page.getByTestId("chip-Bob-10").click();
    await applyDraft(page);
    await expect(page.getByTestId("total-Bob")).toHaveText("10");
  });
});