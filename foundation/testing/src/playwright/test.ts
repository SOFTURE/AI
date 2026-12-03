import { test as base } from "@playwright/test";
import { CLIENT_ADDRESS_HEADER, randomClientAddress } from "./client-address.js";
import { startIsolatedServer, type IsolatedServer, type IsolatedServerOptions } from "./isolated-server.js";
import { trackServerActions, type TrackServerActionsOptions } from "./server-actions.js";

export interface ClientAddressFixtures {
  /** This test's client address: a fresh random one per test, sent by `page`, `context` and `request`. */
  clientAddress: string;
  /**
   * Makes the navigations of the test's pages wait for pending Next.js server actions (`trackServerActions`).
   * Default `true`; `false` lets a test cut an action off on purpose, an object sets the wait's `timeout`.
   */
  settleServerActions: boolean | TrackServerActionsOptions;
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
 * `openPageAsNewClient` for a second visitor. Navigations wait for pending server actions, and the
 * `isolatedServer` worker option gives each worker its own app server.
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
  // Playwright's fixture signature: the first argument destructures the fixtures a fixture needs.
  // eslint-disable-next-line no-empty-pattern
  clientAddress: async ({}, use) => {
    await use(randomClientAddress());
  },
  context: async ({ context, extraHTTPHeaders, clientAddress, settleServerActions }, use) => {
    await context.setExtraHTTPHeaders({ ...extraHTTPHeaders, [CLIENT_ADDRESS_HEADER]: clientAddress });
    const tracker = settleServerActions ? trackServerActions(context, settleServerActions === true ? {} : settleServerActions) : null;
    await use(context);
    tracker?.dispose();
  },
  request: async ({ playwright, extraHTTPHeaders, clientAddress }, use) => {
    // The config's other options (baseURL, credentials) still apply: they are the context defaults.
    const request = await playwright.request.newContext({ extraHTTPHeaders: { ...extraHTTPHeaders, [CLIENT_ADDRESS_HEADER]: clientAddress } });
    await use(request);
    await request.dispose();
  },
});

export { expect } from "@playwright/test";
