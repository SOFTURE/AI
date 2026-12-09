import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  announceInstalledApp,
  FOREGROUND_REFRESH_MS,
  KEPT_PAGE_REFRESH_KEY,
  KEPT_PAGE_STALE_MS,
  resetKeptNavigationForTest,
  takeKeptNavigation,
  watchKeptPageRefresh,
  type WatchKeptPageRefreshOptions,
} from "@softure-ai/pwa/react";
import { KEPT_PAGE_TIMING } from "@softure-ai/pwa";

const RENDERED_AT = 1_765_000_000_000;

function fakeDocument() {
  const listeners = new Set<() => void>();
  const document = {
    visibilityState: "visible" as DocumentVisibilityState,
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  };
  return {
    document: document as unknown as WatchKeptPageRefreshOptions["document"],
    listeners,
    show(state: DocumentVisibilityState) {
      document.visibilityState = state;
      listeners.forEach((listener) => listener());
    },
  };
}

function fakeStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
}

function watch(overrides: Partial<WatchKeptPageRefreshOptions> & { now: () => number }) {
  const page = fakeDocument();
  const refresh = vi.fn();
  const storage = fakeStorage();
  const stop = watchKeptPageRefresh({ renderedAt: RENDERED_AT, isDrawnFromKeptPage: false, refresh, isOnline: () => true, storage, document: page.document, ...overrides });
  return { page, refresh, storage, stop };
}

