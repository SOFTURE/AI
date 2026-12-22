import { test as base, type Browser, type BrowserContext } from "@playwright/test";
import { CLIENT_ADDRESS_HEADER, randomClientAddress } from "./client-address.js";
import { startIsolatedServer, type IsolatedServer, type IsolatedServerOptions } from "./isolated-server.js";
import { trackHydration, type HydrationOptions } from "./hydration.js";
import { trackServerActions, type TrackServerActionsOptions } from "./server-actions.js";

export interface ClientAddressFixtures {
  /** This test's client address: a fresh random one per test, sent by `page`, `context` and `request`. */
  clientAddress: string;
  /**
   * Makes the navigations of the test's pages wait for pending Next.js server actions (`trackServerActions`).
   * Default `true`; `false` lets a test cut an action off on purpose, an object sets the wait's `timeout`.
   */
  settleServerActions: boolean | TrackServerActionsOptions;
  /**
   * Makes the navigations of the test's pages return only once a Next.js page is interactive (`trackHydration`), so a
   * click right after `goto` or `reload` is not lost. Default `true`; `false` turns it off, an object sets the wait's
   * `timeout`.
   */
  settleHydration: boolean | HydrationOptions;
  /** Internal: applies the two settings above to every context the test opens through `browser.newContext()`. */
  _settleOpenedContexts: void;
}

export interface IsolatedServerWorkerFixtures {
  /**
   * An app server of its own per worker (`startIsolatedServer`): `baseURL` points at it, and it stops when the worker
   * ends. Default: none, the config's `baseURL` (or `webServer`) serves every worker.
   */
  isolatedServer: IsolatedServerOptions | undefined;
  /** The worker's own server, or `null` without `isolatedServer`. Its `env` holds what `prepare` returned. */
  appServer: IsolatedServer | null;
}

/**
 * Playwright's `test` with a client address of its own per test, so `@softure-ai/security` rate limit
 * buckets never leak from one test into another. The address goes on top of the configured
 * `extraHTTPHeaders`. A page opened in another context (`browser.newContext()`) does not get it: use
 * `openPageAsNewClient` for a second visitor. Navigations wait for pending server actions and, on a Next.js page, until
 * the page is interactive, also in contexts the test opens itself; the `isolatedServer` worker option gives each
 * worker its own app server.
 */
export const test = base.extend<ClientAddressFixtures, IsolatedServerWorkerFixtures>({
  isolatedServer: [undefined, { scope: "worker", option: true }],
  appServer: [
    async ({ isolatedServer }, use, workerInfo) => {
      if (!isolatedServer) {
        await use(null);
        return;
      }
      const server = await startIsolatedServer(isolatedServer, workerInfo.parallelIndex);
      try {
        await use(server);
      } finally {
        await server.stop();
      }
    },
    { scope: "worker", timeout: 0 },
  ],
  baseURL: async ({ baseURL, appServer }, use) => {
    await use(appServer?.baseURL ?? baseURL);
  },
  settleServerActions: [true, { option: true }],
  settleHydration: [true, { option: true }],
  // Playwright's fixture signature: the first argument destructures the fixtures a fixture needs.
  // eslint-disable-next-line no-empty-pattern
  clientAddress: async ({}, use) => {
    await use(randomClientAddress());
  },
  context: async ({ context, extraHTTPHeaders, clientAddress, settleServerActions, settleHydration }, use) => {
    await context.setExtraHTTPHeaders({ ...extraHTTPHeaders, [CLIENT_ADDRESS_HEADER]: clientAddress });
    const settled = settleNavigations(context, { settleServerActions, settleHydration });
    await use(context);
    settled();
  },
  _settleOpenedContexts: [
    async ({ browser, settleServerActions, settleHydration }, use) => {
      const restore = settleNewContexts(browser, { settleServerActions, settleHydration });
      try {
        await use();
      } finally {
        restore();
      }
    },
    { auto: true },
  ],
  request: async ({ playwright, extraHTTPHeaders, clientAddress }, use) => {
    // The config's other options (baseURL, credentials) still apply: they are the context defaults.
    const request = await playwright.request.newContext({ extraHTTPHeaders: { ...extraHTTPHeaders, [CLIENT_ADDRESS_HEADER]: clientAddress } });
    await use(request);
    await request.dispose();
  },
});

export { expect } from "@playwright/test";

type NavigationSettings = Pick<ClientAddressFixtures, "settleServerActions" | "settleHydration">;

/** Contexts whose navigations already settle, so the default context is not wrapped twice. */
const SETTLED = new WeakSet<BrowserContext>();

/** Applies both navigation settings to one context once; returns the call that stops them. */
function settleNavigations(context: BrowserContext, { settleServerActions, settleHydration }: NavigationSettings): () => void {
  if (SETTLED.has(context)) return () => undefined;
  SETTLED.add(context);
  const actions = settleServerActions ? trackServerActions(context, settleServerActions === true ? {} : settleServerActions) : null;
  const hydration = settleHydration ? trackHydration(context, settleHydration === true ? {} : settleHydration) : null;
  return () => {
    hydration?.dispose();
    actions?.dispose();
    SETTLED.delete(context);
  };
}

/**
 * Shadows the worker's `browser.newContext` (which `browser.newPage` and `openPageAsNewClient` go through) for one
 * test, so a context the test opens settles its navigations like the test's own. The tests of a worker run one after
 * another, and the returned call puts the method back before the next one starts.
 */
function settleNewContexts(browser: Browser, settings: NavigationSettings): () => void {
  const original = browser.newContext.bind(browser);
  const newContext: Browser["newContext"] = async (...args) => {
    const context = await original(...args);
    settleNavigations(context, settings);
    return context;
  };
  Object.defineProperty(browser, "newContext", { value: newContext, configurable: true, writable: true });
  return () => {
    Reflect.deleteProperty(browser, "newContext");
  };
}
