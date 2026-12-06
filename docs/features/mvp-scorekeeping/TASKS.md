# Tasks — mvp-scorekeeping

Work top-down. A task is DONE only when its verify command passes.
Storage decision: Dexie/IndexedDB behind a thin repository interface (see PLAN.md).

- [ ] 1. Scaffold the app: Vite + React + TypeScript PWA skeleton, vitest + Playwright configured, `npm run check` = typecheck + lint + unit tests + e2e, mobile viewport (390×844) as Playwright default. Placeholder page renders, plus one placeholder unit test (`src/domain/smoke.test.ts`) and one e2e smoke spec (`e2e/smoke.spec.ts`) so `npm run check` is green at scaffold time. Dependencies limited to the approved set in PLAN.md.
  Verify: `npm run check`

- [ ] 2. Event-sourced domain layer: `score_events` schema (`id`, `game_id`, `player_id`, `delta`, `kind: add|undo|correct`, `seq`, `ts`), Dexie repository (append-only — no update/delete paths, enforced + unit-tested), pure state-derivation function (replay log → per-player totals), quick-pick increment defaults.
  Directory layout: pure domain logic in `src/domain`, Dexie adapter/repository in `src/db`; both are unit-tested here (repo tests use `fake-indexeddb`).
  Verify: `npx vitest run src/domain src/db`

- [ ] 3. Game setup UI: create game, add/rename/remove players before start, persist game + roster to local store, list of saved games.
  Verify: `npx playwright test e2e/game-setup.spec.ts`

- [ ] 4. Scoring UI: game screen with per-player totals, increment/decrement buttons, quick-pick increment chips; taps append events and update derived totals instantly; decrement clamped at 0 with visible cue. E2E asserts no horizontal scrolling at the 390×844 viewport in the scoring view.
  Verify: `npx playwright test e2e/scoring.spec.ts`

- [ ] 5. Corrections: free-form score edit records a `correct` event; `undo` appends a compensating event for a player's latest event; log stays append-only after both.
  Verify: `npx playwright test e2e/corrections.spec.ts`

- [ ] 6. History/timeline view: chronological event list (player, delta, kind, timestamp) derived from the log, reachable from the game screen.
  Verify: `npx playwright test e2e/history.spec.ts`

- [ ] 7. Session persistence & resume: multiple concurrent saved games, resume in-progress game after full page reload, event integrity after reload (unit + e2e).
  Verify: `npx playwright test e2e/sessions.spec.ts && npx vitest run src/db`

- [ ] 8. PWA & offline: web manifest, service worker precaching the app shell, install-to-home-screen guidance, full offline create/score/resume flow with network blocked, plus installability assertions (valid manifest fields, SW registered — Playwright/PWA-check equivalents of the Lighthouse PWA criteria).
  Verify: `npx playwright test e2e/offline.spec.ts e2e/installability.spec.ts`

- [ ] 9. Docker Compose deployment: multi-stage Dockerfile (build → static serve, e.g. nginx), `compose.yaml` with host port configurable via env var (default `8080`), deploy snippet in this folder or app README (do not edit root README). Note: Task 8's offline check runs against the dev server; re-running it against the compose-served build is covered manually at the acceptance walkthrough (Task 10), not by this verify.
  Verify: `docker compose build && (docker compose up -d; curl -fsS http://localhost:8080/ >/dev/null; status=$?; docker compose down; exit $status)`

- [ ] 10. Final gate: full check suite green (typecheck, lint, all unit + e2e tests), acceptance-criteria walkthrough against PLAN.md (including offline check against the compose-served build), `package.json` dependencies match the approved set in PLAN.md exactly (runtime + dev).
  Verify: `npm run check && node -e "const p=require('./package.json');const a=new Set(['react','react-dom','dexie']);const d=new Set(['vite','@vitejs/plugin-react','typescript','vitest','fake-indexeddb','@playwright/test','eslint','prettier']);const r=Object.keys(p.dependencies||{}),v=Object.keys(p.devDependencies||{});if(r.some(k=>!a.has(k))||v.some(k=>!d.has(k))){console.error('Unapproved deps:',[...r,...v].filter(k=>!(k in a)&&!(k in d)));process.exit(1)}"`

## Session log

<!-- Subagent tool `feature: "docs/features/<slug>"` appends result blocks here. -->

### designer — 2026-12-06T00:13:43.497Z

Done. Created:

- **`docs/features/mvp-scorekeeping/PLAN.md`** — template structure (Why / What / Out of scope / Acceptance criteria), plus a dedicated **Storage choice** section under What:
  - **Dexie/IndexedDB chosen over wa-sqlite+OPFS** — Safari private browsing lacks OPFS (would crash or silently lose games on the primary iPhone target); wa-sqlite's author disclaims the VFS as not production-ready and that code would hold the user's only copy of their games; Dexie is a single ~25 kB package vs WASM+SAF plumbing; the event-sourced schema is storage-agnostic and a thin repository adapter keeps a future swap (if a sync engine mandates SQLite) to one adapter with no migration.
  - Honors D-3/D-4/D-6/D-7/D-8/D-9/D-10; out-of-scope explicitly lists templates, auth, sync/sharing, backend, native apps. Acceptance criteria are observable, including append-only immutability enforced in the repo layer and a blocked-network offline check.

