# Research: pwa-kept-page-open-client

## Findings

1. **Why the old build returns.** The kept pages live in `<app>-pages-<build>` of the worker that runs. After a
   deploy the new worker installs but waits (the app shows the new-build prompt), so the old worker still controls
   the page and still holds the old build's kept page. Its `navigate()` answers every non-reload navigation of an
   installed-app device from that page, including the hard navigation Next.js starts when the RSC answer of
   `router.refresh()` names another build. Nothing in the request tells an opening from that navigation today, since
   both carry the cache mode `default`.
2. **What tells them apart.** A navigation an open document starts (`location.href = …`, `location.assign`, a plain
   link) carries that document as its referrer: the request's `referrer` is a URL of the app's origin under the default
   policy (`strict-origin-when-cross-origin`) and under `origin` or `same-origin`. An opening from the home-screen icon,
   a notification (`clients.openWindow`) or the address bar carries no referrer (`""` in the worker); a link from
   another site carries that site's origin. `FetchEvent.replacesClientId` would name the replaced document, but
   browsers leave it empty, so it cannot be relied on.
3. **Option 1 (page-side build check)** needs a request to `/pwa/version` before each kept-page refresh and a guarded
   `location.reload()`. It adds a round trip on every instant opening and works only when the version route is not a
   static prefix (option 3). The worker-side fix removes the cause for every page, whatever the refresh callback does.
4. **Option 3.** The default `staticPrefixes` (`/_next/static/`, `/pwa/icons/`) do not cover `/pwa/version`; an app that
   widens them to `/pwa/` gets the version answered from the shell. Worth one line in the README.
5. **Limits.** An app with `Referrer-Policy: no-referrer` sends no referrer, so its in-app hard navigations still look
   like openings; it keeps today's behaviour. A slow network (past `navigationTimeoutMs`) still falls back to the kept
   page, as for a browser tab.

## Recommendation

Option 2 in the worker: a navigation whose referrer is a URL of the app's own origin is not an opening, so it asks the
network first (the same path as a reload). Plus the README note of option 3. Option 1 is not needed.
