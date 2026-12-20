// keep-screen-on PLAN §3: controller unit tests with mock sentinel/dep
// objects (vitest runs in environment: "node" — no DOM, no React testing
// library, hence the DI controller under test instead of the hook).
import { describe, expect, it } from "vitest";

import {
  createWakeLockController,
  type WakeLockDeps,
} from "./useScreenWakeLock";

/** Let pending microtasks (promise callbacks) run. */
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

interface MockSentinelState {
  released: boolean;
  releases: number;
}

interface MockSentinel {
  sentinel: WakeLockSentinel;
  state: MockSentinelState;
}

function createMockSentinel(opts: { rejectRelease?: boolean } = {}): MockSentinel {
  const state: MockSentinelState = { released: false, releases: 0 };
  const sentinel = {
    get released() {
      return state.released;
    },
    release: () => {
      state.releases += 1;
      state.released = true;
      return opts.rejectRelease
        ? Promise.reject(new Error("release rejected (mock)"))
        : Promise.resolve();
    },
  };
  return { sentinel: sentinel as unknown as WakeLockSentinel, state };
}

interface PendingRequest {
  resolve(sentinel: WakeLockSentinel): void;
  reject(error: Error): void;
}

interface MockWakeLock {
  wakeLock: NonNullable<WakeLockDeps["wakeLock"]>;
  /** One entry per request("screen") call, in order. */
  requests: WakeLockType[];
  /** Manually-resolvable promises, in request order ("manual" mode only). */
  pending: PendingRequest[];
  /** Sentinels handed out by resolved requests ("resolve" mode only). */
  issued: MockSentinel[];
}

/** "resolve": request() resolves immediately with a fresh mock sentinel.
 * "reject": request() rejects (browser-policy path).
 * "manual": request() stays pending until the test settles it (race tests). */
function createMockWakeLock(mode: "resolve" | "reject" | "manual" = "resolve"): MockWakeLock {
  const requests: WakeLockType[] = [];
  const pending: PendingRequest[] = [];
  const issued: MockSentinel[] = [];
  const wakeLock = {
    request: (type: WakeLockType): Promise<WakeLockSentinel> => {
      requests.push(type);
      if (mode === "reject") {
        return Promise.reject(new Error("wake lock denied (mock)"));
      }
      if (mode === "manual") {
        return new Promise<WakeLockSentinel>((resolve, reject) => {
          pending.push({ resolve, reject });
        });
      }
      const mock = createMockSentinel();
      issued.push(mock);
      return Promise.resolve(mock.sentinel);
    },
  };
  return {
    wakeLock: wakeLock as unknown as NonNullable<WakeLockDeps["wakeLock"]>,
    requests,
    pending,
    issued,
  };
}

interface MockDocument {
  document: WakeLockDeps["document"];
  setVisibility(state: DocumentVisibilityState): void;
  fireVisibilityChange(): void;
  listenerCount(): number;
}

function createMockDocument(initial: DocumentVisibilityState = "visible"): MockDocument {
  const listeners = new Set<() => void>();
  const doc = {
    visibilityState: initial,
    addEventListener: (_type: "visibilitychange", fn: () => void) => {
      listeners.add(fn);
    },
    removeEventListener: (_type: "visibilitychange", fn: () => void) => {
      listeners.delete(fn);
    },
  };
  return {
    document: doc as unknown as WakeLockDeps["document"],
    setVisibility(state) {
      doc.visibilityState = state;
    },
    fireVisibilityChange() {
      for (const fn of [...listeners]) fn();
    },
    listenerCount: () => listeners.size,
  };
}

