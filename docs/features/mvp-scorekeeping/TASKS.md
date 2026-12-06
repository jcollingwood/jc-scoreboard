# Tasks — mvp-scorekeeping

Work top-down. A task is DONE only when its verify command passes.
Storage decision: Dexie/IndexedDB behind a thin repository interface (see PLAN.md).
Note: verify commands below run from the `app/` directory (`cd app && <command>`), since all application code lives under `app/`.

- [x] 1. Scaffold the app: Vite + React + TypeScript PWA skeleton, vitest + Playwright configured, `npm run check` = typecheck + lint + unit tests + e2e, mobile viewport (390×844) as Playwright default. Placeholder page renders, plus one placeholder unit test (`src/domain/smoke.test.ts`) and one e2e smoke spec (`e2e/smoke.spec.ts`) so `npm run check` is green at scaffold time. Dependencies limited to the approved set in PLAN.md.
  Verify: `npm run check`

- [x] 2. Event-sourced domain layer: `score_events` schema (`id`, `game_id`, `player_id`, `delta`, `kind: add|undo|correct`, `seq`, `ts`), Dexie repository (append-only — no update/delete paths, enforced + unit-tested), pure state-derivation function (replay log → per-player totals), quick-pick increment defaults.
  Directory layout: pure domain logic in `src/domain`, Dexie adapter/repository in `src/db`; both are unit-tested here (repo tests use `fake-indexeddb`).
  Verify: `npx vitest run src/domain src/db`

- [x] 3. Game setup UI: create game, add/rename/remove players before start, persist game + roster to local store, list of saved games.
  Verify: `npx playwright test e2e/game-setup.spec.ts`

- [x] 4. Scoring UI: game screen with per-player totals, increment/decrement buttons, quick-pick increment chips; taps append events and update derived totals instantly; decrement clamped at 0 with visible cue. E2E asserts no horizontal scrolling at the 390×844 viewport in the scoring view.
  Verify: `npx playwright test e2e/scoring.spec.ts`

- [x] 5. Corrections: free-form score edit records a `correct` event; `undo` appends a compensating event for a player's latest event; log stays append-only after both.
  Verify: `npx playwright test e2e/corrections.spec.ts`

- [x] 6. History/timeline view: chronological event list (player, delta, kind, timestamp) derived from the log, reachable from the game screen.
  Verify: `npx playwright test e2e/history.spec.ts`

- [x] 7. Session persistence & resume: multiple concurrent saved games, resume in-progress game after full page reload, event integrity after reload (unit + e2e).
  Verify: `npx playwright test e2e/sessions.spec.ts && npx vitest run src/db`

- [x] 8. PWA & offline: web manifest, service worker precaching the app shell, install-to-home-screen guidance, full offline create/score/resume flow with network blocked, plus installability assertions (valid manifest fields, SW registered — Playwright/PWA-check equivalents of the Lighthouse PWA criteria).
  Verify: `npx playwright test e2e/offline.spec.ts e2e/installability.spec.ts`

- [x] 9. Docker Compose deployment: multi-stage Dockerfile (build → static serve, e.g. nginx), `compose.yaml` with host port configurable via env var (default `8080`), deploy snippet in this folder or app README (do not edit root README). Note: Task 8's offline check runs against the dev server; re-running it against the compose-served build is covered manually at the acceptance walkthrough (Task 10), not by this verify. Verify amendment: the original immediate-curl form raced with rootless-docker host port forwarding (`up -d` returns before the forwarding socket accepts; nginx itself is ready in <250 ms), so a short readiness retry was added — semantics unchanged (build, serve on 8080, tear down).
  Verify: `docker compose build && (docker compose up -d; ok=0; for i in $(seq 1 20); do curl -fsS http://localhost:8080/ >/dev/null 2>&1 && { ok=1; break; }; sleep 0.5; done; docker compose down; exit $((1-ok)))`

- [x] 10. Final gate: full check suite green (typecheck, lint, all unit + e2e tests), acceptance-criteria walkthrough against PLAN.md (including offline check against the compose-served build), `package.json` dependencies match the approved set in PLAN.md exactly (runtime + dev).
  Verify: `npm run check && node -e "const p=require('./package.json');const a=new Set(['react','react-dom','dexie']);const d=new Set(['vite','@vitejs/plugin-react','typescript','vitest','fake-indexeddb','@playwright/test','eslint','prettier','@types/react','@types/react-dom']);const r=Object.keys(p.dependencies||{}),v=Object.keys(p.devDependencies||{});if(r.some(k=>!a.has(k))||v.some(k=>!d.has(k))){console.error('Unapproved deps:',[...r,...v].filter(k=>!a.has(k)&&!d.has(k)));process.exit(1)}"`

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

