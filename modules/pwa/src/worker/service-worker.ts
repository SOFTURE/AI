// The service worker as one self-contained function. `buildServiceWorkerSource` writes its source text into
// `/sw.js` and calls it with the browser's `self` and the JSON config, so it may use only its parameters and the
// worker's globals (`URL`, `Request`, `Response`, `setTimeout`): no imports, no helpers outside its body. Tests call
// it in Node with a fake scope.

/**
 * How the worker answers an extra origin's file: its kept copy first (`cache-first`), or the network first for at most
 * `timeoutMs`, then the kept copy (`network-first`, for files that change, like a map's style).
 */
export type ExtraOriginStrategy = { readonly kind: "cache-first" } | { readonly kind: "network-first"; readonly timeoutMs: number };

/**
 * The cache key of an extra origin's file: `origin + path.replace(new RegExp(pattern), replacement) + search`, e.g. a
 * tile host's weekly build segment dropped, so a tile kept last week answers this week's URL.
 */
export interface ExtraOriginCacheKey {
  /** A regular expression (its source text) matched against the URL's path. */
  readonly pattern: string;
  /** The replacement, with `$1`-style groups, as `String.prototype.replace` takes it. */
  readonly replacement: string;
}

/** One extra origin the worker keeps in its own cache, e.g. a map's tile host. */
export interface ExtraOrigin {
  /** The origin, e.g. `https://tiles.example.com`. */
  readonly origin: string;
  /** The paths this entry serves (whole segments, as `excludedPrefixes`), or `null` for every path. The first match wins. */
  readonly pathPrefixes: readonly string[] | null;
  /**
   * A regular expression (its source text) the path must also match, or `null` for none: tells apart files under one
   * folder, e.g. a tile host's tiles (`/planet/<build>/<z>/<x>/<y>.pbf`) from its TileJSON (`/planet`).
   */
  readonly pathPattern: string | null;
  /** The cache's name after the app's prefix (`<app>-<cache>`). It carries no build, so it survives a new build. */
  readonly cache: string;
  /** The most entries kept (oldest dropped first), or `null` for no cap. */
  readonly maxEntries: number | null;
  readonly strategy: ExtraOriginStrategy;
  /** The rule that turns a request URL into the cache key, or `null` for the URL itself. */
  readonly cacheKey: ExtraOriginCacheKey | null;
  /** Whether the worker stores what it fetches; `false` leaves the cache to the page (an area downloaded ahead). */
  readonly store: boolean;
}

/**
 * Same-origin files the page keeps for offline use (documents): the worker answers them from `<app>-<cache>` first and
 * otherwise from the network, and never stores one itself; the page fills and prunes the cache (`createKeptFiles`).
 */
export interface KeptFilesConfig {
  /** The cache's name after the app's prefix. It carries no build, so it survives a new build. */
  readonly cache: string;
  /** The paths it serves (whole segments, as `excludedPrefixes`), matched before the excluded prefixes. */
  readonly pathPrefixes: readonly string[];
}

export interface ServiceWorkerConfig {
  /** The cache names' prefix: `<app>-shell-<build>`, `<app>-pages-<build>`. */
  readonly app: string;
  /** The build's version (`.next/BUILD_ID`). It changes the worker's bytes, so a new build installs a new worker. */
  readonly build: string;
  /** The page shown for a navigation with no network and no kept copy, kept at install. */
  readonly offlinePath: string;
  /** Path prefixes the worker never touches (`/api/`, sign-in pages, the worker itself). */
  readonly excludedPrefixes: readonly string[];
  /** Path prefixes of immutable files served from the shell cache first and kept there (`/_next/static/`). */
  readonly staticPrefixes: readonly string[];
  /**
   * The same-origin files (not navigations, not kept files) the worker answers from the shell first, or `null` for
   * every path not excluded. A path outside them goes to the network untouched, with no time limit: the app's data
   * reads, a framework's refresh requests.
   */
  readonly assetPrefixes: readonly string[] | null;
  /**
   * Whether the install also keeps the chunks the kept scripts load on demand (a lazy import, a worker file), which no
   * HTML names, so a screen that loads a library lazily still opens offline after a deploy.
   */
  readonly keepLazyChunks: boolean;
  /**
   * Whether the installed app opens at once from the page kept at its last opening (stale while revalidating): a page
   * that runs as the installed app says so (`{ type: "installed-app" }`), and from then on an opening that is not a
   * reload answers the kept page, marked with the `Server-Timing` entry `kept-page`, while the network's page replaces
   * the copy behind it. A browser tab, every reload and a navigation an open page of the app started (its referrer is
   * the app's origin) keep the network first.
   */
  readonly openInstalledAppFromKeptPage: boolean;
  /** How long a navigation waits for the network before a kept page is shown, in milliseconds. */
  readonly navigationTimeoutMs: number;
  /**
   * The longest a navigation with no kept page waits for the network before the offline page answers, in milliseconds.
   * A network that connects but never answers (no signal, a captive Wi-Fi) is never waited for without limit.
   */
  readonly navigationMaxWaitMs: number;
  /** The longest a file not kept (the shell's or an extra origin's) waits for the network before it fails. */
  readonly assetTimeoutMs: number;
  /**
   * The installed app's start page (the manifest's `start_url`), kept at install in this build's pages with the files
   * it names, so the first cold start after a deploy opens offline; `null` keeps none.
   */
  readonly startPath: string | null;
  /** The most pages kept for offline use; the least recently kept goes first. `0` keeps none. */
  readonly maxPages: number;
  readonly extraOrigins: readonly ExtraOrigin[];
  /** Same-origin files the page keeps, or `null` for none. */
  readonly keptFiles: KeptFilesConfig | null;
}

