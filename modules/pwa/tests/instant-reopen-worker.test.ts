// The worker's options that came from an adopting app's own worker: the installed app opened at once from its kept page
// (`openInstalledAppFromKeptPage`), the lazy chunks kept at install (`keepLazyChunks`), the same-origin files it
// answers (`assetPrefixes`) and an extra origin's path pattern (`pathPattern`).
import { KEPT_PAGE_TIMING } from "@softure-ai/pwa";
import { resolveServiceWorkerConfig, serviceWorker, type ExtraOriginOptions, type ServiceWorkerOptions } from "@softure-ai/pwa/worker";
import { describe, expect, it } from "vitest";

import { answer, FakeWorkerScope, navigation, ORIGIN } from "@softure-ai/pwa/testing";

const OPTIONS: ServiceWorkerOptions = { app: "fire", offlinePath: "/offline", navigationTimeoutMs: 20, navigationMaxWaitMs: 40 };
const INSTANT: Partial<ServiceWorkerOptions> = { openInstalledAppFromKeptPage: true };

function startWorker(options: Partial<ServiceWorkerOptions> = {}): FakeWorkerScope {
  const scope = new FakeWorkerScope();
  serviceWorker(scope.asScope(), resolveServiceWorkerConfig({ ...OPTIONS, ...options }, "b1"));
  scope.route("/offline", answer("<p>offline</p>"));
  return scope;
}

/** A navigation with the browser's cache mode: `default` for an opening from the icon, a link or an address. */
function opening(path: string, cache: RequestCache = "default"): Request {
  const request = navigation(path);
  Object.defineProperty(request, "cache", { value: cache });
  return request;
}

/** A navigation that a document started (Next.js' hard navigation, a plain link), with that document as its referrer. */
function navigationFrom(path: string, referrer: string): Request {
  const request = opening(path);
  Object.defineProperty(request, "referrer", { value: referrer });
  return request;
}

function silence(): Promise<Response> {
  return new Promise(() => undefined);
}

async function readBody(response: Promise<Response> | null): Promise<string> {
  if (response === null) throw new Error("the worker did not answer");
  return (await response).text();
}

/** Keeps `/today` from the network once, then marks the device as the installed app (as `useKeptPageRefresh` does). */
async function keepAndInstall(scope: FakeWorkerScope, body = "<p>kept</p>"): Promise<void> {
  scope.route("/today", answer(body));
  await scope.dispatchFetch(opening("/today")).settled();
  await scope.dispatchMessage({ type: "installed-app" });
}