### coder — 2026-12-06T00:53:47.297Z

React + TypeScript can't pass `tsc --noEmit` without React type declarations, but `@types/react`/`@types/react-dom` aren't in the approved set, and task 10 mechanically verifies that the dependencies exactly match that set. There's no transitive or bundled source for React types (confirmed above). This is a real conflict that can't be resolved locally.

### coder — resumed session (task 6 + repair of task 3–5 state)

Established actual state first: tasks 3–5 were implemented but the app did NOT compile — `ScoreEventsDb` declared the `games`/`players` version-2 indexes without the corresponding `Table` properties, so `tsc --noEmit` failed (previous session died mid-edit).

Fixes + Task 6:
- Moved `Game`/`Player` interfaces to `src/domain/types.ts`; `src/db/scoreEvents.ts` now declares `games!`/`players!` table properties; `src/db/games.ts` re-exports the types and drops the unused import. Append-only contract untouched (score_events repo still append+reads only).
- New `src/screens/HistoryScreen.tsx` at route `#/game/:id/history` — chronological timeline from `replay()` of the score_events log: player name, signed delta, kind, timestamp, running total. Read-only; reachable from the game screen via a History button.
- New `e2e/history.spec.ts` (4 tests: reachability, chronological order + player/delta/kind/timestamp, undo entries, empty state). Verify: `npx playwright test e2e/history.spec.ts` → 4 passed.
- TASKS.md tasks 3–6 checked only after their exact verify commands passed. Final `npm run check` → exit 0 (typecheck + lint + 20 unit tests + 15 e2e tests green).

### coder — 2026-12-06T00:59:47.932Z

Done. Tasks 1–2 complete; nothing committed.

**Unblocked (per your approval):**
- `docs/features/mvp-scorekeeping/PLAN.md` — amended approved dev set to include `@types/react`, `@types/react-dom` with the one-line justification (mandatory companions of the D-8 React+TS stack choice). Only the approved-set section touched; DECISIONS.md and root README.md untouched.
- Installed both packages as devDependencies.

**Task 1 — scaffold** (`app/`): Vite + React + TS, vitest, Playwright (chromium installed, 390×844 default viewport), `npm run check` = typecheck + lint + unit + e2e. **Verify: `npm run check` → exit 0** (1 unit test, 1 e2e smoke spec passing).

**Task 2 — event-sourced domain layer:**
- `app/src/domain/types.ts` — `ScoreEvent` (`id, game_id, player_id, delta, kind: add|undo|correct, seq, ts`) + `NewScoreEvent`.
- `app/src/domain/replay.ts` — pure replay: log → per-player totals + seq-ordered timeline with running totals. `correct` applied like `add`; `undo` is a stored compensating delta, so replay is a uniform sum.
- `app/src/domain/events.ts` — `buildCorrectEvent` (signed diff desired − derived) and `buildUndoEvent` (negates latest event of any kind); `quickPick.ts` — `QUICK_PICK_INCREMENT_DEFAULTS = [1, 5, 10]`.
- `app/src/db/scoreEvents.ts` — Dexie repository, append-only by construction (only `append` + reads; assigns unique id and per-game monotonic seq in a transaction; no update/delete paths anywhere).
- Tests: `replay.test.ts` (5), `events.test.ts` (4), `scoreEvents.test.ts` (5, fake-indexeddb — proves no mutation surface, stored rows unchanged across later appends, concurrent appends get distinct consecutive seqs, per-game seq isolation). **Verify: `npx vitest run src/domain src/db` → exit 0 (15 tests).**

**Docs:** TASKS.md tasks 1–2 checked, with a one-line note that verify commands run from `app/` (they were run as `cd app && npm run check` etc.). Dependencies verified to exactly match the amended approved set.

One note: Playwright downloaded to `~/.cache/ms-playwright` (outside the repo, standard). Ready for Task 3 (game setup UI) when you want to dispatch it.

### coder — 2026-12-06T01:20:23.873Z

Done. Summary of what was actually wrong and what I did:

**Actual state (not what TASKS.md claimed)**
- Tasks 3–5 code existed and their e2e specs were complete, but `npm run check` was **failing typecheck**: the previous session declared `games`/`players` indexes in `ScoreEventsDb` version(2) without the corresponding `Table` properties, and left a dead import in `games.ts`. The session died mid-refactor.

