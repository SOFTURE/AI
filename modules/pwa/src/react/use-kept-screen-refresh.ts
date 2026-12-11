"use client";

import { useEffect, useRef } from "react";

import { createKeptScreenClock, watchKeptScreenRefresh, type KeptScreenClock } from "./kept-screen-refresh.js";

/** The tab's clock, shared by every screen: the skew between the device and the server is a fact of the tab. */
let keptScreenClock: KeptScreenClock = createKeptScreenClock();

/** Starts the tab's clock afresh (tests). */
export function resetKeptScreenClockForTest(): void {
  keptScreenClock = createKeptScreenClock();
}

export interface KeptScreenRefreshOptions {
  /** When the server rendered the screen, in epoch milliseconds: read on the server (`Date.now()`). */
  readonly renderedAt: number;
  /** Asks the server for the screen's data again, in place: `() => router.refresh()` in Next.js. */
  readonly refresh: () => void;
  /** `KEPT_SCREEN_STALE_MS` (30 s) by default. */
  readonly staleAfterMs?: number;
}

/**
 * Re-reads a screen's data in place when the client router showed it from a kept copy older than `staleAfterMs`
 * (Next's `experimental.staleTimes.dynamic`). Mount it inside each screen (the page segment, not a shared layout), so
 * every showing of the screen, a return included, is checked.
 */
export function useKeptScreenRefresh({ renderedAt, refresh, staleAfterMs }: KeptScreenRefreshOptions): void {
  const latestRefresh = useRef(refresh);
  useEffect(() => {
    latestRefresh.current = refresh;
  }, [refresh]);

  useEffect(
    () =>
      watchKeptScreenRefresh({
        renderedAt,
        refresh: () => latestRefresh.current(),
        clock: keptScreenClock,
        isOnline: () => navigator.onLine,
        now: () => Date.now(),
        document,
        staleAfterMs,
      }),
    [renderedAt, staleAfterMs],
  );
}
