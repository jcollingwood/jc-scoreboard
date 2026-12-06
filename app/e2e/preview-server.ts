// Shared constant for the production-preview server used by the PWA specs
// (offline, installability). The server lifecycle (production build +
// `vite preview`) is owned by the `webServer` array in playwright.config.ts,
// so this file stays free of Node-only imports (no @types/node in the
// approved dependency set, and `e2e/` is covered by the app tsconfig).
export const PREVIEW_BASE = "http://localhost:4173";