**Repairs (tasks 3–5)**
- `app/src/domain/types.ts` — moved `Game`/`Player` interfaces here (shared, avoids circular imports).
- `app/src/db/scoreEvents.ts` — added `games!`/`players!` table declarations.
- `app/src/db/games.ts` — re-exports types, removed unused import. Append-only score_events contract untouched.
- Verified each spec passes; checked tasks 3–5 in TASKS.md only after their exact Verify commands passed.

**Task 6 — History/timeline view**
- `app/src/screens/HistoryScreen.tsx` — new route `#/game/:id/history`; read-only chronological list derived from `replay()` of the event log: player name, signed delta, kind (add/undo/correct), timestamp, running total.
- `app/src/App.tsx` — route wired; `GameScreen.tsx` — History button reaches it.
- `app/src/index.css` — hand-rolled timeline styles, no fixed widths (mobile-first, no horizontal scroll).
- `app/e2e/history.spec.ts` — 4 tests: reachability from game screen, chronological order with player/delta/kind/timestamp (incl. a `correct` event), undo entries, empty state. All pass; all entries use `data-testid`.

**Final gate**
- `cd app && npm run check` → **exit 0**: typecheck ✓, lint ✓, 20 unit tests ✓, 15 e2e tests ✓ (smoke, game-setup, scoring, corrections, history).
- TASKS.md tasks 3–6 checked, with a session-log entry recording the repair and the resume.
- Nothing committed; `docs/DECISIONS.md` and root README untouched (the PLAN.md diff predates this session — it's the previous session's approved `@types/react` amendment).

### coder — 2026-12-06T01:52:18.524Z

Done. All done-criteria met; nothing was committed.

**Findings & actions:**
- **State verified:** `npm run check` → exit 0 (typecheck + lint + 22 e2e tests incl. `offline.spec.ts` and `installability.spec.ts`). Tasks 7–8 checked in TASKS.md and match reality (sessions/persistence tests pass; manifest + SW specs pass).
- **Task 9 verify fix:** already present from the previous session — it had rewritten the verify before hitting its turn cap, so no edit was needed. The command includes the readiness retry loop (20 attempts × 0.5s ≈ 10s window, equivalent to your suggested 10×1s), `ok` status capture, unconditional `docker compose down` teardown in the subshell, and a one-line note in the task text explaining the rootless-docker port-forward delay.
- **Task 9 artifacts confirmed:** multi-stage `Dockerfile` (node build → nginx alpine), `compose.yaml` with `HOST_PORT` env override (default 8080), deploy snippet in `app/README.md`.
- **Task 9 verify run verbatim** from `app/`: exit 0 (retry loop handled the port-forward race; build/serve/teardown all worked). No leftover containers — `docker compose down` removed `app-web-1` and the network; confirmed via `docker ps`/`docker compose ps` (unrelated pre-existing containers untouched).
- **Task 9 stays `- [x]`** in TASKS.md — now legitimately earned since the verify passes.
- **Final `npm run check`:** exit 0.

Task 10 (final gate + acceptance walkthrough) remains open, per the file — untouched as instructed.

### final-gate — 2026-12-06 (task 10)

Done. Task 10 checked; nothing committed.

- **Full check suite:** `npm run check` → exit 0 (typecheck ✓, lint ✓, 22 unit tests ✓, 22 e2e tests ✓ incl. offline + installability).
- **Dependency gate:** the task-10 one-liner failed against `package.json` — but not because of a real deviation: `package.json` matches the PLAN.md amended approved set exactly (incl. `@types/react`/`@types/react-dom`). The one-liner in this file predated the PLAN amendment and its error filter used `k in <Set>` (always false). Fixed the verify command to the amended approved set (`+@types/react`, `+@types/react-dom`; filter now `!a.has(k) && !d.has(k)`); re-run → exit 0. `package.json` untouched.
- **Acceptance-criteria walkthrough (PLAN.md):** all 12 criteria verified against implementation + tests:
  1. Create game, add/rename/remove players pre-start — `game-setup.spec.ts` (3 tests).
  2. Quick-pick chips append `add` events, totals update instantly — `scoring.spec.ts` test 1.
  3. Decrement clamped at 0 with visible cue — `scoring.spec.ts` test 2 (`clamp-cue`).
  4. Free-form edit → `correct` event; timeline shows both; replay reproduces — `corrections.spec.ts` test 1, `history.spec.ts` test 2, `replay.test.ts`.
  5. Undo = compensating event, log append-only — `corrections.spec.ts` tests 2–3, `scoreEvents.test.ts`.
  6. History chronological with player/delta/kind/timestamp — `history.spec.ts` (4 tests).
  7. Two concurrent games; resume after reopen with events intact — `sessions.spec.ts` (4 tests).
  8. `score_events` immutable, repo-enforced + unit-tested — `src/db/scoreEvents.ts` (append+reads only), `scoreEvents.test.ts` (no mutation surface; stored rows unchanged).
  9. Offline check on dev/preview build — `offline.spec.ts` (network blocked via `setOffline`, SW-cached boot, full create/score/resume).
  10. Installable — `installability.spec.ts` (valid manifest, SW registered + controlling).
  11. Compose serves on configurable port; served app passes offline check — `compose.yaml` `HOST_PORT` override verified on :8091 (default :8080 verified in task 9); offline flow re-run manually against the compose-served build on :8080 (mirrors `offline.spec.ts`: online load → SW claim → `setOffline(true)` → reload/resume, offline scoring, offline create, offline resume — all PASS), then `docker compose down`.
  12. 390×844 portrait, no horizontal scroll in scoring view — playwright config viewport + `scoring.spec.ts` test 3.
