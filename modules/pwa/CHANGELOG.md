# Changelog

Newest first. Each version lists what changed for an app that uses `@softure-ai/pwa`. When an app has run a version in
production, the version gets a line `verified in: <app>@<commit>` ([docs/05](../../docs/05-adoption-playbook.md),
"Definition of done").

## Unreleased

- `createFaviconRoute(options)` (`@softure-ai/pwa/next`) serves the tab icon (`icon-32.png`, the `PWA_TAB_ICON` entry
  of the registry) at `/favicon.ico` (`FAVICON_PATH`), drawn with the icon route's options. A browser asks for that
  address on its own when a page names no icon at the moment it looks, which Next's streamed metadata causes now and
  then on a dynamic page; until now the app answered 404 and the browser logged a console error, which failed a random
  end-to-end test that checks the console. The module's `routes` name it as `favicon`.
  - Migrate: mount `app/favicon.ico/route.ts` with `export const GET = createFaviconRoute({ theme, icon })`, the same
    options as `app/pwa/icons/[name]/route.ts` (README §4). Not under `/pwa`, so no access proxy bypass is needed.

## 0.11.3

- The share route's resume cookie is `__Host-softure-pwa-share` on https (`Path=/`, `Secure`), so a sibling subdomain
  can no longer set one with a key of its choice; plain http (local development) keeps `softure-pwa-share` on the
  action's path. The route clears the cookie only when the resume used its key, so a share pending in another tab still
  resumes.
  - Migrate: nothing. A share pending under the old cookie name on https resumes when it comes back same-origin (a
    password sign-in); one coming back through a provider is refused once and is shared again.

## 0.11.2

- A signed-out share resumes again after a sign-in through another site (an OpenID Connect provider), which 0.11.1
  refused because the resume arrives cross-site. The sign-in redirect now carries a one-off resume key
  (`share-resume`) and sets a cookie `softure-pwa-share` with it on the action's path; a cross-site `GET` whose key
  matches the cookie runs the share once and clears the cookie. Any other share another site started still gets 403,
  and a cross-site `POST` always does.
  - Migrate: nothing, unless a share field is named `share-resume` (the route now refuses that name when it loads).

## 0.11.1

- The share target's route (`createShareTargetRoute`) answers 403 to a share another site started (`Sec-Fetch-Site`
  `cross-site` or `same-site`), on `GET` and `POST`, before it reads the user or the share: `handle` never runs and a
  signed-out share is not kept for after the sign-in. The share sheet (`none`), the app's own pages (`same-origin`)
  and clients without the header work as before.
  - Migrate: nothing. A link on another site that opened the share action now gets 403; point it to a page of the app
    instead.

## 0.11.0

- `useWriteQueue({ name, send })` in `@softure-ai/pwa/react` keeps writes made offline in `localStorage`
  (`<name>:pwa-write-queue`) and sends them once the page is open and online: on mount, on reconnect and at once after
  `enqueue` when online, one entry at a time under one Web Lock across the tabs, each entry removed only after the
  server answered. Every entry carries a client-made idempotency key (`entry.id`). A refused entry waits for `retry` or
  `drop`; a thrown `send` counts as a network error; a blocked or full storage moves the queue to memory without
  throwing. Framework-free: `createWriteQueue`, `getWriteQueueKey`, `WRITE_QUEUE_MAX_ENTRIES`.
  - Migrate: nothing. An app with its own offline queue can move to it: store `entry.id` as a unique key on the server
    and register `getWriteQueueKey(name)` with `registerDeviceData({ storageKeys })`.

## 0.10.0

