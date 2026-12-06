import { defineConfig } from "@playwright/test";

// Mobile-first default viewport: single phone, portrait (D-6, PLAN AC).
export default defineConfig({
  testDir: "./e2e",
  use: {
    viewport: { width: 390, height: 844 },
    baseURL: "http://localhost:5173",
  },
  // PWA specs (offline/installability) run against a production build served
  // by `vite preview` on :4173 — SW registration is prod-gated (src/main.tsx),
  // so the dev server can't exercise the real SW path.
  webServer: [
    {
      command: "npm run dev -- --port 5173 --strictPort",
      url: "http://localhost:5173",
      reuseExistingServer: true,
    },
    {
      command: "npx vite build && npx vite preview --port 4173 --strictPort",
      url: "http://localhost:4173",
      reuseExistingServer: true,
      timeout: 120_000,
    },
  ],
});