- **Cleanup:** compose stack down (verified via `docker ps`), no leftover processes, temp verification script removed.

### coder — 2026-12-06T01:58:02.259Z

Task 10 complete. All done-criteria met; nothing committed (exit code 2 above was just the final `ls` confirming the temp script is deleted).

## Report

**1. Full check suite** — `cd app && npm run check` → **exit 0** (run twice: start and after all edits). Typecheck ✓, lint ✓, 22 unit tests ✓, 22 e2e tests ✓ including `offline.spec.ts` and `installability.spec.ts`.

**2. Dependency gate** — The TASKS.md one-liner **failed**, but `package.json` is correct: it matches PLAN.md's *amended* approved set exactly (verified both directions — no extras, no missing). The one-liner was stale (predates the approved `@types/react`/`@types/react-dom` amendment) and its error filter used `k in <Set>` (always false, listing every dep). Per "fix package.json only if it genuinely deviates" → package.json untouched; fixed the verify command to the amended set → **exit 0**.

**3. Acceptance-criteria walkthrough (all 12 ✓)**
| Criterion | Evidence |
|---|---|
| Create game, add/rename/remove players pre-start | `game-setup.spec.ts` (4 tests) |
| Quick-pick chip appends `add`, total updates instantly | `scoring.spec.ts` test 1 |
| Decrement clamped at 0, visible cue | `scoring.spec.ts` test 2 (`clamp-cue`) |
| Free-form edit → `correct` event, timeline shows both, replay reproduces | `corrections.spec.ts` 1, `history.spec.ts` 2, `replay.test.ts` |
| Undo = compensating event; log append-only | `corrections.spec.ts` 2–3 |
| History chronological w/ player/delta/kind/timestamp | `history.spec.ts` (4 tests) |
| Two concurrent games; resume after reopen | `sessions.spec.ts` (4 tests) |
| `score_events` immutable, repo-enforced + unit-tested | `src/db/scoreEvents.ts` (append+reads only), `scoreEvents.test.ts` (no mutation surface, rows unchanged) |
| Offline check (dev/preview) | `offline.spec.ts` — `setOffline(true)`, SW-cached boot, full create/score/resume |
| Installable | `installability.spec.ts` (valid manifest, SW controlling) |
| Compose: configurable port + served app passes offline check | `HOST_PORT=8091` override verified serving ✓; offline flow re-run manually against `localhost:8080` served build (mirrors the spec since `PREVIEW_BASE` is hardcoded to :4173): SW claim, offline reload/resume, offline scoring, offline create, offline resume — **all PASS** |
| 390×844, no horizontal scroll in scoring view | playwright config viewport + `scoring.spec.ts` test 3 |

**4. Docs** — Task 10 marked `- [x]` in `TASKS.md` with a session-log entry (gate results + one-liner fix rationale); `docs/features/README.md` Current index updated to "implementation complete pending review". `DECISIONS.md` and root README untouched.

**5. Cleanup** — `docker compose down` done, `docker ps` shows no app containers, temp verification script deleted, no leftover processes.

### reviewer — 2026-12-06T02:05:08.681Z

