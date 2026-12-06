// Dependency-minimization policy (D-8): lint config is kept minimal. ESLint 10
// no longer ships @eslint/js or globals as its own dependencies, so both are
// declared as explicit devDependencies. TypeScript correctness is covered by
// `tsc --noEmit` (npm run typecheck) instead of TS-aware lint rules.
import js from "@eslint/js";
import globals from "globals";

export default [
  {
    ignores: [
      "dist/**",
      "node_modules/**",
      "playwright-report/**",
      "test-results/**",
    ],
  },
  js.configs.recommended,
  {
    // Hand-rolled service worker (public/sw.js) runs in a worker scope.
    files: ["public/sw.js"],
    languageOptions: {
      globals: globals.serviceworker,
      sourceType: "module",
    },
  },
  {
    // Dependency-free build scripts run in Node.
    files: ["scripts/**/*.mjs"],
    languageOptions: {
      globals: globals.node,
      sourceType: "module",
    },
  },
];