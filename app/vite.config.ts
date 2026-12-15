// Vitest config lives here so unit tests share the Vite pipeline.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vitest/config";
import type { Plugin } from "vite";
import react from "@vitejs/plugin-react";

// Stamps a per-build version into dist/sw.js (placeholder __BUILD_VERSION__).
// The SW embeds it in its cache names, so every deploy ships a fresh cache
// generation: the changed sw.js bytes make browsers reinstall the SW, which
// precaches the new shell and — on activate — deletes the previous generation.
// That pruning is what un-pins unhashed files (icons/manifest) that
// cache-first would otherwise serve stale forever (D-20). Version source:
// BUILD_VERSION env (CI passes the git sha), else the build timestamp.
function versionServiceWorker(): Plugin {
  return {
    name: "version-service-worker",
    apply: "build",
    closeBundle() {
      const swPath = resolve(process.cwd(), "dist", "sw.js");
      const src = readFileSync(swPath, "utf8");
      const placeholder = "__BUILD_VERSION__";
      if (!src.includes(placeholder)) {
        throw new Error(
          `version-service-worker: ${placeholder} not found in dist/sw.js`,
        );
      }
      const version =
        process.env.BUILD_VERSION?.trim() ||
        new Date().toISOString().replace(/[-:.]/g, "").slice(0, 14);
      writeFileSync(swPath, src.replace(placeholder, version));
    },
  };
}

export default defineConfig({
  plugins: [react(), versionServiceWorker()],
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
  },
});