describe("the installed app opened at once from its kept page (openInstalledAppFromKeptPage)", () => {
  it("opens a kept page at once on a network that never answers, and keeps the network's page behind it", async () => {
    const scope = startWorker(INSTANT);
    await keepAndInstall(scope);
    let resolveSlow: (response: Response) => void = () => undefined;
    scope.route("/today", () => new Promise((resolve) => (resolveSlow = resolve)));

    const dispatched = scope.dispatchFetch(opening("/today"));

    expect(await readBody(dispatched.response)).toBe("<p>kept</p>");
    resolveSlow(answer("<p>fresh</p>"));
    await dispatched.settled();
    expect(await (await scope.caches.get("fire-pages-b1").match(`${ORIGIN}/today`))?.text()).toBe("<p>fresh</p>");
  });

  it("marks the kept page with the Server-Timing entry the page reads, and keeps its status and type", async () => {
    const scope = startWorker(INSTANT);
    await keepAndInstall(scope);

    const response = await scope.dispatchFetch(opening("/today")).response;

    expect(KEPT_PAGE_TIMING).toBe("kept-page");
    expect(response?.status).toBe(200);
    expect(response?.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(response?.headers.get("server-timing")).toBe(KEPT_PAGE_TIMING);
  });

  it("answers a page never kept from the network, unmarked, and keeps it", async () => {
    const scope = startWorker(INSTANT);
    await keepAndInstall(scope);
    scope.route("/stays", answer("<p>stays</p>"));

    const dispatched = scope.dispatchFetch(opening("/stays"));
    const response = await dispatched.response;

    expect(await response?.text()).toBe("<p>stays</p>");
    expect(response?.headers.get("server-timing")).toBeNull();
    await dispatched.settled();
    expect(scope.caches.get("fire-pages-b1").getPaths()).toEqual(["/today", "/stays"]);
  });

  it.each([["no-cache"], ["reload"]] satisfies [RequestCache][])("asks the network first on a reload (cache mode %s)", async (cache) => {
    const scope = startWorker(INSTANT);
    await keepAndInstall(scope);
    scope.route("/today", answer("<p>fresh</p>"));

    expect(await readBody(scope.dispatchFetch(opening("/today", cache)).response)).toBe("<p>fresh</p>");
  });

  it("asks the network first for a navigation an open page of the app started, so a new build replaces the kept one", async () => {
    const scope = startWorker(INSTANT);
    await keepAndInstall(scope, "<p>old build</p>");
    scope.route("/today", answer("<p>new build</p>"));

    const response = await scope.dispatchFetch(navigationFrom("/today", `${ORIGIN}/today`)).response;

    expect(await response?.text()).toBe("<p>new build</p>");
    expect(response?.headers.get("server-timing")).toBeNull();
  });

  it("falls back to the kept page, unmarked, when the network stays silent for a navigation from an open page", async () => {
    const scope = startWorker(INSTANT);
    await keepAndInstall(scope);
    scope.route("/today", silence);

    const response = await scope.dispatchFetch(navigationFrom("/today", `${ORIGIN}/stays`)).response;

    expect(await response?.text()).toBe("<p>kept</p>");
    expect(response?.headers.get("server-timing")).toBeNull();
  });

  it.each([
    ["no referrer (the home-screen icon, a notification)", ""],
    ["a link from another site", "https://mail.example.com/inbox"],
  ])("still opens at once from the kept page with %s", async (_label, referrer) => {
    const scope = startWorker(INSTANT);
    await keepAndInstall(scope);
    scope.route("/today", silence);

    const response = await scope.dispatchFetch(navigationFrom("/today", referrer)).response;

    expect(await response?.text()).toBe("<p>kept</p>");
    expect(response?.headers.get("server-timing")).toBe(KEPT_PAGE_TIMING);
  });

  it("keeps the network first in a browser tab, which never said it runs installed", async () => {
    const scope = startWorker(INSTANT);
    scope.route("/today", answer("<p>kept</p>"));
    await scope.dispatchFetch(opening("/today")).settled();
    scope.route("/today", answer("<p>fresh</p>"));

    expect(await readBody(scope.dispatchFetch(opening("/today")).response)).toBe("<p>fresh</p>");
    expect(await scope.caches.has("fire-device")).toBe(false);
  });

  it.each([
    ["a sign-in redirect", () => answer("", { redirected: true })],
    ["a server error", () => answer("<p>error</p>", { status: 500 })],
    ["a page that failed after streaming", () => answer('<div></div><script>$RX("B:0","NEXT_REDIRECT;replace;/login;307;")</script>')],
  ])("keeps the kept page when the network behind it brings %s", async (_label, behind) => {
    const scope = startWorker(INSTANT);
    await keepAndInstall(scope);
    scope.route("/today", () => Promise.resolve(behind()));

    const dispatched = scope.dispatchFetch(opening("/today"));

    expect(await readBody(dispatched.response)).toBe("<p>kept</p>");
    await dispatched.settled();
    expect(await (await scope.caches.get("fire-pages-b1").match(`${ORIGIN}/today`))?.text()).toBe("<p>kept</p>");
  });

  it("remembers the installed app across a new build and its activate", async () => {
    const scope = startWorker(INSTANT);
    await keepAndInstall(scope);
    const next = new FakeWorkerScope();
    Object.assign(next, { caches: scope.caches });
    serviceWorker(next.asScope(), resolveServiceWorkerConfig({ ...OPTIONS, ...INSTANT }, "b2"));
    next.route("/today", answer("<p>b2</p>"));
    await next.dispatchFetch(opening("/today")).settled();
    await next.dispatchLifecycle("activate");
    next.route("/today", silence);

    const response = await next.dispatchFetch(opening("/today")).response;

    expect(await response?.text()).toBe("<p>b2</p>");
    expect(response?.headers.get("server-timing")).toBe(KEPT_PAGE_TIMING);
    expect(await next.caches.has("fire-device")).toBe(true);
  });

  it("ignores the installed app's word when the option is off: the network stays first", async () => {
    const scope = startWorker();
    await keepAndInstall(scope);
    scope.route("/today", answer("<p>fresh</p>"));

    expect(await readBody(scope.dispatchFetch(opening("/today")).response)).toBe("<p>fresh</p>");
    expect(await scope.caches.has("fire-device")).toBe(false);
  });

  it("is refused without kept pages", () => {
    expect(() => resolveServiceWorkerConfig({ ...OPTIONS, maxPages: 0, openInstalledAppFromKeptPage: true }, "b1")).toThrow(
      "openInstalledAppFromKeptPage needs kept pages, but maxPages is 0",
    );
  });

  it("refuses an extra origin's cache named device, the worker's own", () => {
    expect(() => resolveServiceWorkerConfig({ ...OPTIONS, extraOrigins: [{ origin: "https://tiles.example.com", cache: "device" }] }, "b1")).toThrow(
      'extra origin cache "device" is the worker\'s own',
    );
  });
});

describe("the lazy chunks kept at install (keepLazyChunks)", () => {
  const OFFLINE_HTML = '<html><head><script src="/_next/static/chunks/main.js"></script></head><body>offline</body></html>';
  const MAIN = 'load("static/chunks/map.js");new Worker("/_next/static/media/maplibre-worker.abc123.mjs")';
  const MAP = 'load("static/chunks/map-extra.js");load("static/chunks/main.js")';

  function routeShell(scope: FakeWorkerScope): void {
    scope.route("/offline", answer(OFFLINE_HTML));
    scope.route("/_next/static/chunks/main.js", answer(MAIN, { contentType: "text/javascript" }));
    scope.route("/_next/static/chunks/map.js", answer(MAP, { contentType: "text/javascript" }));
    scope.route("/_next/static/chunks/map-extra.js", answer("/* extra */", { contentType: "text/javascript" }));
    scope.route("/_next/static/media/maplibre-worker.abc123.mjs", answer("/* worker */", { contentType: "text/javascript" }));
  }

  it("keeps the chunks a kept script loads on demand, theirs in turn, and the worker files it starts, each once", async () => {
    const scope = startWorker({ keepLazyChunks: true });
    routeShell(scope);

    await scope.dispatchLifecycle("install");

    expect(scope.caches.get("fire-shell-b1").getPaths().sort()).toEqual([
      "/_next/static/chunks/main.js",
      "/_next/static/chunks/map-extra.js",
      "/_next/static/chunks/map.js",
      "/_next/static/media/maplibre-worker.abc123.mjs",
      "/offline",
    ]);
    expect(scope.fetched.filter((url) => url.endsWith("/main.js"))).toHaveLength(1);
  });

  it("still installs when a lazy chunk fails or is not a whole answer", async () => {
    const scope = startWorker({ keepLazyChunks: true });
    routeShell(scope);
    scope.routes.delete(`${ORIGIN}/_next/static/chunks/map.js`);
    scope.route("/_next/static/media/maplibre-worker.abc123.mjs", answer("", { status: 404 }));

    await scope.dispatchLifecycle("install");

    expect(scope.caches.get("fire-shell-b1").getPaths().sort()).toEqual(["/_next/static/chunks/main.js", "/offline"]);
  });

  it("follows no chunk by default", async () => {
    const scope = startWorker();
    routeShell(scope);

    await scope.dispatchLifecycle("install");

    expect(scope.caches.get("fire-shell-b1").getPaths().sort()).toEqual(["/_next/static/chunks/main.js", "/offline"]);
  });

  it("never keeps a development worker file", async () => {
    const scope = startWorker({ keepLazyChunks: true });
    routeShell(scope);
    scope.route("/_next/static/chunks/main.js", answer('new Worker("/_next/static/media/maplibre-worker-dev.js")', { contentType: "text/javascript" }));

    await scope.dispatchLifecycle("install");

    expect(scope.caches.get("fire-shell-b1").getPaths().sort()).toEqual(["/_next/static/chunks/main.js", "/offline"]);
  });
});

describe("the same-origin files the worker answers (assetPrefixes)", () => {
  it("answers files under the prefixes from the shell, and leaves every other request to the network untouched", async () => {
    const scope = startWorker({ assetPrefixes: ["/_next/static/", "/pwa/"] });
    scope.route("/_next/static/chunks/a.js", answer("a", { contentType: "text/javascript" }));

    expect(await readBody(scope.dispatchFetch(new Request(`${ORIGIN}/_next/static/chunks/a.js`)).response)).toBe("a");
    expect(scope.dispatchFetch(new Request(`${ORIGIN}/today?_rsc=1`)).response).toBeNull();
    expect(scope.dispatchFetch(new Request(`${ORIGIN}/today/snapshot`)).response).toBeNull();
  });

  it("still answers navigations and kept files outside the prefixes", async () => {
    const scope = startWorker({ assetPrefixes: ["/_next/static/"], keptFiles: { cache: "documents", pathPrefixes: ["/documents/"] } });
    scope.route("/today", answer("<p>today</p>"));
    const documents = await scope.caches.open("fire-documents");
    await documents.put(`${ORIGIN}/documents/a.pdf`, new Response("pdf"));

    expect(await readBody(scope.dispatchFetch(opening("/today")).response)).toBe("<p>today</p>");
    expect(await readBody(scope.dispatchFetch(new Request(`${ORIGIN}/documents/a.pdf`)).response)).toBe("pdf");
  });

  it("answers every path not excluded by default", async () => {
    const scope = startWorker();
    scope.route("/data.json", answer("{}", { contentType: "application/json" }));

    expect(await readBody(scope.dispatchFetch(new Request(`${ORIGIN}/data.json`)).response)).toBe("{}");
  });

  it("refuses a prefix that does not start with /", () => {
    expect(() => resolveServiceWorkerConfig({ ...OPTIONS, assetPrefixes: ["_next/"] }, "b1")).toThrow('assetPrefixes path prefix "_next/" must start with /');
  });
});

describe("an extra origin's path pattern (pathPattern)", () => {
  const TILE_HOST = "https://tiles.example.com";
  const TILE_PATTERN = "^/([^/]+)/(?:[^/]+/)*(\\d+)/(\\d+)/(\\d+)\\.(pbf|png)$";
  const MAP: ExtraOriginOptions[] = [
    { origin: TILE_HOST, pathPattern: TILE_PATTERN, cache: "map", store: false, cacheKey: { pattern: TILE_PATTERN, replacement: "/~kept/$1/$2/$3/$4.$5" } },
    { origin: TILE_HOST, cache: "map", strategy: "network-first", timeoutMs: 20, store: false },
  ];

  it("serves a tile from the kept area by its pattern, and the TileJSON in the same folder from the next entry", async () => {
    const scope = startWorker({ extraOrigins: MAP });
    const cache = await scope.caches.open("fire-map");
    await cache.put(`${TILE_HOST}/~kept/planet/14/1/2.pbf`, new Response("kept tile"));
    await cache.put(`${TILE_HOST}/planet`, new Response("kept tilejson"));
    scope.route(`${TILE_HOST}/planet`, silence);

    expect(await readBody(scope.dispatchFetch(new Request(`${TILE_HOST}/planet/20261201_001/14/1/2.pbf`)).response)).toBe("kept tile");
    expect(await readBody(scope.dispatchFetch(new Request(`${TILE_HOST}/planet`)).response)).toBe("kept tilejson");
  });

  it("is checked when the config is resolved", () => {
    expect(resolveServiceWorkerConfig({ ...OPTIONS, extraOrigins: MAP }, "b1").extraOrigins.map((extra) => extra.pathPattern)).toEqual([TILE_PATTERN, null]);
    expect(() => resolveServiceWorkerConfig({ ...OPTIONS, extraOrigins: [{ origin: TILE_HOST, cache: "map", pathPattern: "(" }] }, "b1")).toThrow(
      'extra origin pathPattern "(" is not a regular expression',
    );
  });
});
