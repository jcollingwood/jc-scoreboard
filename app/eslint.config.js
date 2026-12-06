// Dependency-minimization policy (D-8): lint config uses only eslint itself
// (@eslint/js ships as an eslint dependency). TypeScript correctness is
// covered by `tsc --noEmit` (npm run typecheck) instead of TS-aware lint rules.
import js from "@eslint/js";
// `globals` ships as a transitive dependency of eslint itself; importing it
// adds nothing to package.json (dependency-minimization policy, D-8).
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