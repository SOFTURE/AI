# Research: pwa-instant-reopen

## How it works today
- `modules/pwa/src/worker/service-worker.ts`: `navigate` races the network against `navigationTimeoutMs`, then the
  kept page, then the network up to `navigationMaxWaitMs`, then the offline page. Every same-origin GET that is not
  excluded and not a navigation goes through `fromShell` (shell first, network bounded by `assetTimeoutMs`).
- `keepShell` keeps the offline page and the assets its HTML names; `keepStartPage` the start page and its assets.
  Chunks loaded by a lazy import or a `new Worker(new URL(...))` file are named only inside scripts, never in HTML.
- `findExtraOrigin` matches by origin and whole-segment `pathPrefixes`; `/planet/` also covers `/planet`, so a host
  that serves its TileJSON at `/planet` and tiles under `/planet/<build>/…` cannot give them different strategies.

## The adopting app's worker (what it does beyond the package)
1. Opening of the installed app from the kept page: `isReload` (cache mode `no-cache`/`reload`), an `installed-app`
   message stored in `<app>-device`, `Server-Timing: kept-page` on the kept answer; the network's page is kept behind.
2. `findLazyChunks`: `"static/chunks/<name>.js"` and `"/_next/static/media/<name>-worker.<hash>.mjs"` references in a
   kept script, followed recursively at install.
3. Answers only its shell paths (`/_next/static/`, `/pwa/`, `/favicon.ico`); its data download (`/mobile/snapshot`)
   and the router's refresh requests go to the network with no time limit.
4. Tiles by a path regular expression; the style, TileJSON, sprites and glyphs network first (4 s).
5. Page side: `watchKeptPageRefresh` (refresh at once when marked, at 30 s otherwise, on return to the foreground after
   5 minutes, once per render per tab session, never offline), `takeKeptNavigation`, `announceInstalledApp`.

## Risks
- The `waitUntil` that keeps the network's page must be registered before the kept answer returns: it already is (the
  package registers it before any await).
- Reading the device cache must not create it in a browser tab: ask `caches.has` first.