- The installed app's instant opening (`openInstalledAppFromKeptPage`) answers only an opening from the kept page: a
  navigation an open page of the app started (its referrer is the app's origin) asks the network first, like a reload.
  After a deploy, the hard navigation Next.js makes when `router.refresh()` meets a new build now loads the new build
  instead of the old build's kept page again, so the page's Server Actions no longer answer `409` until the new-build
  prompt is tapped. With a silent network it still falls back to the kept page.
  - Migrate: nothing. An app that worked around it by reloading after a build check can drop that. Keep `/pwa/version`
    out of `staticPrefixes` (do not widen `/pwa/icons/` to `/pwa/`).

## 0.9.0

- `useKeptScreenRefresh({ renderedAt, refresh, staleAfterMs })` in `@softure-ai/pwa/react` re-reads a screen in place
  when the client router showed it from a kept copy older than 30 s (Next's `experimental.staleTimes.dynamic`), with the
  device's clock skew removed (the smallest device-minus-server gap the tab has seen). Offline or hidden it asks
  nothing; one render is refreshed at most once. Framework-free: `watchKeptScreenRefresh`, `createKeptScreenClock`,
  `noteScreenRender`, `getScreenAgeMs`, `KEPT_SCREEN_STALE_MS`.
  - Migrate: nothing.

## 0.8.0

- `useScreenWakeLock(isActive)` in `@softure-ai/pwa/react` keeps the screen on while a long task runs (an upload from a
  phone): the Screen Wake Lock API, asked again each time the page is shown because the browser drops it with a hidden
  page, let go when `isActive` turns false or the component unmounts. A browser without the API or a refused request
  leaves the screen to lock as usual. Framework-free: `holdScreenWakeLock(environment, { onChange })`,
  `isScreenWakeLockSupported(environment)`.
  - Migrate: nothing.

## 0.7.1

- Fixed: a whole page that React 19 streamed with its stylesheet runtime (which defines `$RX` without calling it) was
  taken for a failed boundary and never kept, so the start page was not kept at install and the installed app never
  opened from its kept page. Only a call (`$RX("…")`) now marks a failed boundary.
- Install also keeps the same-origin images the offline and start pages draw (`<img src>`, e.g. a loading screen's
  logo), so a page opened on a silent network no longer waits `assetTimeoutMs` for one.
- Install takes the build's hashed files (`staticPrefixes`) from the browser's HTTP cache, so a first visit on a slow
  network does not download the page's files twice; the offline page, the start page and other files still come from
  the server.

## 0.7.0

- The installed app opens at once (stale while revalidating): `openInstalledAppFromKeptPage: true` in the worker's
  options answers an opening of the installed app (a navigation that is not a reload) from the page kept at its last
  opening, marked with the `Server-Timing` entry `kept-page` (`KEPT_PAGE_TIMING`), and keeps the network's page behind
  it. The page side, `useKeptPageRefresh({ renderedAt, refresh })` in `@softure-ai/pwa/react`, tells the worker the app
  runs installed (`{ type: "installed-app" }`, kept in `<app>-device` across builds) and refreshes the page's data in
  place when it was drawn from the copy or comes back to the foreground after 5 minutes; framework-free parts
  `watchKeptPageRefresh`, `takeKeptNavigation`, `announceInstalledApp`. A browser tab and every reload keep the network
  first. Moved from an adopting app, where the first paint went from 3.1 s to 0.09 s on a slow network.
- `keepLazyChunks: true` also keeps at install the chunks the kept scripts load on demand and the worker files they
  start (`/_next/static/media/*-worker.*.mjs`), so a lazily loaded screen (a map) opens offline after a deploy.
- `assetPrefixes` limits the same-origin files the worker answers from its shell; every other request goes to the
  network untouched, so slow data reads are never cut at `assetTimeoutMs`.
- `extraOrigins[].pathPattern`: a regular expression the path must match as well, to tell a tile host's tiles from its
  TileJSON under the same folder.
- An extra origin's or kept files' cache may no longer be named `device` (the worker's own).
  - Migrate: nothing; every new option is off by default and the worker behaves as in 0.6.0.

## 0.6.0

- A soft pull to refresh: `useTransitionRefresh(refresh)` in `@softure-ai/pwa/react` runs a refresh that updates React
  state (a Next.js app's `router.refresh`) in a transition and returns a stable `() => Promise<void>` that settles once
  the new data has committed. Passed as `usePullToRefresh({ onRefresh })`, the page stays on screen while its data is
  read again and the chip spins until it lands, instead of `location.reload()` reloading the whole document behind the
  app's launch screen. A refresh that throws rejects (to `onError`); an unmount resolves what still waits.
  - Migrate: nothing; `usePullToRefresh()` without `onRefresh` still reloads the page. A Next.js app switches to the
    soft refresh with `onRefresh: useTransitionRefresh(() => router.refresh())` (`router` from `useRouter()`).

## 0.5.0

- Pull down to refresh for the installed app, where the browser has none of its own: `usePullToRefresh(options)` in
  `@softure-ai/pwa/react` → `{ phase, distance, thresholdPx }` for the theme's indicator (`PullToRefresh` in
  `@softure-ai/theme-notion`), on top of the framework-free `watchPullToRefresh(options)`. A one-finger pull down from
  the top of the page starts it, never inside a scrolled container, a dialog, a scroll-locked page or a part marked
  `data-pull-to-refresh="off"` (`isPullBlocked`); a move up or sideways leaves the gesture to the page; the indicator
  follows half the finger's move up to 120 px, and a release past 72 px refreshes: `location.reload()` by default, or
  the app's `onRefresh` (a promise keeps the spinner until it settles; a failure goes to `onError`, `console.error` by
  default). On by default only in the installed app (`isInstalledApp()`); `isEnabled` overrides it. English copy in
  `pwaMessages.en.pullToRefresh` (`pull`, `release`, `refreshing`).
  - Migrate: nothing.

## 0.4.0

- `maxPages: 0` keeps no page: a navigation goes to the network first and, when there is none (or it stays silent past
  `navigationMaxWaitMs`), to the offline page, never to an old copy. For an app whose pages are live data. The worker
  then never opens the pages cache; `startPath` with `maxPages: 0` is refused when the route module loads.
  - Migrate: nothing; a positive `maxPages` behaves as before.
- New entry `@softure-ai/pwa/testing`: the fake worker scope the package's own tests use (`FakeWorkerScope`, `answer`,
  `navigation`, `ORIGIN`, `FakeCacheStorage`), so an app unit-tests its worker options without a copy of it.

## 0.3.1

- Runs on Cloudflare Workers (runtime-providers RP-7): the manifest lists `runtimes: ["node", "workers"]` and the
  entries `.`, `./next`, `./react` are declared Workers-safe (`softure.workers`).
- `getBuildVersion` takes `SOFTURE_BUILD_VERSION` when it is set (new export `BUILD_VERSION_ENV`, declared in the
  manifest's `env`), otherwise `.next/BUILD_ID` as before. On Workers, which have no `.next` folder, the variable is
  required and its absence throws, naming it: a `dev` version would keep the first service worker forever.
  - Migrate: nothing.

## 0.3.0

- Kept files (#1255): `keptFiles: { cache, pathPrefixes }` in the worker's options answers same-origin files the page
  keeps from `<app>-<cache>` first, even under an excluded prefix, and sends the others to the network without storing
  them; the cache carries no build, so a new build keeps it. `createKeptFiles({ app, cache, budgetBytes })` in
  `@softure-ai/pwa` keeps a list of `{ url, sha256, bytes }` there: `sync(list)` downloads what is missing or has a new
  `sha256`, checks the bytes, drops what left the list or passes the budget (the list's order decides), and reports
  `{ kept, bytesKept, downloaded, removed, skipped }`; `find(url)` reads a kept copy as a `Blob`; `getUsage()`. Its
  cache is registered through `registerDeviceData`, so `clearDeviceData()` deletes it on sign-out.
- Migration: none; `ServiceWorkerConfig` has a new `keptFiles` field (`null` without the option).

## 0.2.0

- Web Share Target (#959): `shareTarget: { action, params?, files? }` in `buildManifest` / `createManifestRoute` writes
  `share_target` (a `GET` for text only, a `POST` of `multipart/form-data` when files are accepted).
  `createShareTargetRoute({ shareTarget, handle, getUser?, signInPath?, returnParam?, maxFiles?, maxFieldBytes? })` in
  `@softure-ai/pwa/next` answers `GET` and `POST`: it finds the first http(s) link in `url`, else in `text`, streams the
  accepted files part by part (hand `file.body` to `saveFile` of `@softure-ai/files`), and answers 303 to the path
  `handle` returns. A signed-out share goes to `signInPath?next=<action>?<url,text,title>` and resumes after sign-in
  (files are not kept). New in `@softure-ai/pwa`: `findSharedUrl`, `isAcceptedFile`, `readMultipart`,
  `getMultipartBoundary`, `buildManifestShareTarget`, `resolveShareTarget`, `isSameOriginPath`. No migration: the
  option is new and off by default.
- README: the screens on a theme built on `@softure-ai/ui` (#960): `UpdatePrompt`, `InstallBar`, `LaunchScreen`,
  `TopLoadingBar` and `RouteLoading` now also come from ui, with theme-flat-paint's look maps; same props, other imports.
- The manifest keeps an installed app's identity (#920): `buildManifest`'s `id` (default `startUrl`, as before), so an
  app whose start page moved keeps the `id` its installed copy was created with, and `dir`.
- `createIconRoute({ glyphScale })` (#920): a number draws the rounded and square icons at that scale (the maskable one
  keeps the kit's safe-zone default), or `{ rounded, square, maskable }` sets each shape.
- Extra origins for an offline map (#920): `pathPrefixes` (several entries per origin, the first match wins),
  `strategy: "network-first"` with `timeoutMs` (5 s, then the kept copy; with none, the network up to `assetTimeoutMs`),
  `cacheKey: { pattern, replacement }` (a normalized key, e.g. a tile host's build segment dropped) and `store: false`
  (only what the page put in the cache is kept). `getExtraOriginCacheKey` and `getExtraOriginCacheName` from
  `@softure-ai/pwa/worker` let the page fill the cache under the worker's keys. Defaults are unchanged.
- The launch counter drives any root (#923): `buildLaunchProgressScript({ rootSlot })` (and `rootSlot` in
  `LaunchProgressConfig`) names the `data-slot` it finds from its script, `launch-screen` by default; the percentage is
  `<rootSlot>-percent`. Each value it shows also writes `data-state="loading"` on the bar and its indicator, so
  theme-notion's indeterminate `TopLoadingBar` turns determinate once the counter moves. An app's stand-in script
  object for a top bar can go.

## 0.1.4

- An installed app starts offline on a silent network and after a deploy (#924): a navigation with no kept page waits
  for the network at most `navigationMaxWaitMs` (12 s), then answers the offline page, and the late page is still kept
  (the wait was unbounded, so a connection that opens and never answers held the app's start for ever); a file not kept,
  from the shell or an extra origin, fails after `assetTimeoutMs` (10 s) instead of hanging. The new `startPath`
  option (the manifest's `start_url`) is kept at install in the new build's pages with the files it names, best effort,
  so the first cold start after a deploy, whose activation drops the old build's pages, still opens offline. A
  navigation's page is kept through a `waitUntil` registered while the event is open.

## 0.1.3

- A launch screen's counter (#911): `buildLaunchProgressScript(options)` writes the inline script that moves
  theme-notion's `LaunchScreen` from the first paint, the page's finished scripts and stylesheets (Resource Timing) and
  elapsed time, capped at 99%, never falling; the shares and timing are options. `pwaMessages.en.launch.label` names
  its progress bar.
- The worker no longer keeps a navigation page whose streamed HTML ends in a sign-in redirect (Next's
  `<meta http-equiv="refresh">`) or a failed boundary (React's `$RX`): it is served, and the earlier kept copy stays.

## 0.1.2

- No code change: the first release through the package's npm trusted publisher (OIDC), without `NPM_TOKEN`.

## 0.1.1

- The content of 0.1.0, which was never published: its release stopped at the gates (ESLint ran out of memory in
  `release.yml`) before publishing, and a tag is never moved.

## 0.1.0

- Clearing the device on sign-out (#874): `registerDeviceData({ caches, indexedDb, storageKeys })` for the app and its
  modules, and `clearDeviceData()`, which clears every registered part and the worker's kept pages, tries every part
  even when another fails, skips a missing API and returns the failed part names. `LogoutForm` of
  `@softure-ai/auth/ui` runs it as `beforeSignOut`.
- The install offer for phones (#873), in `@softure-ai/pwa/react`: `installPromptStore` keeps Chromium's
  `beforeinstallprompt` from the moment the module loads (`preventDefault()` stops the mini bar, `appinstalled` forgets
  it), `openInstallPrompt()` uses it once; `pickInstallOffer` (`ios_steps`, `browser_prompt`, `none`; never on a
  desktop or in the installed app); `isIosDevice` (an iPad with a Mac user agent too), `isPhoneDevice`,
  `isInstalledApp`; the closed flag per device under `<app>:pwa-install-closed` (`getInstallOfferKey`,
  `isInstallOfferClosed`, `rememberInstallOfferClosed`), safe with a blocked storage; `useInstallOffer({ app })` →
  `{ offer, install, close }`. Copy `pwaMessages.en.install`; the bar is theme-notion's `InstallBar`.
- First version (#872): an installable app that works offline. One public prefix `/pwa/` for what a phone's installer
  fetches without cookies; the web app manifest from the theme's token values and the app's copy
  (`createManifestRoute`); the icon registry (`icon-32`, `apple-icon-180`, `icon-192`, `icon-512`,
  `icon-maskable-512`), its route on theme-kit's `drawAppIcon` (`createIconRoute`) and the head's links
  (`getIconMetadata`); the service worker served at `/sw.js` from one Node-testable function
  (`createServiceWorkerRoute`, `@softure-ai/pwa/worker`): build-named caches, network-first navigations with a 5 s
  timeout, kept pages (60, least recently kept dropped), an offline page, excluded prefixes, extra origins in their
  own cache, `skip-waiting` and `clear-pages` messages; the new-build update flow on the page (`watchServiceWorker`,
  `useServiceWorkerUpdate`); the build version (`getBuildVersion`, `/pwa/version`); `useIsOnline`.
