# keep-screen-on — Screen Wake Lock while the app is open

## Why

A scoreboard left face-up on a table or stand dims and sleeps mid-game — the
worst possible failure for the app's primary use. The user's stated wish:
"force a screen to stay on while this web-app is open." The Screen Wake Lock
API is the platform-native mechanism (no dependency, D-8 policy):
`navigator.wakeLock.request('screen')` returns a sentinel that keeps the
screen awake while the page is visible. The lock is AUTO-RELEASED when the
page becomes hidden (tab backgrounded, app closed) — normal sleep resumes
automatically — and is re-acquired on `visibilitychange` → visible. Battery
impact is acceptable: the lock only holds while the page is visible.

Verified platform facts (research baseline — no further citation needed):

- Support: Chrome/Android 84+, Firefox 126+, Safari macOS/iOS tabs 16.4+.
  On iOS/iPadOS, home-screen web apps (installed PWA, standalone display —
  this app's `manifest.webmanifest` is `"display": "standalone"`) only from
  **iOS 18.4** (WebKit bug 254545, fixed March 2025). On iOS 16.4–18.3
  standalone, `request()` RESOLVES but the screen still sleeps — there is no
  reliable feature test for this case.
- Requires a secure context (HTTPS/localhost) — the self-hosted
  Cloudflare-tunnel deployment (D-24) and dev localhost both qualify.
- No fallback hacks (video-loop etc.) recommended.
- The lock prevents auto-dim/auto-lock only — the user's power button / OS
  sleep still overrides it (by design; a scoreboard app must not be able to
  trap the device).

## What

Acquire a screen wake lock **app-wide, automatically, while the page is
visible** — no toggle, no status UI, no settings entry (D-15 deferred a
general settings screen; the user asked for none). Every failure path
degrades silently: the app must never crash or block scoring on a wake-lock
problem.

### 1. Where acquisition lives

A new hook `useScreenWakeLock()` in `app/src/hooks/` (beside
`useDialogSheet.ts`), called **once in `app/src/App.tsx`** — app-wide
(Home, New Game, Templates, Game, History), matching the stated wish "while
this web-app is open". `App` is mounted once at the root, so the lock
survives route changes with no re-acquire churn (the hook's effect has `[]`
deps; `useHashRoute` re-renders App but never remounts it). Alternatives
considered and rejected:

- **GameScreen-only** — rejected: narrower than the stated wish; history
  viewing on the porch is the same exposure.
- **main.tsx / outside React** — rejected: no lifecycle/cleanup integration
  with the app mount; the hook pattern keeps it co-located and testable.
- **StrictMode note**: dev double-mount runs start → stop → start; the
  controller's stop/start is idempotent, so this is safe (no double lock, no
  leak).

### 2. Lifecycle contract (the design)

- **Mount (app load, visible)**: feature-detect on the DEPS object —
  `deps.wakeLock` present, NOT `"wakeLock" in navigator`: in Chromium
  `wakeLock` is a getter on `Navigator.prototype`, so the `in` check stays
  true even when the getter yields `undefined` (reviewer N2); the hook
  passes `navigator.wakeLock`, and its `undefined` is what makes the no-op
  path work. Then `deps.wakeLock.request("screen")`. If the document is
  hidden at load, skip until visible.
- **Page hidden**: the browser auto-releases the lock — NO code runs; normal
  sleep resumes automatically. Do NOT call `release()` on hidden: the
  sentinel may already be released, and `release()` on a released sentinel
  rejects.
- **`visibilitychange` → visible**: re-acquire (the hidden transition
  released the sentinel; a fresh `request()` is required).
