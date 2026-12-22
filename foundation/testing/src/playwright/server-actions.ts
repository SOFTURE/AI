import type { BrowserContext, Page, Request } from "@playwright/test";
import { wrapNavigations } from "./navigations.js";

/** How long a navigation waits for pending server actions before it fails. */
export const SERVER_ACTION_SETTLE_TIMEOUT_MS = 30_000;

export interface TrackServerActionsOptions {
  /** How long a navigation waits for the pending actions, in ms. Default: 30 000. */
  timeout?: number;
}

export interface ServerActionTracker {
  /** The server actions of the context that have not answered yet. */
  pending(): number;
  /** Resolves once no server action of the context is pending; fails after the timeout naming the pending ones. */
  settle(navigation?: string): Promise<void>;
  /** Stops tracking and gives the pages their own navigation methods back. */
  dispose(): void;
}

/** How long the round trip into the page may take before the navigation goes on without it. */
const PAGE_ROUND_TRIP_LIMIT_MS = 1_000;

/** A Next.js server action: a POST that carries the `Next-Action` header (Playwright lower-cases header names). */
export function isServerActionRequest(request: Request): boolean {
  return request.method() === "POST" && request.headers()["next-action"] !== undefined;
}

/**
 * Makes `goto`, `reload`, `goBack` and `goForward` of every page of the context (open now or later) wait until each
 * pending Next.js server action has answered, so a test that clicks a button and then navigates no longer cancels the
 * action. A request counts as answered on `requestfinished` or `requestfailed`, not on `Response.finished()`, which
 * Playwright never settles for a request failed after its response. The wait first lets the page run its pending
 * task, so an action whose `fetch` starts a task after the click is seen.
 */
export function trackServerActions(context: BrowserContext, options: TrackServerActionsOptions = {}): ServerActionTracker {
  const timeout = options.timeout ?? SERVER_ACTION_SETTLE_TIMEOUT_MS;
  const pending = new Map<Request, Page | null>();
  const waiters = new Set<() => void>();
  const wrapped = new Map<Page, () => void>();

  const notify = (): void => {
    if (pending.size > 0) return;
    for (const wake of waiters) wake();
    waiters.clear();
  };
  const onRequest = (request: Request): void => {
    if (isServerActionRequest(request)) pending.set(request, pageOf(request));
  };
  const onEnd = (request: Request): void => {
    if (pending.delete(request)) notify();
  };
  const onPageClose = (page: Page): void => {
    for (const [request, owner] of pending) if (owner === page) pending.delete(request);
    notify();
  };

  const waitForIdle = (navigation: string): Promise<void> => {
    if (pending.size === 0) return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
      const wake = (): void => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        waiters.delete(wake);
        const names = [...pending.keys()].map((request) => `POST ${request.url()}`).join(", ");
        const count = pending.size === 1 ? "1 server action" : `${String(pending.size)} server actions`;
        reject(new Error(`page.${navigation} waited ${String(timeout)} ms for ${count}: ${names}`));
      }, timeout);
      waiters.add(wake);
    });
  };

  const settle = async (navigation = "goto", page?: Page): Promise<void> => {
    if (page) await letPageRunPendingTask(page);
    await waitForIdle(navigation);
  };

  const wrap = (page: Page): void => {
    if (wrapped.has(page)) return;
    page.on("close", onPageClose);
    wrapped.set(
      page,
      wrapNavigations(page, async (navigation, _args, navigate) => {
        await settle(navigation, page);
        return navigate();
      }),
    );
  };

  context.on("request", onRequest);
  context.on("requestfinished", onEnd);
  context.on("requestfailed", onEnd);
  context.on("page", wrap);
  for (const page of context.pages()) wrap(page);

  return {
    pending: () => pending.size,
    settle: (navigation) => settle(navigation),
    dispose: () => {
      context.off("request", onRequest);
      context.off("requestfinished", onEnd);
      context.off("requestfailed", onEnd);
      context.off("page", wrap);
      for (const [page, unwrap] of wrapped) {
        page.off("close", onPageClose);
        unwrap();
      }
      wrapped.clear();
      pending.clear();
      notify();
    },
  };
}

function pageOf(request: Request): Page | null {
  try {
    return request.frame().page();
  } catch {
    // A service worker's request has no frame.
    return null;
  }
}

/**
 * One round trip into the page through a task: a `fetch` the page queued after the click (React dispatches an action
 * a task later) is issued first, and its request event, sent on the same connection, arrives before the answer.
 */
async function letPageRunPendingTask(page: Page): Promise<void> {
  if (page.isClosed() || page.url() === "about:blank") return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Bounded: a page held by an open dialog answers no evaluate, and the navigation must still go on.
  const bound = new Promise<void>((resolve) => (timer = setTimeout(resolve, PAGE_ROUND_TRIP_LIMIT_MS)));
  try {
    await Promise.race([page.evaluate(() => new Promise<void>((resolve) => setTimeout(resolve, 0))), bound]);
  } catch {
    // A page in the middle of a navigation has no context to evaluate in; nothing of the old document is left to wait for.
  } finally {
    clearTimeout(timer);
  }
}
