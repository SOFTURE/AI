import { describe, expect, it, vi } from "vitest";

import {
  createKeptScreenClock,
  getScreenAgeMs,
  KEPT_SCREEN_STALE_MS,
  noteScreenRender,
  watchKeptScreenRefresh,
  type WatchKeptScreenRefreshOptions,
} from "@softure-ai/pwa/react";

const SERVER_NOW = 1_765_000_000_000;
const HOUR = 3_600_000;

function fakeDocument(state: DocumentVisibilityState = "visible") {
  const listeners = new Set<() => void>();
  const document = {
    visibilityState: state,
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  };
  return {
    document: document as unknown as WatchKeptScreenRefreshOptions["document"],
    listeners,
    show(next: DocumentVisibilityState) {
      document.visibilityState = next;
      listeners.forEach((listener) => listener());
    },
  };
}

describe("the age of a kept screen", () => {
  it("is 0 for the first render a clock sees, whatever the clocks say", () => {
    const clock = createKeptScreenClock();
    noteScreenRender(clock, SERVER_NOW, SERVER_NOW + HOUR);
    expect(getScreenAgeMs(clock, SERVER_NOW, SERVER_NOW + HOUR)).toBe(0);
  });

  it("is the device's time since the render minus the smallest gap seen", () => {
    const clock = createKeptScreenClock();
    noteScreenRender(clock, SERVER_NOW, SERVER_NOW + 900);
    noteScreenRender(clock, SERVER_NOW + 10_000, SERVER_NOW + 10_400);
    expect(clock.gapMs).toBe(400);
    expect(getScreenAgeMs(clock, SERVER_NOW, SERVER_NOW + 40_400)).toBe(40_000);
  });

  it("keeps the smaller gap when a later render arrives late", () => {
    const clock = createKeptScreenClock();
    noteScreenRender(clock, SERVER_NOW, SERVER_NOW - HOUR + 200);
    noteScreenRender(clock, SERVER_NOW + 1000, SERVER_NOW - HOUR + 3000);
    expect(clock.gapMs).toBe(-HOUR + 200);
  });

  it("is 0 for a render the clock has not seen yet", () => {
    expect(getScreenAgeMs(createKeptScreenClock(), SERVER_NOW, SERVER_NOW + 5000)).toBe(0);
  });

  it("is never negative", () => {
    const clock = createKeptScreenClock();
    noteScreenRender(clock, SERVER_NOW, SERVER_NOW + 500);
    expect(getScreenAgeMs(clock, SERVER_NOW + 2000, SERVER_NOW + 600)).toBe(0);
  });
});

describe("watchKeptScreenRefresh", () => {
  function watch(overrides: Partial<WatchKeptScreenRefreshOptions> & Pick<WatchKeptScreenRefreshOptions, "clock" | "renderedAt" | "now">) {
    const refresh = vi.fn();
    const visibility = fakeDocument();
    const stop = watchKeptScreenRefresh({ refresh, isOnline: () => true, document: visibility.document, ...overrides });
    return { refresh, stop, visibility };
  }

  /** A clock that saw a fresh render with a device an hour ahead of the server and 300 ms of latency. */
  function seenClock() {
    const clock = createKeptScreenClock();
    noteScreenRender(clock, SERVER_NOW, SERVER_NOW + HOUR + 300);
    return clock;
  }

  it("leaves a fresh screen alone, even with a device an hour ahead", () => {
    const clock = createKeptScreenClock();
    const { refresh } = watch({ clock, renderedAt: SERVER_NOW, now: () => SERVER_NOW + HOUR + 300 });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("refreshes a copy 30 s old once, and not one 29 s old", () => {
    const clock = seenClock();
    const young = watch({ clock, renderedAt: SERVER_NOW, now: () => SERVER_NOW + HOUR + 300 + 29_000 });
    expect(young.refresh).not.toHaveBeenCalled();
    const old = watch({ clock, renderedAt: SERVER_NOW, now: () => SERVER_NOW + HOUR + 300 + KEPT_SCREEN_STALE_MS });
    expect(old.refresh).toHaveBeenCalledTimes(1);
    const again = watch({ clock, renderedAt: SERVER_NOW, now: () => SERVER_NOW + HOUR + 300 + 60_000 });
    expect(again.refresh).not.toHaveBeenCalled();
  });

  it("takes its own stale time", () => {
    const { refresh } = watch({ clock: seenClock(), renderedAt: SERVER_NOW, now: () => SERVER_NOW + HOUR + 300 + 5000, staleAfterMs: 5000 });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("asks nothing offline", () => {
    const { refresh } = watch({ clock: seenClock(), renderedAt: SERVER_NOW, now: () => SERVER_NOW + HOUR + 60_000, isOnline: () => false });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("waits for a hidden screen to be shown, then refreshes it once", () => {
    const refresh = vi.fn();
    const visibility = fakeDocument("hidden");
    watchKeptScreenRefresh({ clock: seenClock(), renderedAt: SERVER_NOW, now: () => SERVER_NOW + HOUR + 60_000, refresh, isOnline: () => true, document: visibility.document });
    expect(refresh).not.toHaveBeenCalled();
    visibility.show("visible");
    visibility.show("hidden");
    visibility.show("visible");
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("refreshes a fresh screen that turns old while hidden when it is shown again", () => {
    let now = SERVER_NOW + HOUR + 300;
    const clock = seenClock();
    const { refresh, visibility } = watch({ clock, renderedAt: SERVER_NOW, now: () => now });
    expect(refresh).not.toHaveBeenCalled();
    now += 45_000;
    visibility.show("visible");
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("stops listening when cleaned up", () => {
    const { stop, visibility } = watch({ clock: seenClock(), renderedAt: SERVER_NOW, now: () => SERVER_NOW + HOUR + 300 });
    expect(visibility.listeners.size).toBe(1);
    stop();
    expect(visibility.listeners.size).toBe(0);
  });
});