- **Unmount**: remove the listener; release the sentinel if still held
  (guarded by the sentinel's `released` property), swallowing release
  rejections.
- **Race**: unmount while `request()` is in flight → when it resolves,
  release the sentinel immediately (no orphan lock).
- **Failure handling**: `request()` can reject (unsupported type, hidden
  document, browser policy) — catch and IGNORE silently. Feature detection
  absent → no-op. The app boots and scores identically on every path.
- **Types**: TypeScript 6.0's `lib.dom` ships `WakeLock`,
  `WakeLockSentinel` (`released`, `release()`, `release` event), and
  `WakeLockType = "screen"` — no ambient declarations needed.

### 3. Testability — pure DI controller (vitest runs in `environment: "node"`)

The repo's vitest config (`vite.config.ts`) is node-environment with no DOM
and no React testing library, so the acquire/release/re-acquire logic is
extracted into a **dependency-injected pure controller** (no React, no
direct globals) — the same pure-logic-beside-tests pattern as `domain/`:

```ts
// app/src/hooks/useScreenWakeLock.ts (one file: controller + thin hook)
interface WakeLockDeps {
  wakeLock?: { request(type: WakeLockType): Promise<WakeLockSentinel> };
  document: {
    visibilityState: DocumentVisibilityState;
    addEventListener(type: "visibilitychange", fn: () => void): void;
    removeEventListener(type: "visibilitychange", fn: () => void): void;
  };
}
createWakeLockController(deps): { start(): void; stop(): void };
```

`useScreenWakeLock()` is a thin wrapper: `useEffect(() => { const c =
createWakeLockController({ wakeLock: navigator.wakeLock, document });
c.start(); return () => c.stop(); }, [])`. Unit tests in
`src/hooks/useScreenWakeLock.test.ts` (covered by the vitest include
`src/**/*.test.ts`) with mock sentinel/dependency objects:

- acquires on `start()` when visible; no-op when `wakeLock` is absent;
  silent on `request()` rejection (no throw escapes).
- re-acquires on visibilitychange → visible after a hidden auto-release;
  does NOT double-request while a lock is already held; visibilitychange →
  visible while `request()` is IN FLIGHT → no second request (the
  in-flight guard must cover the hidden-transition race, not just
  `stop()` — reviewer S1).
- `stop()` releases a held sentinel; is a no-op (no rejected `release()`
  call) after an auto-release; removes the visibilitychange listener.
- race: `stop()` while `request()` is in flight → the resolved sentinel is
  released immediately.

### 4. E2E strategy (`app/e2e/wake-lock.spec.ts`)

Playwright cannot truly background a page, so the spec installs a fake
`navigator.wakeLock` via `page.addInitScript` (records request/release
calls; a mutable `document.visibilityState` via `Object.defineProperty` +
dispatched `visibilitychange` events):

- lock requested on load (one `request("screen")` call);
- hidden → visible transition triggers a SECOND request (re-acquire). The
  mock MUST simulate the browser's auto-release: when `visibilityState`
  flips to hidden, the fake sentinel's `released` is set to `true`
  (reviewer S1 — otherwise the controller's "never double-request while
  held" guard correctly skips re-acquisition and the test fails by
  construction);
- `navigator.wakeLock` absent → app boots, scoring works (degrade
  silently). Simulating absence needs prototype-level redefinition
  (reviewer N2): `Object.defineProperty(Navigator.prototype, "wakeLock",
  { get: () => undefined, configurable: true })` in the init script —
  plain `delete`/assignment cannot remove a prototype getter;
- `request()` rejects → app boots, scoring works (a chip tap still appends).

Real-device manual check (human task): on Android/Chrome and an iOS 18.4+
home-screen PWA, the screen stays awake during scoring; pressing the device
power button still sleeps it (OS override intact).

### 5. iOS 16.4–18.3 standalone caveat — no status affordance (decision)

On iOS 16.4–18.3 installed-PWA standalone mode, `request()` resolves but the
screen still sleeps (WebKit bug 254545), and there is NO reliable feature
test for it. Decision: **no warning, badge, or toggle** — treat as
best-effort. Rationale: (1) the user explicitly wanted no UI ("force a
screen to stay on" — automatic); (2) any warning would be UA-sniffing
guesswork with false positives on working devices (erodes trust in the one
signal users get); (3) the failure mode is benign — the app behaves like any
ordinary web page; (4) D-15 deferred a general settings screen — this
feature must not reintroduce one. If users report the iOS gap, a future
opt-in hint keyed on OS-version + `display-mode: standalone` detection is
the follow-up (resolved: deferred by decision, not built now).

### 6. Migration strategy

**None.** No data, no schema, no service-worker change (`public/sw.js`
untouched — the API is a runtime browser capability, not an asset), no
manifest change. Zero CSS, zero new dependencies (D-8).

## Files touched (complete list)

- `app/src/hooks/useScreenWakeLock.ts` — NEW: controller + hook.
- `app/src/hooks/useScreenWakeLock.test.ts` — NEW: controller unit tests.
- `app/src/App.tsx` — one `useScreenWakeLock()` call at the top of the
  component (before the route matcher).
- `app/e2e/wake-lock.spec.ts` — NEW: e2e spec with the init-script mock.
- Nothing else. No screens, no CSS, no sw.js, no manifest, no DECISIONS.md
  edit as part of implementation (draft entry below for later approval).

## Out of scope

- Manual on/off toggle, status indicator, or any settings screen (user wish:
  none; D-15 deferral stands).
- iOS 16.4–18.3 standalone detection/warning (no reliable feature test;
  best-effort only — §5).
- Fallback hacks (video-loop, silent audio, etc.) — platform API or nothing.
- Other wake-lock types (none apply to a scoreboard).
- Battery/thermal policy beyond the platform's own (auto-release on hidden
  is the battery story).
- sw.js / manifest / installability changes.

## Acceptance criteria

- [ ] While the app is open and visible, a screen wake lock is requested
      app-wide (one request per visible session); returning from hidden
      re-acquires automatically — proven by controller unit tests (mocked
      wakeLock) and the e2e init-script mock.
- [ ] No UI surface is added: no toggle, badge, hint, or settings entry
      (App.tsx gains exactly one hook call; no screen/CSS diffs).
- [ ] Every failure path degrades silently: unsupported browser (no
      `navigator.wakeLock`), `request()` rejection, `release()` rejection —
      the app boots and scoring/history/templates are unaffected (e2e-proven
      for both the absent-API and rejecting paths).
- [ ] The lock is released on unmount when held; `release()` is never
      attempted on an auto-released sentinel; an in-flight request that
      resolves after unmount is released immediately (unit-proven).
- [ ] StrictMode double-mount is safe (start → stop → start yields exactly
      one held lock).
- [ ] Manual device check: the screen stays awake during scoring on a
      supported device (Android Chrome; iOS 18.4+ home-screen PWA), and the
      device power button still sleeps it.
- [ ] `npm run check` green in `app/`.

## Proposed DECISIONS.md entry (draft — record on approval; number assigned at record time)

`- D-<n> <date> — Keep-screen-on adopted: automatic app-wide Screen Wake
Lock (navigator.wakeLock.request('screen') in a DI controller + useScreen-
WakeLock hook called once from App.tsx) — NO toggle/status UI (user wish;
D-15 settings deferral stands); re-acquire on visibilitychange → visible;
browser auto-releases on hidden (no release() on that path); silent degrade
on every failure (unsupported/rejected → app unaffected); iOS 16.4–18.3
standalone treated best-effort (WebKit bug 254545 — request() resolves but
screen sleeps, no reliable feature test; warning deferred rather than ship
UA-sniffing guesswork). Rejected: GameScreen-only scope (narrower than the
stated wish), video-loop-style fallbacks (hacks), status indicator (no
reliable feature test to key it on). Deferred: iOS-caveat hint, per-screen
scoping.`

## Open questions

None. All prior items are resolved:

1. **App-wide vs. game-screen-only acquisition** — RESOLVED: app-wide, per
   the locked scope ("fully automatic while the page is visible") and the
   stated wish ("while this web-app is open").
2. **iOS 16.4–18.3 caveat hint** — RESOLVED (deferred by decision): no
   reliable feature test exists; a future opt-in hint keyed on OS version +
   `display-mode: standalone` detection is the follow-up if users report
   the gap (§5).
3. **Manual device verification** — not an open question: a human hardware
   task (TASKS task 4), correctly scoped.
