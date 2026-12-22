import type { BrowserContext, Page } from "@playwright/test";
import { wrapNavigations, type Navigation } from "./navigations.js";

/** How long a navigation waits for a Next.js page to become interactive before it fails. */
export const HYDRATION_TIMEOUT_MS = 30_000;

export interface HydrationOptions {
  /** How long the wait may take, in ms. Default: 30 000. */
  timeout?: number;
}

export interface HydrationTracker {
  /** Stops waiting and gives the pages their navigation methods back. */
  dispose(): void;
}

/**
 * Waits until a Next.js page is interactive: on a page with `__next_f` in `window` (the App Router), until Next.js
 * has added `next-route-announcer`, which it does after React's first commit, also when React threw the server's HTML
 * away and built the page again (react/react#37321). A page that is not a Next.js page resolves at once. The wait
 * survives a navigation the page starts itself. Fails after the timeout naming the page.
 */
export async function waitForInteractive(page: Page, options: HydrationOptions = {}, navigation = "waitForInteractive"): Promise<void> {
  if (page.isClosed() || page.url() === "about:blank") return;
  const timeout = options.timeout ?? HYDRATION_TIMEOUT_MS;
  try {
    await page.waitForFunction(() => !("__next_f" in window) || document.querySelector("next-route-announcer") !== null, undefined, {
      timeout,
    });
  } catch (error) {
    if (page.isClosed()) return;
    throw new Error(`page.${navigation}: the Next.js page ${page.url()} did not become interactive within ${String(timeout)} ms (no next-route-announcer)`, {
      cause: error,
    });
  }
}

/**
 * Makes `goto`, `reload`, `goBack` and `goForward` of every page of the context (open now or later) return only once
 * the page is interactive (`waitForInteractive`), so a click right after a navigation no longer lands on the server's
 * HTML that React is about to replace. A navigation with `waitUntil: "commit"` asked for less and does not wait.
 */
export function trackHydration(context: BrowserContext, options: HydrationOptions = {}): HydrationTracker {
  const wrapped = new Map<Page, () => void>();

  const wrap = (page: Page): void => {
    if (wrapped.has(page)) return;
    wrapped.set(
      page,
      wrapNavigations(page, async (navigation, args, navigate) => {
        const response = await navigate();
        if (!asksForCommitOnly(navigation, args)) await waitForInteractive(page, options, navigation);
        return response;
      }),
    );
  };

  context.on("page", wrap);
  for (const page of context.pages()) wrap(page);

  return {
    dispose: () => {
      context.off("page", wrap);
      for (const unwrap of wrapped.values()) unwrap();
      wrapped.clear();
    },
  };
}

/** `goto(url, options)` carries its options second, the history navigations first. */
function asksForCommitOnly(navigation: Navigation, args: unknown[]): boolean {
  const options: unknown = navigation === "goto" ? args[1] : args[0];
  return typeof options === "object" && options !== null && "waitUntil" in options && options.waitUntil === "commit";
}
