"use client";

import { useEffect, useRef } from "react";

import { isInstalledApp } from "./device.js";
import { announceInstalledApp, takeKeptNavigation, watchKeptPageRefresh } from "./kept-page-refresh.js";

export interface KeptPageRefreshOptions {
  /** When the server rendered the page, in epoch milliseconds: read on the server (`Date.now()` in the layout). */
  readonly renderedAt: number;
  /** Asks the server for the page's data again, in place: `() => router.refresh()` in Next.js. */
  readonly refresh: () => void;
  /** `FOREGROUND_REFRESH_MS` (5 minutes) by default. */
  readonly foregroundRefreshMs?: number;
  /** `KEPT_PAGE_STALE_MS` (30 s) by default. */
  readonly staleAfterMs?: number;
}

function readSessionStorage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    // A browser that refuses storage: the refresh runs without its note.
    return null;
  }
}

/**
 * The page side of `openInstalledAppFromKeptPage`: tells the worker that the app runs installed, and refreshes the
 * page's data in place when the worker opened it from its kept copy, or when it comes back to the foreground after a
 * while. Mount it once in the root layout of the screens the worker keeps.
 */
export function useKeptPageRefresh({ renderedAt, refresh, foregroundRefreshMs, staleAfterMs }: KeptPageRefreshOptions): void {
  const latestRefresh = useRef(refresh);
  useEffect(() => {
    latestRefresh.current = refresh;
  }, [refresh]);

  useEffect(() => {
    const container = "serviceWorker" in navigator ? navigator.serviceWorker : null;
    announceInstalledApp({ isInstalledApp: isInstalledApp(), container }).catch((error: unknown) => {
      console.error("Service worker: telling it the app runs installed failed", error);
    });
  }, []);

  useEffect(
    () =>
      watchKeptPageRefresh({
        renderedAt,
        isDrawnFromKeptPage: takeKeptNavigation(performance),
        refresh: () => latestRefresh.current(),
        isOnline: () => navigator.onLine,
        now: () => Date.now(),
        storage: readSessionStorage(),
        document,
        foregroundRefreshMs,
        staleAfterMs,
      }),
    [renderedAt, foregroundRefreshMs, staleAfterMs],
  );
}