- **`docs/features/mvp-scorekeeping/TASKS.md`** — 10 tasks in the required order (scaffold+CI checks → domain model+tests → setup UI → scoring UI → corrections → history → persistence → PWA/offline → Docker Compose → final gate), each with a concrete `Verify:` command (`npm run check`, `npx vitest run <dir>`, `npx playwright test e2e/<spec>.ts`, `docker compose build && up && curl`), ending with the `## Session log` section per template.

No application code written; README.md and DECISIONS.md untouched. Ready for plan-review or coder dispatch with `feature: "docs/features/mvp-scorekeeping"`.

### reviewer — 2026-12-06T00:15:28.289Z

## Plan review — findings

**Decision compliance (D-1..D-10): pass.** Zero-backend/event-sourced (D-7), dependency-minimization (D-8), mobile-first single phone (D-6/D-1), local-only persistence (D-3/D-5), Docker static serving (D-9), no auth (D-10), doc conventions (D-2) are all honored. No scope leak — templates, sync, sharing, auth, and native are explicitly out of scope with no backdoor tasks. Conventions in `docs/features/README.md` (folder layout, `- [ ] N.` + `Verify:` format, `## Session log`) are followed.

### BLOCKER
None.

### MAJOR

1. **`src/domain` vs `src/db` repository-test inconsistency** — TASKS.md:10 (Task 2 verify runs `npx vitest run src/domain`, and Task 2 includes "Dexie repository … enforced + unit-tested") vs TASKS.md:25 (Task 7 verify runs `npx vitest run src/db`). The repository's home directory is ambiguous: if the Dexie repo lives in `src/db`, Task 2's verify never runs its unit tests; if it lives in `src/domain`, Task 7's verify targets a directory that may not exist. Pin the directory (and say so in both tasks, or make both verifies cover both paths).

2. **Task 1's `npm run check` likely fails as written at scaffold time** — TASKS.md:6–7. At task 1 there are zero unit tests and zero e2e specs; vitest exits non-zero on "No test files found" and Playwright errors with no tests unless configured otherwise. The task must either include `--passWithNoTests`-style config or a placeholder test, or its verify command can't pass — violating the "task is DONE only when verify passes" rule at the very first task.

### MINOR

3. **PLAN "during a game" player management vs AC contradiction** — PLAN.md:19 says add/rename/remove players "before a game **and during a game**", but the acceptance criterion (PLAN.md:79) and Task 3 (TASKS.md:12–13) cover only "before scoring begins." Either drop "during a game" from What, or add the criterion + test coverage.

4. **`correct` event semantics undefined** — PLAN.md:22, 82. Not specified whether a `correct` event's `delta` is relative or an absolute target, nor how `undo` interacts with a prior `correct` (undo "most recent event" could cancel a correction). Replay must be deterministic; the coder will have to invent semantics. One clarifying line in PLAN would remove the ambiguity.

5. **Installability assertion unassigned** — PLAN.md:88 requires manifest+SW validity/Lighthouse-equivalent assertions in e2e, but Task 8 (TASKS.md:27–28) only verifies `offline.spec.ts`. Add the installability assertion to Task 8's scope or its verify spec.

6. **Task 9 verify hardcodes port 8080 while the AC says "configurable port"** — TASKS.md:30–31. Fine only if 8080 is documented as the compose default; state the default in the task. Also, `curl` failure inside the `( … && docker compose down)` subshell leaks a running container — add `docker compose down` in a trap/`|| true` tail. And the AC's "served app passes the offline acceptance check" isn't exercised by this verify (Task 8 tests the dev server, not the served build) — acceptable if intentional, worth a note.

7. **Task 10's "no dead dependencies beyond the approved set" is unproven and the approved set is undefined** — TASKS.md:33–34. `npm run check` doesn't verify this, and no doc enumerates the approved dependency set (relevant also for D-8; e.g. a devDep like `fake-indexeddb` is needed for Dexie repo unit tests but isn't acknowledged anywhere). Enumerate the approved set (runtime + dev) in PLAN or Task 1.

8. **"No horizontal scrolling" viewport criterion has no owning task** — PLAN.md:89 (390×844, no horizontal scroll in scoring view). Task 1 sets the viewport default but no task states the scroll assertion; fold it explicitly into Task 4's scoring e2e.

### Notes (not findings)
- Good call resolving the decrement ambiguity: PLAN.md:81 left it open ("implementer picks") and TASKS.md:15 fixed it (clamped at 0 + visible cue) — TASKS is more specific, which is fine.
- Task ordering is sound for incremental delivery; session log format matches the template.

**Verdict:** 2 MAJOR + 6 MINOR; no blockers to proceeding once findings 1–2 are resolved (both are one-line fixes in TASKS.md). No files edited, per instructions.