export interface WorkerExtendableEvent {
  waitUntil(promise: Promise<unknown>): void;
}

export interface WorkerFetchEvent extends WorkerExtendableEvent {
  readonly request: Request;
  respondWith(response: Promise<Response>): void;
}

export interface WorkerMessageEvent extends WorkerExtendableEvent {
  readonly data: unknown;
}

/** The part of `ServiceWorkerGlobalScope` the worker uses. */
export interface WorkerScope {
  readonly location: { readonly origin: string };
  readonly caches: CacheStorage;
  readonly clients: { claim(): Promise<void> };
  skipWaiting(): Promise<void>;
  fetch(request: Request): Promise<Response>;
  addEventListener(type: "install" | "activate", listener: (event: WorkerExtendableEvent) => void): void;
  addEventListener(type: "fetch", listener: (event: WorkerFetchEvent) => void): void;
  addEventListener(type: "message", listener: (event: WorkerMessageEvent) => void): void;
}

/**
 * The messages a page sends the worker: `{ type: "skip-waiting" }`, `{ type: "clear-pages" }` and
 * `{ type: "installed-app" }` (the page runs as the installed app, `openInstalledAppFromKeptPage`).
 */
export type ServiceWorkerMessage = { readonly type: "skip-waiting" } | { readonly type: "clear-pages" } | { readonly type: "installed-app" };

