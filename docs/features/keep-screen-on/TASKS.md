# Tasks — keep-screen-on

Work top-down. A task is DONE only when its verify command passes.
No design gate: the feature adds ZERO UI (PLAN §5) — nothing to prototype.

- [x] 1. Wake-lock controller + hook: NEW
       `app/src/hooks/useScreenWakeLock.ts` — dependency-injected pure
       `createWakeLockController(deps)` (deps: optional `wakeLock`-like with
       `request(type)`, minimal document-like with `visibilityState` +
       add/removeEventListener for `visibilitychange`; returns
       `{ start(), stop() }`) implementing the PLAN §2 lifecycle: feature-
       detect on `deps.wakeLock` presence (absent → no-op; NOT `"wakeLock"
       in navigator` — a prototype getter returning undefined keeps `in`
       true, reviewer N2), acquire on start when visible (hidden at
       load → wait for visible), re-acquire on visibilitychange → visible
       (never double-request while held OR while a request is in flight —
       reviewer S1), NO release() on hidden (browser
       auto-releases; release() on a released sentinel rejects), stop()
       releases only a still-held sentinel (guard on `sentinel.released`,
       swallow rejections) + removes the listener, in-flight request that
       resolves after stop() is released immediately. `request()`/`release()`
       rejections are caught and ignored silently everywhere. Thin React
       wrapper `useScreenWakeLock()` (useEffect []-deps: start, cleanup
       stop). Types come from TS 6.0 lib.dom (WakeLock/WakeLockSentinel/
       WakeLockType — no ambient declarations). Unit tests NEW
       `app/src/hooks/useScreenWakeLock.test.ts` with mock sentinel/dep
       objects: acquire-on-start; no-op when wakeLock absent; silent on
       request() rejection; re-acquire on visible after hidden; no
       double-request while held; visibilitychange → visible while
       request() is in flight → no second request (reviewer S1); stop()
       releases held sentinel; stop() after auto-release makes no
       release() call; listener removed on stop; unmount-during-request
       race releases the resolved sentinel; StrictMode-style
       start→stop→start yields exactly one held lock.
  Verify: cd app && npx vitest run src/hooks/useScreenWakeLock.test.ts

- [x] 2. Wire app-wide: `app/src/App.tsx` — call `useScreenWakeLock()` once
       at the top of the component (before the route matcher; App mounts
       once at the root so the lock survives route changes with no
       re-acquire churn). No screen, CSS, sw.js, or manifest changes.
  Verify: cd app && npm run build

- [x] 3. E2E: NEW `app/e2e/wake-lock.spec.ts` — `page.addInitScript` installs
       a fake `navigator.wakeLock` (records `request("screen")`/`release()`
       calls; mutable `document.visibilityState` via Object.defineProperty +
       dispatched `visibilitychange` events — Playwright cannot truly
       background a page, so the mock drives the transitions). The mock MUST
       simulate the browser's auto-release: when visibilityState flips to
       hidden, set the fake sentinel's `released = true` (reviewer S1 —
       otherwise the controller's held-lock guard skips re-acquisition and
       case (b) fails by construction). Cases: (a) one request on load;
       (b) hidden → visible triggers a SECOND request (re-acquire; the
       mock's auto-release on hidden makes the controller see the sentinel
       as released); (c) `navigator.wakeLock` absent → app boots and a chip
       tap still scores (degrade silently) — simulate absence via
       `Object.defineProperty(Navigator.prototype, "wakeLock", { get: () =>
       undefined, configurable: true })` (reviewer N2 — prototype getter;
       delete/assignment cannot remove it); (d) `request()` rejects → app
       boots and scoring still works.
  Verify: cd app && npm run test:e2e -- e2e/wake-lock.spec.ts

- [ ] 4. Manual device check (human): on Android/Chrome and an iOS 18.4+
       home-screen PWA install, the screen stays awake during scoring on the
       game screen; pressing the device power button still sleeps it (OS
       override intact); backgrounding the tab/app resumes normal sleep
       automatically. iOS 16.4–18.3 standalone: best-effort (known WebKit
       limitation — no action required if it sleeps).
  Verify: manual — real devices only (no automated equivalent)

- [x] 5. Final gate: full check (typecheck + lint + unit + full e2e suite —
       the existing specs prove scoring/boot are unaffected).
  Verify: cd app && npm run check

## Session log

<!-- Subagent tool `feature: "docs/features/keep-screen-on"` appends result blocks here. -->

### coder — 2026-12-19T23:35:29.320Z

