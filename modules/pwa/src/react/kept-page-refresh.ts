// The page side of the installed app's instant opening (`openInstalledAppFromKeptPage`): telling the worker the app
// runs installed, reading whether this document came from the kept copy, and refreshing a kept page's data in place.
// Framework free: the refresh is the app's (`router.refresh` in Next.js), and every browser part can be replaced.
import { INSTALLED_APP_MESSAGE, KEPT_PAGE_TIMING } from "../kept-page.js";

/** A page drawn this long after the server rendered it came from a kept copy, where the browser does not say so. */
export const KEPT_PAGE_STALE_MS = 30_000;

/** Back in the foreground after this long, a page asks the server for its data again. */
export const FOREGROUND_REFRESH_MS = 5 * 60_000;

/** The tab session's note of the last render a refresh was asked for, so a refresh that fails never loops. */
export const KEPT_PAGE_REFRESH_KEY = "softure-pwa:kept-page-refreshed";

export interface WatchKeptPageRefreshOptions {
  /** When the server rendered the page shown, in epoch milliseconds. */
  readonly renderedAt: number;
  /** Whether the worker answered this document from its kept copy (`takeKeptNavigation`). */
  readonly isDrawnFromKeptPage: boolean;
  /** Asks the server for the page's data again, in place (`router.refresh`). */
  readonly refresh: () => void;
  readonly isOnline: () => boolean;
  readonly now: () => number;
  /** The tab's session storage; `null` where the browser refuses it. */
  readonly storage: Pick<Storage, "getItem" | "setItem"> | null;
  readonly document: Pick<Document, "addEventListener" | "removeEventListener" | "visibilityState">;
  /** `KEPT_PAGE_STALE_MS` by default. */
  readonly staleAfterMs?: number;
  /** `FOREGROUND_REFRESH_MS` by default. */
  readonly foregroundRefreshMs?: number;
  /** `KEPT_PAGE_REFRESH_KEY` by default. */
  readonly storageKey?: string;
}

function readNote(storage: WatchKeptPageRefreshOptions["storage"], key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    // Storage refused (a private window): no note, so at most one refresh per render shown in this document.
    return null;
  }
}

function writeNote(storage: WatchKeptPageRefreshOptions["storage"], key: string, value: string): void {
  try {
    storage?.setItem(key, value);
  } catch {
    // Storage refused: the refresh still runs, the note is lost with the page.
  }
}

/**
 * Refreshes a page the worker answered from its kept copy: at once when the worker marked it, otherwise once its render
 * is `staleAfterMs` old (a browser that hides the mark). Also refreshes a page that comes back to the foreground
 * `foregroundRefreshMs` after its render. Offline it asks nothing (the kept page stays); one render is refreshed at most
 * once per tab session, so a refresh the server cannot answer (an expired sign-in, a new build) never loops.
 * Returns the clean-up.
 */
export function watchKeptPageRefresh(options: WatchKeptPageRefreshOptions): () => void {
  const key = options.storageKey ?? KEPT_PAGE_REFRESH_KEY;
  const note = String(options.renderedAt);
  let hasRefreshed = false;

  const run = (staleAfterMs: number) => {
    if (hasRefreshed || !options.isOnline() || options.now() - options.renderedAt < staleAfterMs) return;
    if (readNote(options.storage, key) === note) return;
    hasRefreshed = true;
    writeNote(options.storage, key, note);
    options.refresh();
  };
  const onVisibilityChange = () => {
    if (options.document.visibilityState === "visible") run(options.foregroundRefreshMs ?? FOREGROUND_REFRESH_MS);
  };

  run(options.isDrawnFromKeptPage ? 0 : (options.staleAfterMs ?? KEPT_PAGE_STALE_MS));
  options.document.addEventListener("visibilitychange", onVisibilityChange);
  return () => options.document.removeEventListener("visibilitychange", onVisibilityChange);
}

/** The parts of `performance` the navigation's mark is read from. */
export interface NavigationTimingSource {
  getEntriesByType(type: "navigation"): readonly PerformanceEntry[];
}

let isKeptNavigationTaken = false;

/**
 * Whether the worker answered this document's navigation from its kept copy (the `Server-Timing` entry
 * `KEPT_PAGE_TIMING`): `true` at most once per document, so the refreshed render that follows is never taken for a kept
 * one. A browser without the navigation's server timing answers `false`, and the render's age decides.
 */
export function takeKeptNavigation(timing: NavigationTimingSource): boolean {
  if (isKeptNavigationTaken) return false;
  isKeptNavigationTaken = true;
  const [entry] = timing.getEntriesByType("navigation");
  const serverTiming = (entry as Partial<PerformanceNavigationTiming> | undefined)?.serverTiming ?? [];
  return serverTiming.some((timingEntry) => timingEntry.name === KEPT_PAGE_TIMING);
}

/** Forgets the document's mark, so a test starts each case as a fresh document. */
export function resetKeptNavigationForTest(): void {
  isKeptNavigationTaken = false;
}

/** The parts of `navigator.serviceWorker` the installed app's word goes through. */
export interface InstalledAppWorkerContainer {
  readonly ready: Promise<{ readonly active: { postMessage(message: unknown): void } | null }>;
}

/**
 * Tells the worker that the app runs here as the installed app (home screen), so it opens the app's next starts from
 * the kept page at once. A browser tab says nothing and keeps the network first.
 */
export async function announceInstalledApp(options: {
  readonly isInstalledApp: boolean;
  readonly container: InstalledAppWorkerContainer | null;
}): Promise<void> {
  if (!options.isInstalledApp || options.container === null) return;
  const registration = await options.container.ready;
  registration.active?.postMessage(INSTALLED_APP_MESSAGE);
}