export function serviceWorker(scope: WorkerScope, config: ServiceWorkerConfig): void {
  const origin = scope.location.origin;
  const shellCacheName = `${config.app}-shell-${config.build}`;
  const pagesCacheName = `${config.app}-pages-${config.build}`;
  const buildCachePrefixes = [`${config.app}-shell-`, `${config.app}-pages-`];
  const offlineUrl = new URL(config.offlinePath, origin).href;
  // What the worker knows of its device, kept across builds and sign-outs: whether the app runs here installed.
  const deviceCacheName = `${config.app}-device`;
  const installedAppKey = `${origin}/~device/installed-app`;
  // `KEPT_PAGE_TIMING`, written out: the worker imports nothing.
  const keptPageTiming = "kept-page";
  // A chunk a script loads on demand, as the bundler names it: `"static/chunks/<name>.js"`, relative to `/_next/`; and
  // a worker file a script starts, `"/_next/static/media/<name>-worker.<hash>.mjs"` (never a development `-worker-dev`).
  const lazyChunkPattern = /["'](static\/chunks\/[\w.\-/]+\.js)["']/g;
  const lazyWorkerPattern = /["']\/_next\/(static\/media\/[\w-]+-worker\.\w+\.mjs)["']/g;

  function matchesPrefix(path: string, prefix: string): boolean {
    // `/login` covers `/login` and `/login/…`, never `/logins`; `/api/` covers `/api` too.
    const folder = prefix.endsWith("/") ? prefix : `${prefix}/`;
    return `${path}/`.startsWith(folder);
  }

  function isExcluded(path: string): boolean {
    return config.excludedPrefixes.some((prefix) => matchesPrefix(path, prefix));
  }

  function isStatic(path: string): boolean {
    return config.staticPrefixes.some((prefix) => matchesPrefix(path, prefix));
  }

  // Only a whole same-origin answer is kept: a 200 the browser fetched itself, not redirected, and for a page HTML.
  function isWholeAnswer(response: Response, isPage: boolean): boolean {
    if (response.status !== 200 || response.type !== "basic" || response.redirected) return false;
    return !isPage || (response.headers.get("content-type") ?? "").includes("text/html");
  }

  function readAttribute(tag: string, name: string): string | null {
    const match = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i").exec(tag);
    if (match === null) return null;
    return (match[1] ?? match[2] ?? match[3] ?? "").replaceAll("&amp;", "&");
  }

  // The same-origin scripts, styles and icons the offline page's HTML names, so the page renders with no network.
  function findPageAssets(html: string): string[] {
    const urls = new Set<string>();
    for (const match of html.matchAll(/<(script|link|img)\b[^>]*>/gi)) {
      const tag = match[0];
      const name = (match[1] ?? "").toLowerCase();
      const isLink = name === "link";
      const rel = isLink ? (readAttribute(tag, "rel") ?? "").toLowerCase() : "";
      const as = (readAttribute(tag, "as") ?? "").toLowerCase();
      // A script, an image the page draws (a loading screen's logo) and the styles and icons a link names.
      const isAsset =
        !isLink ||
        /(^|\s)(stylesheet|icon|apple-touch-icon|modulepreload)(\s|$)/.test(rel) ||
        (/(^|\s)preload(\s|$)/.test(rel) && (as === "script" || as === "style"));
      const value = readAttribute(tag, isLink ? "href" : "src");
      if (!isAsset || value === null || value === "") continue;
      const url = new URL(value, offlineUrl);
      if (url.origin === origin && !isExcluded(url.pathname)) urls.add(url.href);
    }
    return [...urls];
  }

  // A file to keep at install. A build file (`staticPrefixes`, named by its content) comes from the browser's HTTP
  // cache when the page that registered the worker just loaded it, so the install does not download the page's files
  // a second time over the same slow network; any other file is asked of the server.
  function fetchAsset(url: string): Promise<Response> {
    return scope.fetch(new Request(url, { cache: isStatic(new URL(url).pathname) ? "default" : "reload" }));
  }

  async function keepShell(): Promise<void> {
    const shell = await scope.caches.open(shellCacheName);
    const page = await scope.fetch(new Request(offlineUrl, { cache: "reload" }));
    if (!isWholeAnswer(page, true)) {
      // A failed install keeps the worker that runs now, which is what an app wants from a broken deploy.
      throw new Error(`service worker install: the offline page ${config.offlinePath} answered ${page.status}`);
    }
    const html = await page.clone().text();
    await shell.put(offlineUrl, page);
    await Promise.all(
      findPageAssets(html).map(async (url) => {
        const asset = await fetchAsset(url);
        if (isWholeAnswer(asset, false)) await shell.put(url, asset);
      }),
    );
    if (config.startPath !== null) await keepStartPage(shell, new URL(config.startPath, origin).href);
    if (config.keepLazyChunks) await keepLazyChunks(shell);
  }

  function findLazyChunks(script: string): string[] {
    const urls = new Set<string>();
    for (const match of [...script.matchAll(lazyChunkPattern), ...script.matchAll(lazyWorkerPattern)]) {
      urls.add(new URL(`/_next/${match[1] ?? ""}`, origin).href);
    }
    return [...urls];
  }

  // The chunks the kept scripts load on demand, and theirs in turn, each tried once. Best effort: a chunk that fails
  // is loaded from the network when the screen asks for it, and never fails the install.
  async function keepLazyChunks(shell: Cache): Promise<void> {
    const scanned = new Set<string>();
    const tried = new Set<string>();
    for (;;) {
      const missing = new Set<string>();
      for (const key of await shell.keys()) {
        if (scanned.has(key.url) || !new URL(key.url).pathname.endsWith(".js")) continue;
        scanned.add(key.url);
        const script = await shell.match(key.url);
        if (script === undefined) continue;
        for (const url of findLazyChunks(await script.text())) {
          if (!tried.has(url) && (await shell.match(url)) === undefined) missing.add(url);
        }
      }
      if (missing.size === 0) return;
      await Promise.all(
        [...missing].map(async (url) => {
          tried.add(url);
          try {
            const chunk = await fetchAsset(url);
            if (isWholeAnswer(chunk, false)) await shell.put(url, chunk);
          } catch {
            // Offline at install: the screen loads it from the network later.
          }
        }),
      );
    }
  }

  // The start page in this build's pages and the files it names in its shell: a new build drops the old build's pages,
  // and the first cold start after a deploy must still open offline. Best effort: signed out (a redirect), an error or
  // an incomplete page keeps nothing and never fails the install, which would leave the device on the old build.
  async function keepStartPage(shell: Cache, url: string): Promise<void> {
    try {
      const page = await scope.fetch(new Request(url, { cache: "reload", credentials: "same-origin" }));
      if (!isWholeAnswer(page, true)) return;
      const html = await page.clone().text();
      if (!isCompletePage(html)) return;
      await Promise.all(
        findPageAssets(html).map(async (asset) => {
          if (await shell.match(asset)) return;
          const response = await fetchAsset(asset);
          if (isWholeAnswer(response, false)) await shell.put(asset, response);
        }),
      );
      await keepPage(url, page);
    } catch {
      // The next navigation that the network answers keeps the page instead.
    }
  }

  async function dropOtherBuilds(): Promise<void> {
    const names = await scope.caches.keys();
    const stale = names.filter(
      (name) => name !== shellCacheName && name !== pagesCacheName && buildCachePrefixes.some((prefix) => name.startsWith(prefix)),
    );
    await Promise.all(stale.map((name) => scope.caches.delete(name)));
    await scope.clients.claim();
  }

  async function trimCache(cache: Cache, maxEntries: number): Promise<void> {
    const keys = await cache.keys();
    // Cache keys come back in insertion order, and a kept entry is deleted before it is put again.
    await Promise.all(keys.slice(0, Math.max(0, keys.length - maxEntries)).map((key) => cache.delete(key)));
  }

  // A streamed page answers 200 before it knows how it ends: a sign-in redirect in the page arrives as Next's
  // `<meta http-equiv="refresh">`, a failed boundary as a call of React's client-render instruction (`$RX("B:0",…)`).
  // Keeping either would replace the good copy, e.g. an expired session would overwrite the offline page with a
  // redirect. Only the call counts: React 19 also defines `$RX` with its stylesheet runtime on a whole page.
  function isCompletePage(html: string): boolean {
    if (/\$RX\("/.test(html)) return false;
    return !/<meta\b[^>]*\shttp-equiv\s*=\s*["']?refresh["'\s/>]/i.test(html);
  }

  async function keepPage(url: string, response: Response): Promise<void> {
    const html = await response.text();
    if (!isCompletePage(html)) return;
    const pages = await scope.caches.open(pagesCacheName);
    await pages.delete(url);
    await pages.put(url, new Response(html, { status: response.status, statusText: response.statusText, headers: response.headers }));
    await trimCache(pages, config.maxPages);
  }

  async function findOfflinePage(): Promise<Response> {
    const shell = await scope.caches.open(shellCacheName);
    return (await shell.match(offlineUrl)) ?? Response.error();
  }

  // Resolves `null` after `ms`; `cancel` clears the timer once the race is decided.
  function startTimer(ms: number): { readonly elapsed: Promise<null>; readonly cancel: () => void } {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const elapsed = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), ms);
    });
    return { elapsed, cancel: () => clearTimeout(timer) };
  }

  // The network's answer, or `null` when it fails or stays silent for `ms`.
  async function raceNetwork(network: Promise<Response | null>, ms: number): Promise<Response | null> {
    const timer = startTimer(ms);
    try {
      return await Promise.race([network, timer.elapsed]);
    } finally {
      timer.cancel();
    }
  }

  // A reload (the browser's, an app's "Refresh", the new-build prompt's) sets the request's cache mode; opening the app
  // from its icon, a link or an address leaves it `default`.
  function isReload(request: Request): boolean {
    return request.cache === "no-cache" || request.cache === "reload";
  }

  // A navigation an open page of the app started (Next.js' hard navigation when a refresh meets a new build, a plain
  // link) names that page as its referrer; an opening from the icon, a notification or an address names none, a link
  // from another site names that site. Only an opening may be answered from the kept page: answering the hard
  // navigation from it would keep the old build on screen, its Server Actions answering 409.
  function isFromOpenPage(request: Request): boolean {
    try {
      return new URL(request.referrer).origin === origin;
    } catch {
      // `""` or `about:client`: no page of the app started it.
      return false;
    }
  }

  async function isInstalledAppDevice(): Promise<boolean> {
    // Asked first, so a browser tab never creates the device's cache by reading it.
    if (!(await scope.caches.has(deviceCacheName))) return false;
    const device = await scope.caches.open(deviceCacheName);
    return (await device.match(installedAppKey)) !== undefined;
  }

  async function rememberInstalledApp(): Promise<void> {
    const device = await scope.caches.open(deviceCacheName);
    await device.put(installedAppKey, new Response("1"));
  }

  // The kept page with the `Server-Timing` mark the page reads (`takeKeptNavigation`).
  function markKeptPage(kept: Response): Response {
    const headers = new Headers(kept.headers);
    headers.append("server-timing", keptPageTiming);
    return new Response(kept.body, { status: kept.status, statusText: kept.statusText, headers });
  }

  // Network first with a timeout, then the kept copy of the page, then, after at most `navigationMaxWaitMs`, the offline
  // page: a network that connects and never answers never holds the app's start.
  async function navigate(event: WorkerFetchEvent): Promise<Response> {
    const url = event.request.url;
    const network = scope.fetch(event.request);
    const networkOrNull = network.then(
      (response) => response,
      () => null,
    );
    const isKeepingPages = config.maxPages > 0;
    // Registered now, while the event is open: the page is kept even when it arrives after another answer was served.
    if (isKeepingPages) {
      event.waitUntil(networkOrNull.then((response) => (response !== null && isWholeAnswer(response, true) ? keepPage(url, response.clone()) : undefined)));
    }
    if (isKeepingPages && config.openInstalledAppFromKeptPage && !isReload(event.request) && !isFromOpenPage(event.request) && (await isInstalledAppDevice())) {
      const pages = await scope.caches.open(pagesCacheName);
      const kept = await pages.match(url);
      // Stale while revalidating: the installed app opens at once on its kept page, and the network's page (kept above)
      // replaces the copy behind it; the page reads the mark and refreshes its data in place.
      if (kept !== undefined) return markKeptPage(kept);
    }
    const first = await raceNetwork(networkOrNull, config.navigationTimeoutMs);
    if (first !== null) return first;
    if (isKeepingPages) {
      const pages = await scope.caches.open(pagesCacheName);
      const kept = await pages.match(url);
      if (kept !== undefined) return kept;
    }
    // Nothing kept: a slow network is still better than the offline page, up to the bound.
    const late = await raceNetwork(networkOrNull, config.navigationMaxWaitMs - config.navigationTimeoutMs);
    return late ?? findOfflinePage();
  }

  // A file not kept: the network for at most `assetTimeoutMs`, else a network error the page's own handling sees.
  async function fetchBounded(request: Request, keep: (response: Response) => Promise<void>): Promise<Response> {
    const network = scope.fetch(request).then(async (response) => {
      await keep(response);
      return response;
    });
    const timer = startTimer(config.assetTimeoutMs);
    try {
      const first = await Promise.race([network, timer.elapsed]);
      if (first !== null) return first;
    } finally {
      timer.cancel();
    }
    network.catch(() => undefined);
    return Response.error();
  }

  // Same-origin files: the shell's copy first; immutable files (`/_next/static/`) are kept on the way.
  async function fromShell(request: Request): Promise<Response> {
    const shell = await scope.caches.open(shellCacheName);
    const kept = await shell.match(request);
    if (kept !== undefined) return kept;
    return fetchBounded(request, async (response) => {
      if (isStatic(new URL(request.url).pathname) && isWholeAnswer(response, false)) {
        await shell.put(request, response.clone());
      }
    });
  }

  // Compiled once: the patterns were checked when the route module loaded.
  const extraKeyPatterns = new Map(
    config.extraOrigins.flatMap((extra) => (extra.cacheKey === null ? [] : [[extra, new RegExp(extra.cacheKey.pattern)] as const])),
  );
  const extraPathPatterns = new Map(
    config.extraOrigins.flatMap((extra) => (extra.pathPattern === null ? [] : [[extra, new RegExp(extra.pathPattern)] as const])),
  );

  function findExtraOrigin(url: URL): ExtraOrigin | undefined {
    return config.extraOrigins.find(
      (candidate) =>
        candidate.origin === url.origin &&
        (candidate.pathPrefixes === null || candidate.pathPrefixes.some((prefix) => matchesPrefix(url.pathname, prefix))) &&
        (extraPathPatterns.get(candidate)?.test(url.pathname) ?? true),
    );
  }

  function isServedAsset(path: string): boolean {
    return config.assetPrefixes === null || config.assetPrefixes.some((prefix) => matchesPrefix(path, prefix));
  }

  // The same rule as `getExtraOriginCacheKey`, which the page uses to fill the cache.
  function getExtraKey(request: Request, extra: ExtraOrigin): string {
    const pattern = extraKeyPatterns.get(extra);
    if (extra.cacheKey === null || pattern === undefined) return request.url;
    const url = new URL(request.url);
    return `${url.origin}${url.pathname.replace(pattern, extra.cacheKey.replacement)}${url.search}`;
  }

  async function keepExtra(cache: Cache, key: string, extra: ExtraOrigin, response: Response): Promise<void> {
    if (!extra.store || !response.ok) return;
    await cache.delete(key);
    await cache.put(key, response.clone());
    if (extra.maxEntries !== null) await trimCache(cache, extra.maxEntries);
  }

  async function fromExtraOrigin(request: Request, extra: ExtraOrigin): Promise<Response> {
    const cache = await scope.caches.open(`${config.app}-${extra.cache}`);
    const key = getExtraKey(request, extra);
    if (extra.strategy.kind === "network-first") return fromExtraNetworkFirst(request, extra, extra.strategy.timeoutMs, cache, key);
    const kept = await cache.match(key);
    if (kept !== undefined) return kept;
    return fetchBounded(request, (response) => keepExtra(cache, key, extra, response));
  }

  // The network within `timeoutMs`, else the kept copy, else the network up to `assetTimeoutMs` in all. A failed answer
  // yields to a kept copy, and with none it is still served.
  async function fromExtraNetworkFirst(request: Request, extra: ExtraOrigin, timeoutMs: number, cache: Cache, key: string): Promise<Response> {
    const networkOrNull = scope.fetch(request).then(
      async (response) => {
        await keepExtra(cache, key, extra, response);
        return response;
      },
      () => null,
    );
    const first = await raceNetwork(networkOrNull, Math.min(timeoutMs, config.assetTimeoutMs));
    if (first?.ok === true) return first;
    const kept = await cache.match(key);
    if (kept !== undefined) return kept;
    if (first !== null) return first;
    const late = await raceNetwork(networkOrNull, Math.max(0, config.assetTimeoutMs - timeoutMs));
    return late ?? Response.error();
  }

  function isKeptFile(path: string): boolean {
    return config.keptFiles !== null && config.keptFiles.pathPrefixes.some((prefix) => matchesPrefix(path, prefix));
  }

  // A file the page kept answers from its cache, whatever the network does; one it did not keep goes to the network as
  // the browser would send it (no time limit: a document may be large), and is not stored: the page decides what fits.
  async function fromKeptFiles(request: Request, cacheName: string): Promise<Response> {
    const cache = await scope.caches.open(cacheName);
    const kept = await cache.match(request.url);
    if (kept !== undefined) return kept;
    return scope.fetch(request);
  }

  scope.addEventListener("install", (event) => {
    // No skipWaiting here: a worker that installs while another controls the page waits for the page's "activate".
    event.waitUntil(keepShell());
  });

  scope.addEventListener("activate", (event) => {
    event.waitUntil(dropOtherBuilds());
  });

  scope.addEventListener("fetch", (event) => {
    const request = event.request;
    if (request.method !== "GET") return;
    // Chrome's devtools send this pair, and fetching it from a worker throws.
    if (request.cache === "only-if-cached" && request.mode !== "same-origin") return;
    const url = new URL(request.url);
    const extra = findExtraOrigin(url);
    if (extra !== undefined) {
      event.respondWith(fromExtraOrigin(request, extra));
      return;
    }
    if (url.origin !== origin) return;
    // Before the exclusions: kept files usually live under `/api/`, which the worker otherwise never touches.
    if (config.keptFiles !== null && isKeptFile(url.pathname)) {
      event.respondWith(fromKeptFiles(request, `${config.app}-${config.keptFiles.cache}`));
      return;
    }
    if (isExcluded(url.pathname)) return;
    if (request.mode === "navigate") {
      event.respondWith(navigate(event));
    } else if (isServedAsset(url.pathname)) {
      event.respondWith(fromShell(request));
    }
  });

  scope.addEventListener("message", (event) => {
    const data = event.data;
    const type = typeof data === "object" && data !== null && "type" in data ? data.type : null;
    if (type === "skip-waiting") event.waitUntil(scope.skipWaiting());
    if (type === "clear-pages") event.waitUntil(scope.caches.delete(pagesCacheName));
    if (type === "installed-app" && config.openInstalledAppFromKeptPage) event.waitUntil(rememberInstalledApp());
  });
}
