import { useEffect } from "react";

/** Dependency surface for the wake-lock controller (keep-screen-on PLAN §3):
 * the browser's `navigator.wakeLock` (optional — absence is the silent
 * no-op path) plus the minimal document surface the lifecycle needs. The
 * DI shape exists because the repo's vitest runs in `environment: "node"`
 * (no DOM, no React testing library) — the whole acquire/re-acquire/release
 * state machine is tested here with mock sentinel/dependency objects, the
 * same pure-logic-beside-tests pattern as `domain/`. */
export interface WakeLockDeps {
  wakeLock?: { request(type: WakeLockType): Promise<WakeLockSentinel> };
  document: {
    visibilityState: DocumentVisibilityState;
    addEventListener(type: "visibilitychange", fn: () => void): void;
    removeEventListener(type: "visibilitychange", fn: () => void): void;
  };
}

/** Pure Screen Wake Lock controller implementing the keep-screen-on PLAN §2
 * lifecycle:
 *
 * - start() while visible → `wakeLock.request("screen")`; hidden at start →
 *   wait for the first visibilitychange → visible.
 * - Hidden transition: the browser AUTO-RELEASES the sentinel — no code runs
 *   on that path (release() on a released sentinel rejects).
 * - visibilitychange → visible → re-acquire, but never while a lock is held
 *   OR a request is in flight (the in-flight guard covers the
 *   hidden-transition race, reviewer S1).
 * - stop(): remove the listener; release only a still-held sentinel (guard
 *   on `sentinel.released`, rejections swallowed). A request still in flight
 *   when stop() lands is released immediately when it resolves — no orphan
 *   lock.
 * - Every failure path degrades silently: feature-detect is on the deps
 *   object (NOT `"wakeLock" in navigator` — a prototype getter yielding
 *   undefined keeps `in` true, reviewer N2); request()/release() rejections
 *   are caught and ignored. The app must never crash or block scoring on a
 *   wake-lock problem.
 *
 * StrictMode double-mount safe: start → stop → start yields exactly one
 * held lock (stop/start are idempotent; an in-flight request from the first
 * start is either blocked-superseded or released by the stopped guard). */
export function createWakeLockController(deps: WakeLockDeps): {
  start(): void;
  stop(): void;
} {
  let sentinel: WakeLockSentinel | null = null;
  let inflight = false;
  let stopped = true; // start() clears; stop() before start() stays safe

  function onVisibilityChange(): void {
    // Hidden transition: do NOTHING — the browser auto-releases the
    // sentinel and normal sleep resumes (PLAN §2).
    if (deps.document.visibilityState === "visible") acquire();
  }

  function acquire(): void {
    const wakeLock = deps.wakeLock;
    if (!wakeLock || stopped || inflight) return;
    // Never double-request while a lock is held or a request is in flight.
    if (sentinel && !sentinel.released) return;
    inflight = true;
    try {
      wakeLock.request("screen").then(onAcquired, onFailed);
    } catch {
      // request() threw synchronously — treat like a rejection.
      inflight = false;
    }
  }

  function onAcquired(acquired: WakeLockSentinel): void {
    inflight = false;
    if (stopped) {
      // Race: unmount while request() was in flight — release immediately
      // so no orphan lock survives (PLAN §2).
      releaseNow(acquired);
      return;
    }
    sentinel = acquired;
  }

  function onFailed(): void {
    // request() can reject (unsupported type, hidden document, browser
    // policy) — degrade silently (PLAN §2).
    inflight = false;
  }

  function releaseNow(s: WakeLockSentinel): void {
    if (s.released) return; // auto-released already — release() would reject
    try {
      void s.release().catch(() => {
        // release() rejection: ignore silently (PLAN §2).
      });
    } catch {
      // Synchronous throw from release(): ignore silently.
    }
  }

  return {
    start(): void {
      stopped = false;
      deps.document.addEventListener("visibilitychange", onVisibilityChange);
      if (deps.document.visibilityState === "visible") acquire();
    },
    stop(): void {
      stopped = true;
      deps.document.removeEventListener(
        "visibilitychange",
        onVisibilityChange,
      );
      if (sentinel) {
        releaseNow(sentinel);
        sentinel = null;
      }
    },
  };
}

/** App-wide keep-screen-on (keep-screen-on feature): call ONCE from App.tsx,
 * before the route matcher. App mounts once at the root, so the lock survives
 * route changes with no re-acquire churn (effect deps `[]`). Silent no-op on
 * unsupported browsers and every failure path. */
export function useScreenWakeLock(): void {
  useEffect(() => {
    const controller = createWakeLockController({
      // Feature detection happens on this value inside the controller:
      // `undefined` (absent API) is the no-op path (reviewer N2).
      wakeLock: navigator.wakeLock,
      document,
    });
    controller.start();
    return () => controller.stop();
  }, []);
}