Now let me check main.tsx (StrictMode affects e2e request counts), TS lib.dom WakeLock types, and the eslint config:

### coder — completed run

Implemented tasks 1–3 + 5 per PLAN (task 4 manual device-check left for the user).

- Task 1 ✓ `npx vitest run src/hooks/useScreenWakeLock.test.ts` — 12/12 passed
  (acquire-on-start, hidden-at-load, absent-API no-op, request-rejection silent,
  re-acquire after hidden auto-release, no double-request while held, in-flight
  guard reviewer S1, stop releases held + removes listener, no release() after
  auto-release, release-rejection swallowed, unmount race releases late sentinel,
  StrictMode start→stop→start = exactly one held lock).
- Task 2 ✓ `npm run build` — App.tsx gains exactly one `useScreenWakeLock()`
  call before the route matcher; tsc + vite build green.
- Task 3 ✓ `npm run test:e2e -- e2e/wake-lock.spec.ts` — 4/4 passed. Spec runs
  against the PRODUCTION preview (:4173, `PREVIEW_BASE`, same pattern as the PWA
  specs): StrictMode effect double-invocation is dev-only, so prod mounts App
  once and case (a)'s "one request on load" holds exactly (dev would yield two,
  both handled silently). Mock auto-releases the sentinel on hidden (reviewer
  S1); absent-API via prototype-getter redefinition (reviewer N2).
- Task 5 ✓ `npm run check` — exit 0: typecheck + lint + unit + full e2e suite
  (107 passed, starting-score included).
- Files touched: `app/src/hooks/useScreenWakeLock.ts` (new),
  `app/src/hooks/useScreenWakeLock.test.ts` (new), `app/src/App.tsx` (one hook
  call), `app/e2e/wake-lock.spec.ts` (new). No other source/CSS/sw/manifest
  changes; DECISIONS.md untouched.

### coder — 2026-12-19T23:56:52.687Z

Done. All automatable tasks complete, `npm run check` green.

## Final report

**Files changed**
- `app/src/hooks/useScreenWakeLock.ts` — NEW: DI pure `createWakeLockController(deps)` + thin `useScreenWakeLock()` hook (PLAN §2/§3 exactly as specified)
- `app/src/hooks/useScreenWakeLock.test.ts` — NEW: 12 controller unit tests
- `app/src/App.tsx` — one `useScreenWakeLock()` call before the route matcher (only change)
- `app/e2e/wake-lock.spec.ts` — NEW: 4 e2e cases with the init-script mock
- `docs/features/keep-screen-on/TASKS.md` — boxes 1, 2, 3, 5 checked + session log entry

**Verify results per task**
1. Controller + hook + tests — `npx vitest run src/hooks/useScreenWakeLock.test.ts` → **12/12 passed**
2. App wiring — `npm run build` → **green** (tsc accepts the real `document`/`navigator.wakeLock` structurally; no ambient decls needed)
3. E2E — `npm run test:e2e -- e2e/wake-lock.spec.ts` → **4/4 passed** (load request; hidden→visible re-acquire with mock auto-release; absent-API boot+score; rejecting request boot+score)
5. Final gate — `npm run check` → **exit 0** (typecheck + lint + unit + full e2e: **107 passed**, starting-score tests included)

**Deviations / implementation notes**
- **E2E targets the production preview (:4173, `PREVIEW_BASE`)** rather than the dev server. Rationale: StrictMode effect double-invocation is dev-only, so dev would record **two** requests on load (both caught silently — consistent with the known environment fact), breaking case (a)'s "one request on load" as written. Prod mounts App once. This follows the existing PWA-spec pattern (installability/offline). All four plan cases pass as written; no plan text contradicted.
- Test-side microtask fixes only (awaiting promise settlement before assertions); controller behavior matches the plan with no workarounds.
- Two reviewer points implemented as specified: N2 (feature-detect on `deps.wakeLock` value, absent-API e2e via prototype-getter redefinition) and S1 (in-flight guard + mock auto-release on hidden).

**git status** — only expected files: my five above, plus the pre-existing uncommitted starting-score feature (helpers.ts, db/, domain/, screens/, starting-score.spec.ts, its docs folder) left untouched. DECISIONS.md not modified. Nothing committed.

**Manual step left for you (TASKS task 4)** — real-device check: on Android/Chrome and an iOS 18.4+ home-screen PWA install, the screen stays awake during scoring; the device power button still sleeps it; backgrounding resumes normal sleep. iOS 16.4–18.3 standalone is best-effort (known WebKit bug, no action needed if it sleeps).

