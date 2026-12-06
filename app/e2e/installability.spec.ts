// Task 8: installability assertions — Lighthouse-PWA-check equivalents:
// a valid web app manifest (name, icons, display standalone, theme color)
// and a registered, controlling service worker. Runs against the production
// build served by `vite preview` on :4173 (SW registration is prod-gated).
import { expect, test } from "@playwright/test";

import { PREVIEW_BASE } from "./preview-server";

interface ManifestIcon {
  src: string;
  sizes: string;
  type: string;
}

test("serves a valid web app manifest", async ({ page, request }) => {
  await page.goto(`${PREVIEW_BASE}/`);
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);

  const res = await request.get(`${PREVIEW_BASE}/manifest.webmanifest`);
  expect(res.ok()).toBeTruthy();
  const manifest = (await res.json()) as {
    name: string;
    short_name: string;
    display: string;
    theme_color: string;
    start_url: string;
    icons: ManifestIcon[];
  };

  expect(manifest.name).toBeTruthy();
  expect(manifest.short_name).toBeTruthy();
  expect(manifest.display).toBe("standalone");
  expect(manifest.theme_color).toMatch(/^#[0-9a-f]{3,8}$/i);
  expect(manifest.start_url).toBeTruthy();

  // Required icon sizes for installability, and every icon actually loads.
  const sizes = manifest.icons.map((i) => i.sizes);
  expect(sizes).toContain("192x192");
  expect(sizes).toContain("512x512");
  for (const icon of manifest.icons) {
    const img = await request.get(new URL(icon.src, PREVIEW_BASE).href);
    expect(img.ok()).toBeTruthy();
    expect(img.headers()["content-type"]).toContain("image/png");
  }

  // theme-color meta present in the shell (mobile browser chrome).
  await expect(page.locator('meta[name="theme-color"]')).toHaveCount(1);
});

test("registers a service worker that takes control", async ({ page }) => {
  await page.goto(`${PREVIEW_BASE}/`);

  // Registration happens on load; the SW claims clients on activate, so a
  // controlling worker proves register → install → activate → claim.
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, {
    timeout: 15_000,
  });
  const scriptUrl = await page.evaluate(
    () => navigator.serviceWorker.controller?.scriptURL ?? "",
  );
  expect(scriptUrl).toContain("/sw.js");

  // Still controlled after a reload (persistent registration).
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, {
    timeout: 15_000,
  });
});