// A screen the client router shows from its kept copy (Next's `staleTimes`) re-reads its data in place once the copy
// is old. The router keeps a visited screen for minutes and asks nothing while it does; this measures the copy's age
// from the server's render stamp without trusting the device's clock, and asks for the refresh once.

/** A kept screen this old (device time, skew removed) re-reads its data when it is shown. */
export const KEPT_SCREEN_STALE_MS = 30_000;

/** What the tab has learnt about its screens: the smallest device-minus-server gap seen, and the renders refreshed. */
export interface KeptScreenClock {
  /** The smallest `now - renderedAt` seen; `null` before the first render. */
  gapMs: number | null;
  readonly refreshed: Set<number>;
}

/** A clock with nothing seen yet. */
export function createKeptScreenClock(): KeptScreenClock {
  return { gapMs: null, refreshed: new Set() };
}

/**
 * Notes a render shown at `now`: its gap lowers the clock's when smaller. A fresh render arrives about one latency
 * after its stamp, so the smallest gap is the skew between the clocks plus the shortest latency.
 */
export function noteScreenRender(clock: KeptScreenClock, renderedAt: number, now: number): void {
  const gap = now - renderedAt;
  if (clock.gapMs === null || gap < clock.gapMs) clock.gapMs = gap;
}

/** How old a render is on the device's clock with the skew removed; 0 before the clock has seen any render. */
export function getScreenAgeMs(clock: KeptScreenClock, renderedAt: number, now: number): number {
  if (clock.gapMs === null) return 0;
  return Math.max(0, now - renderedAt - clock.gapMs);
}

export interface WatchKeptScreenRefreshOptions {
  /** When the server rendered the screen shown, in epoch milliseconds (`Date.now()` in a server component). */
  readonly renderedAt: number;
  /** Asks the server for the screen's data again, in place (`router.refresh`). */
  readonly refresh: () => void;
  readonly clock: KeptScreenClock;
  readonly isOnline: () => boolean;
  readonly now: () => number;
  readonly document: Pick<Document, "addEventListener" | "removeEventListener" | "visibilityState">;
  /** `KEPT_SCREEN_STALE_MS` by default. */
  readonly staleAfterMs?: number;
}

/**
 * Watches one showing of a screen: notes its render on the clock, then refreshes it once, now or when the document is
 * shown again, if its copy is `staleAfterMs` old. Offline or hidden it asks nothing; one render is refreshed at most
 * once per clock, so a refresh that brings the same render back never loops. Returns the clean-up.
 */
export function watchKeptScreenRefresh(options: WatchKeptScreenRefreshOptions): () => void {
  const { clock, renderedAt } = options;
  const staleAfterMs = options.staleAfterMs ?? KEPT_SCREEN_STALE_MS;
  noteScreenRender(clock, renderedAt, options.now());

  const run = () => {
    if (options.document.visibilityState !== "visible" || !options.isOnline()) return;
    if (clock.refreshed.has(renderedAt) || getScreenAgeMs(clock, renderedAt, options.now()) < staleAfterMs) return;
    clock.refreshed.add(renderedAt);
    options.refresh();
  };

  run();
  options.document.addEventListener("visibilitychange", run);
  return () => options.document.removeEventListener("visibilitychange", run);
}