describe("createWakeLockController", () => {
  it("acquires a screen lock on start() when visible", () => {
    const wakeLock = createMockWakeLock();
    const doc = createMockDocument();
    const controller = createWakeLockController({
      wakeLock: wakeLock.wakeLock,
      document: doc.document,
    });

    controller.start();

    expect(wakeLock.requests).toEqual(["screen"]);
    expect(wakeLock.issued).toHaveLength(1);
    expect(wakeLock.issued[0].state.released).toBe(false);
  });

  it("waits for visible when the document is hidden at start()", () => {
    const wakeLock = createMockWakeLock();
    const doc = createMockDocument("hidden");
    const controller = createWakeLockController({
      wakeLock: wakeLock.wakeLock,
      document: doc.document,
    });

    controller.start();
    expect(wakeLock.requests).toHaveLength(0);

    doc.setVisibility("visible");
    doc.fireVisibilityChange();
    expect(wakeLock.requests).toEqual(["screen"]);
  });

  it("is a no-op when wakeLock is absent (unsupported browser)", () => {
    const doc = createMockDocument();
    const controller = createWakeLockController({ document: doc.document });

    controller.start();
    doc.fireVisibilityChange(); // visible — still no-op, must not throw
    controller.stop();
    // No wakeLock to call — reaching here without a throw is the assertion.
  });

  it("swallows request() rejections silently", async () => {
    const wakeLock = createMockWakeLock("reject");
    const doc = createMockDocument();
    const controller = createWakeLockController({
      wakeLock: wakeLock.wakeLock,
      document: doc.document,
    });

    controller.start();
    await flush(); // the rejection lands here — an unhandled rejection would fail the test

    expect(wakeLock.requests).toEqual(["screen"]);
    // Silent degradation: a later visible transition may retry, nothing throws.
    doc.fireVisibilityChange();
    await flush();
    expect(wakeLock.requests).toHaveLength(2);
  });

  it("re-acquires on visibilitychange → visible after the hidden auto-release", async () => {
    const wakeLock = createMockWakeLock();
    const doc = createMockDocument();
    const controller = createWakeLockController({
      wakeLock: wakeLock.wakeLock,
      document: doc.document,
    });
    controller.start();
    await flush(); // request() promise settles → sentinel held
    expect(wakeLock.requests).toHaveLength(1);

    // Hidden transition: no controller action; the browser auto-releases.
    doc.setVisibility("hidden");
    doc.fireVisibilityChange();
    expect(wakeLock.requests).toHaveLength(1); // no release()/request() on hidden
    wakeLock.issued[0].state.released = true; // simulate the browser's auto-release

    doc.setVisibility("visible");
    doc.fireVisibilityChange();
    expect(wakeLock.requests).toHaveLength(2); // fresh request() is required
    expect(wakeLock.issued[1].state.released).toBe(false);
  });

  it("does not double-request while a lock is already held", async () => {
    const wakeLock = createMockWakeLock();
    const doc = createMockDocument();
    const controller = createWakeLockController({
      wakeLock: wakeLock.wakeLock,
      document: doc.document,
    });
    controller.start();
    await flush(); // sentinel genuinely held (not just in flight)

    doc.fireVisibilityChange(); // still visible, sentinel held
    doc.fireVisibilityChange();
    expect(wakeLock.requests).toHaveLength(1);
  });

  it("ignores visibilitychange → visible while a request is in flight (reviewer S1)", () => {
    const wakeLock = createMockWakeLock("manual");
    const doc = createMockDocument();
    const controller = createWakeLockController({
      wakeLock: wakeLock.wakeLock,
      document: doc.document,
    });
    controller.start(); // request #1 in flight
    expect(wakeLock.requests).toHaveLength(1);

    // Hidden-transition race: hidden, then visible again — all before
    // request #1 resolves. The in-flight guard must suppress every re-acquire.
    doc.fireVisibilityChange(); // visible while in flight
    doc.setVisibility("hidden");
    doc.fireVisibilityChange();
    doc.setVisibility("visible");
    doc.fireVisibilityChange();
    expect(wakeLock.requests).toHaveLength(1);

    // Once the in-flight request resolves, the lock is held normally.
    const mock = createMockSentinel();
    wakeLock.pending[0].resolve(mock.sentinel);
    // (Resolution is async; the next test step covers the held state.)
    expect(wakeLock.requests).toHaveLength(1);
  });

  it("stop() releases a held sentinel and removes the listener", async () => {
    const wakeLock = createMockWakeLock();
    const doc = createMockDocument();
    const controller = createWakeLockController({
      wakeLock: wakeLock.wakeLock,
      document: doc.document,
    });
    controller.start();
    await flush(); // sentinel held before stop()
    expect(doc.listenerCount()).toBe(1);

    controller.stop();

    expect(wakeLock.issued[0].state.releases).toBe(1);
    expect(wakeLock.issued[0].state.released).toBe(true);
    expect(doc.listenerCount()).toBe(0);
    // Listener gone: a stray visibilitychange no longer re-acquires.
    doc.fireVisibilityChange();
    expect(wakeLock.requests).toHaveLength(1);
  });

  it("stop() after an auto-release makes no release() call", async () => {
    const wakeLock = createMockWakeLock();
    const doc = createMockDocument();
    const controller = createWakeLockController({
      wakeLock: wakeLock.wakeLock,
      document: doc.document,
    });
    controller.start();
    await flush(); // sentinel held before the auto-release

    // Hidden auto-released the sentinel; stop() must NOT call release()
    // (release() on a released sentinel rejects).
    wakeLock.issued[0].state.released = true;
    controller.stop();

    expect(wakeLock.issued[0].state.releases).toBe(0);
  });

  it("swallows release() rejections", async () => {
    const doc = createMockDocument();
    const wakeLock = createMockWakeLock("manual");
    const controller = createWakeLockController({
      wakeLock: wakeLock.wakeLock,
      document: doc.document,
    });
    controller.start();
    const rejecting = createMockSentinel({ rejectRelease: true });
    wakeLock.pending[0].resolve(rejecting.sentinel);
    await flush();

    controller.stop(); // release() rejects here — must not throw or leak
    await flush(); // an unhandled rejection would fail the test

    expect(rejecting.state.releases).toBe(1);
  });

  it("releases a sentinel that resolves after stop() (unmount race)", async () => {
    const wakeLock = createMockWakeLock("manual");
    const doc = createMockDocument();
    const controller = createWakeLockController({
      wakeLock: wakeLock.wakeLock,
      document: doc.document,
    });
    controller.start(); // request in flight

    controller.stop(); // unmount lands before the request resolves

    const mock = createMockSentinel();
    wakeLock.pending[0].resolve(mock.sentinel);
    await flush();

    // No orphan lock: the late-resolving sentinel is released immediately.
    expect(mock.state.releases).toBe(1);
    expect(mock.state.released).toBe(true);
  });

  it("StrictMode-style start → stop → start yields exactly one held lock", async () => {
    const wakeLock = createMockWakeLock("manual");
    const doc = createMockDocument();
    const controller = createWakeLockController({
      wakeLock: wakeLock.wakeLock,
      document: doc.document,
    });

    controller.start(); // request #1 in flight
    controller.stop(); // dev double-mount cleanup
    controller.start(); // remount — in-flight guard suppresses a second request

    const mock = createMockSentinel();
    wakeLock.pending[0].resolve(mock.sentinel);
    await flush();

    expect(wakeLock.requests).toHaveLength(1);
    expect(mock.state.released).toBe(false); // the one held lock
    expect(mock.state.releases).toBe(0); // nothing released it
    expect(doc.listenerCount()).toBe(1);
  });
});