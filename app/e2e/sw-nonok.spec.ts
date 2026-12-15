// Regression test for code-review finding M2 (service worker networkFirst).
//
// Before the fix, networkFirst() stored and returned non-ok network
// responses: a transient 5xx overwrote the cached app shell in SHELL_CACHE
// with the error page AND showed it to the user, degrading the offline
// guarantee (D-3). The fix caches only `response.ok` responses and falls
// back to the cached shell on non-ok ones.
//
// Runs against the production preview build (the SW is prod-gated). Note:
// `context.route` is used deliberately — `page.route` does not intercept
// fetches originating from the service worker, so it cannot simulate a
// failing origin for networkFirst().
import { expect, test } from "@playwright/test";

import { PREVIEW_BASE } from "./preview-server";

test("non-ok network response is neither cached nor served when a good cached shell exists", async ({
  page,
  context,
}) => {
  // One online load: the SW precaches the app shell and takes control.
  await page.goto(`${PREVIEW_BASE}/`);
  await expect(page.getByTestId("game-list")).toBeVisible();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, {
    timeout: 15_000,
  });

  // Every network request now fails with 500 (simulated origin outage).
  let intercepted = 0;
  await context.route(`${PREVIEW_BASE}/**`, async (route) => {
    intercepted += 1;
    await route.fulfill({ status: 500, body: "simulated server error" });
  });

  // Reload: the navigation hits networkFirst, whose fetch gets the 500.
  await page.reload();
  // The 500 must not be served — the cached app shell is the fallback.
  // (Pre-fix, the raw error page replaced the app entirely.)
  await expect(page.getByTestId("game-list")).toBeVisible();

  // The 500 must not have been stored either: the cached shell is still
  // the original 200 response. (Pre-fix, putClean overwrote it with 500.)
  // Cache names are build-versioned (see public/sw.js), so discover the
  // current shell cache rather than hardcoding a version; a fresh profile
  // should have exactly one generation (activate prunes older ones).
  const cached = await page.evaluate(async () => {
    const shellCaches = (await caches.keys()).filter((k) =>
      k.startsWith("jc-scoreboard-shell-"),
    );
    const cache = await caches.open(shellCaches[0]);
    const res = await cache.match(`${location.origin}/index.html`);
    return { generations: shellCaches.length, status: res ? res.status : null };
  });
  expect(cached.generations).toBe(1);
  expect(cached.status).toBe(200);

  // Sanity: the interception actually reached the SW's fetch; without this
  // the assertions above could pass vacuously.
  expect(intercepted).toBeGreaterThan(0);

  await context.unroute(`${PREVIEW_BASE}/**`);
});