describe("watchKeptPageRefresh", () => {
  it("refreshes a page drawn from the kept copy, rendered 30 s or more ago, once", () => {
    const { refresh, storage } = watch({ now: () => RENDERED_AT + KEPT_PAGE_STALE_MS });

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(storage.values.get(KEPT_PAGE_REFRESH_KEY)).toBe(String(RENDERED_AT));
  });

  it("leaves a page the network just answered as it is", () => {
    const { refresh } = watch({ now: () => RENDERED_AT + KEPT_PAGE_STALE_MS - 1 });

    expect(refresh).not.toHaveBeenCalled();
  });

  it("asks nothing offline", () => {
    const { refresh, storage } = watch({ now: () => RENDERED_AT + 10 * KEPT_PAGE_STALE_MS, isOnline: () => false });

    expect(refresh).not.toHaveBeenCalled();
    expect(storage.values.size).toBe(0);
  });

  it("never refreshes the same render twice in a tab, so a refresh the server cannot answer never loops", () => {
    const storage = fakeStorage({ [KEPT_PAGE_REFRESH_KEY]: String(RENDERED_AT) });

    const { refresh } = watch({ now: () => RENDERED_AT + 10 * KEPT_PAGE_STALE_MS, storage });

    expect(refresh).not.toHaveBeenCalled();
  });

  it("refreshes another render even after an older one was refreshed", () => {
    const storage = fakeStorage({ [KEPT_PAGE_REFRESH_KEY]: String(RENDERED_AT - 1) });

    const { refresh } = watch({ now: () => RENDERED_AT + KEPT_PAGE_STALE_MS, storage });

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("still refreshes once when the browser refuses storage", () => {
    const refusing = {
      getItem: () => {
        throw new DOMException("refused", "SecurityError");
      },
      setItem: () => {
        throw new DOMException("refused", "SecurityError");
      },
    };

    const { refresh, page } = watch({ now: () => RENDERED_AT + FOREGROUND_REFRESH_MS, storage: refusing });
    page.show("visible");

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("works without storage", () => {
    const { refresh } = watch({ now: () => RENDERED_AT + KEPT_PAGE_STALE_MS, storage: null });

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("refreshes a page back in the foreground five minutes after its render, not sooner", () => {
    let now = RENDERED_AT + 1000;
    const { refresh, page } = watch({ now: () => now });

    now = RENDERED_AT + FOREGROUND_REFRESH_MS - 1;
    page.show("visible");
    expect(refresh).not.toHaveBeenCalled();

    now = RENDERED_AT + FOREGROUND_REFRESH_MS;
    page.show("hidden");
    expect(refresh).not.toHaveBeenCalled();
    page.show("visible");
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("stops listening when cleaned up", () => {
    let now = RENDERED_AT;
    const { refresh, page, stop } = watch({ now: () => now });

    stop();
    now = RENDERED_AT + FOREGROUND_REFRESH_MS;
    page.show("visible");

    expect(page.listeners.size).toBe(0);
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("watchKeptPageRefresh: the worker's mark", () => {
  it("refreshes a page the worker marked as kept at once, however fresh its render", () => {
    const { refresh } = watch({ now: () => RENDERED_AT + 1000, isDrawnFromKeptPage: true });

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("asks nothing offline for a marked page either", () => {
    const { refresh } = watch({ now: () => RENDERED_AT + 1000, isDrawnFromKeptPage: true, isOnline: () => false });

    expect(refresh).not.toHaveBeenCalled();
  });

  it("never refreshes a marked render twice in a tab (a refresh answered by a hard navigation)", () => {
    const storage = fakeStorage({ [KEPT_PAGE_REFRESH_KEY]: String(RENDERED_AT) });

    const { refresh } = watch({ now: () => RENDERED_AT + 1000, isDrawnFromKeptPage: true, storage });

    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("watchKeptPageRefresh: the app's own bounds and note", () => {
  it("takes the app's stale age, foreground age and storage key", () => {
    let now = RENDERED_AT + 999;
    const storage = fakeStorage();
    const { refresh, page } = watch({ now: () => now, staleAfterMs: 1000, foregroundRefreshMs: 2000, storageKey: "app:note", storage });

    expect(refresh).not.toHaveBeenCalled();
    now = RENDERED_AT + 2000;
    page.show("visible");

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(storage.values.get("app:note")).toBe(String(RENDERED_AT));
    expect(storage.values.has(KEPT_PAGE_REFRESH_KEY)).toBe(false);
  });

  it("refreshes at the app's stale age on open", () => {
    const { refresh } = watch({ now: () => RENDERED_AT + 1000, staleAfterMs: 1000 });

    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

describe("takeKeptNavigation", () => {
  beforeEach(() => {
    resetKeptNavigationForTest();
  });

  function timing(names: readonly string[] | null) {
    const entries = names === null ? [] : [{ serverTiming: names.map((name) => ({ name })) } as unknown as PerformanceEntry];
    return { getEntriesByType: () => entries };
  }

  it("reads the worker's mark on the navigation, once per document", () => {
    const marked = timing(["cache", KEPT_PAGE_TIMING]);

    expect(takeKeptNavigation(marked)).toBe(true);
    expect(takeKeptNavigation(marked)).toBe(false);
  });

  it("a page the network answered has no mark", () => {
    expect(takeKeptNavigation(timing(["db"]))).toBe(false);
  });

  it("a browser without navigation timing answers no mark", () => {
    expect(takeKeptNavigation(timing(null))).toBe(false);
  });
});

describe("announceInstalledApp", () => {
  it("tells the active worker that the app runs as the installed app", async () => {
    const postMessage = vi.fn();

    await announceInstalledApp({ isInstalledApp: true, container: { ready: Promise.resolve({ active: { postMessage } }) } });

    expect(postMessage).toHaveBeenCalledWith({ type: "installed-app" });
  });

  it("a browser tab says nothing, so it keeps the network first", async () => {
    const postMessage = vi.fn();

    await announceInstalledApp({ isInstalledApp: false, container: { ready: Promise.resolve({ active: { postMessage } }) } });

    expect(postMessage).not.toHaveBeenCalled();
  });

  it("does nothing without a service worker or an active one", async () => {
    await expect(announceInstalledApp({ isInstalledApp: true, container: null })).resolves.toBeUndefined();
    await expect(announceInstalledApp({ isInstalledApp: true, container: { ready: Promise.resolve({ active: null }) } })).resolves.toBeUndefined();
  });
});