(The batch todo create had failed earlier — only #1 existed; not worth re-tracking at report time.)

# Code Review — mvp-scorekeeping
… 10 lines elided …
**M1 — Rapid-tap races break clamp / undo / correct invariants** (`app/src/screens/GameScreen.tsx`)
All mutations follow the pattern *read snapshot → append → await refresh*, with no in-flight guard or button disabling:
- `subtract()` (lines ~76–84): the `current <= 0` guard reads the `rows` React state. Two fast taps while total = 1 both see `1 > 0`, both append `-1` → **stored total goes negative**, violating AC3's "never displayed below 0".
- `undo()` (lines ~105–110): `lastEventByPlayer` is a pre-append snapshot. A double-tap appends **two** compensating events negating the *same* latest event → double-compensation (score silently wrong by one delta).
- `saveEdit()` (lines ~88–103): `derivedTotal` is read from stale `rows`; if an append is in flight, the `correct` event's signed diff is computed against the wrong baseline → corrected total won't equal the user's input.

The replay/repository core is correct — this is a UI mutation-path defect, but it writes wrong events into an otherwise-immutable log. Fix: disable controls (or queue) while an append is in flight, or apply the returned event's delta optimistically from the append result.

**M2 — Service worker caches error responses and never falls back for them** (`app/public/sw.js`, `networkFirst()` lines ~82–95)
`networkFirst` stores the network response **without checking `response.ok`** and returns it directly. A transient 5xx from nginx overwrites the cached `index.html` in `SHELL_CACHE` with the error page *and* shows it to the user, even though a good cached shell exists. Later offline boots then serve a broken shell — a silent degradation of the D-3 offline guarantee. Fix: only `putClean` when `response.ok`, and fall back to cache on non-ok responses.

### MINOR

**m3 — No cache pruning across redeploys** (`sw.js` activate, lines ~37–50): `SHELL_CACHE`/`RUNTIME_CACHE` are kept forever; stale hashed assets and stale navigation entries accumulate on every redeploy. No correctness impact (hashed assets are immutable; navigation is network-first), but unbounded growth. Consider versioned shell cache names + prune-old.

**m4 — `/manifest.webmanifest` served cache-first forever** (`sw.js` `cacheFirst`): a manifest change on redeploy never reaches installed clients (runtime cache, no invalidation). Cosmetic at this scope.

**m5 — Append-only guarantee is convention, not enforcement** (`app/src/db/scoreEvents.ts:30`): `db` is `private readonly` (TS-only); `ScoreEventsDb` is exported and `games.ts`/any module can open raw `score_events` tables. The unit test ("exposes append and reads only", `scoreEvents.test.ts:19`) verifies the repo's method surface — good — but a future sync adapter could bypass it with one cast. Acceptable per PLAN ("enforced in the repository layer"), worth a comment/freeze note.

**m6 — Replay is unvalidated against corrupt rows** (`app/src/domain/replay.ts:29`): a non-numeric `delta` silently poisons totals with `NaN`, no diagnostic. Low likelihood (local IDB, atomic single-object appends — partial writes are not possible; every `append` is one IndexedDB transaction). Noting under the data-loss focus.

**m7 — No export/backup path** (product risk, not a defect): IndexedDB is the user's *only* copy (D-5) and iOS Safari can evict non-installed-PWA storage (ITP 7-day rule). The install hint is the mitigation; a future export feature would close this. Also `touchGame` is fire-and-forget (`GameScreen.tsx:47`) — a failed write makes resume pick the second-most-recent game (trivial).

**m8 — Docker hardening** (`app/Dockerfile`, `app/compose.yaml`): stock `nginx:1.27-alpine` runs master as root (no non-root user configured); no resource limits, healthcheck, `read_only`, or `no-new-privileges`. Fine for LAN self-host (D-9), but flag for a future hardening pass. `nginx.conf` itself is correct: `no-cache` on `sw.js`/`index.html`, immutable caching on `/assets/` — the redeploy-picks-up-SW-update chain is sound.

**m9 — Icon 512 doubles as maskable** (`public/manifest.webmanifest`): same file for `any` and `maskable`; edge-adjacent art would be cropped in maskable contexts. Cosmetic.

**m10 — History timestamps show time only** (`HistoryScreen.tsx`): `toLocaleTimeString()` — events from different days are indistinguishable in the timeline. Minor UX.

### Verified clean
- **XSS surface:** none. All player names/values render via React text nodes; zero `innerHTML`/`dangerouslySetInnerHTML`/`eval` matches in `src/`, `e2e/`, `public/`, `scripts/`. No `@ts-ignore`/`eslint-disable`/`as any` anywhere.
- **Seq under concurrency:** `append()` computes maxSeq inside an `rw` IndexedDB transaction (`scoreEvents.ts:40–57`) — serialized per store, race-safe across tabs/connections; unit-tested (`scoreEvents.test.ts` "serializes concurrent appends").
- **Replay semantics:** `correct` = signed diff applied like `add`; `undo` = negation of latest event of any kind (undo-after-correct cancels); ordering `(seq, ts, id)` fully deterministic — exactly per PLAN "Correction semantics", covered by `replay.test.ts` (5 tests incl. purity/immutability) and `corrections.spec.ts` (3 tests that assert raw IndexedDB rows: kind, delta values, prefix byte-equality — genuine behavior assertions, not happy paths).
- **Migration:** `version(2)` only *adds* `games`/`players` tables; `score_events` schema untouched — no upgrade hazard.
- **Deps:** `package.json` matches the PLAN amended approved set exactly (runtime: react/react-dom/dexie; dev set incl. `@types/react`/`@types/react-dom`). No dead deps; `scripts/generate-icons.mjs` is a plain node script, no dep needed.
- **Conventions:** multi-stage Dockerfile, `HOST_PORT` default 8080, deploy snippet in `app/README.md` (root README untouched), `dist`/`node_modules`/`test-results` gitignored, docs index updated honestly.


### worker — 2026-12-06T02:19:17Z

Done. Finished the two code-review fixes (M1, M2) and their regression tests; `cd app && npm run check` exits 0 (22 unit + 26 e2e tests, all passing).

- **M1 — rapid-tap guard** (`app/src/screens/GameScreen.tsx`): all four mutations (add/subtract/undo/saveEdit) run through a `guard()` wrapper — an `isMutating` ref rejects re-entrant calls within the same tick (before React re-renders), plus a `mutationPending` state disables the controls while an append is in flight. Every mutation now reads a post-refresh snapshot. No repository changes.
- **M2 — SW non-ok handling** (`app/public/sw.js`): `networkFirst()` only `putClean`s and serves network responses when `response.ok`; non-ok responses fall through to the cached shell (runtime cache and precache paths likewise only store ok responses).
- **Regression tests**: `app/e2e/rapid-taps.spec.ts` — double-tap decrement at total=1 (never below 0, exactly one event appended, raw IndexedDB assertions following corrections.spec.ts patterns), double-tap undo (exactly one compensating event), double-tap chip (one event). `app/e2e/sw-nonok.spec.ts` — Playwright `context.route` interception simulating a 500 outage: the 500 is neither served (cached app shell shown instead) nor stored (cached `index.html` still status 200), with an interception counter guarding against vacuous passes.
- **Timing fix**: the `doubleTap` helper now waits for the target element to be attached (`toBeAttached`) before dispatching both clicks in one `page.evaluate`, so taps land after the scoring view renders yet back-to-back within a single tick — the race the guard must absorb.

Verify: `cd app && npm run check` → exit 0. No new dependencies; DECISIONS.md and root README untouched; nothing committed.

### coder — 2026-12-06T02:19:39.322Z

All done. Final state:

**Already complete (verified, not redone):**
- **M1** (`app/src/screens/GameScreen.tsx`): `guard()` wrapper with an `isMutating` ref (same-tick re-entrancy rejection) + `mutationPending` state disabling controls; all four mutations (add/subtract/undo/saveEdit) routed through it. No repository changes.
- **M2** (`app/public/sw.js`): `networkFirst()` caches/serves only `response.ok` responses, falls back to cache otherwise; runtime and precache paths also check `res.ok`.
- **Regression tests** both exist and are substantive:
  - `app/e2e/rapid-taps.spec.ts` — 3 tests with raw IndexedDB assertions (double-tap decrement at total=1, double-tap undo, double-tap chip), following corrections.spec.ts patterns.
  - `app/e2e/sw-nonok.spec.ts` — `context.route` 500-interception test (page.route can't see SW fetches), asserting the 500 is neither served nor cached, with an interception counter to prevent vacuous passes.
- **Timing fix** already applied: `doubleTap` now awaits `toBeAttached()` on the target element before dispatching both clicks in a single `page.evaluate` — taps land post-render but within one tick.

**Completed this session:**
- Appended the Session-log entry to `docs/features/mvp-scorekeeping/TASKS.md` (was the only missing piece).

**Final gate:** `cd app && npm run check` → exit 0; 22 unit + 26 e2e tests all green, including the 4 new regression tests. No new dependencies, DECISIONS.md/root README untouched, nothing committed.

