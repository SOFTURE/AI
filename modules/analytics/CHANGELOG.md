# Changelog

Newest first. Each version lists what changed for an app that uses `@softure-ai/analytics`. When an app has run a version in
production, the version gets a line `verified in: <app>@<commit>` ([docs/05](../../docs/05-adoption-playbook.md),
"Definition of done"). Versions before the first one below are described in their GitHub Releases (`analytics@x.y.z`).

## 0.4.1

- The funnel endpoint logs a warning (`console.warn`) when a step goes over `funnel.rateLimit`, naming the
  step and the limit, at most once a minute per step. The bucket is shared, so during a flood real visits
  to that step are not counted either; the README says so.
  - Migrate: nothing.

## 0.4.0

- The public funnel endpoint is rate-limited: `funnel.rateLimit` (default `{ perMinute: 600 }`) is a
  token bucket per step held in each process's memory, keyed by nothing about the visitor. A beacon or
  pixel past it gets the same answer as a counted one (204 or the GIF), counts nothing and writes
  nothing. `false` turns it off for an app with its own limiter in front. `DEFAULT_FUNNEL_RATE_LIMIT`
  is exported.
  - Migrate: nothing, unless one step really gets more than 600 beacons or pixels a minute on one
    instance: raise `funnel.rateLimit.perMinute`.

## 0.3.6

- `getFunnelDays(ctx, { days })` and `formatFunnelDays(report)` in `./server`: the funnel one day at a time (every
  channel summed, every day of the window present, oldest first) in one query, and as a plain-text table for an
  operator's script. Moved from an adopting app, which derived the days from one report per window.
  - Migrate: nothing.

## 0.3.5

- `./jobs` is declared Workers-safe (`softure.workers`, runtime-providers RP-4): its handlers run from the
  Workers Cron Trigger of `@softure-ai/jobs/workers` as well as from the Node worker.
  - Migrate: nothing.

## 0.3.4

- Runs on Cloudflare Workers (runtime-providers RP-7): the manifest lists `runtimes: ["node", "workers"]` and the
  entries `.`, `./server`, `./next`, `./next/channel-keeper`, `./proxy`, `./client`, `./ui` are declared Workers-safe (`softure.workers`). Request-path code reaches the database through
  `@softure-ai/db/request` (db `^0.1.15`); the CLI keeps the root entry.
  - Migrate: nothing.

## 0.3.3

- **Dependencies:** `zod` ^4.6.7 (was ^4.6.5), so a fresh install takes the fixed zod release.

## 0.3.2

- **`funnel.wire.channelField` names the limit again under zod 4.6.6+ (#1101):** with zod 4.6.6 or newer (the fix for
  GHSA-mrhx-c7xc-m3w5), a list of more than 4 fields failed with only `Invalid input`. The check now says `takes at
  most 4 fields` again. Migrate: nothing.

## 0.3.1

- `createChannelTagger().tag` returns `null` again for a navigation whose `Referer` is not a valid URL (#702); 0.3.0
  threw `TypeError: Invalid URL`, so an app's `proxy.ts` answered 500. Nothing to change in the app.

## 0.3.0

- `channel.legacyParams` (#689): earlier names of the channel parameter, read after `param` and never written, so an
  app can rename its links (`?z=` → `?ref=`) without losing the ones already shared. Every reader (`readChannel`,
  `getChannel`, `getChannelFromSearchParams`, `hasChannelParam`, the keeper, the funnel endpoint's `Referer`) takes
  `param` first, then each legacy name; `withChannel`, `tagPath`, the tagger and the keeper write `param` only, and a
  navigation through a valid legacy name is moved to `param` (a 307 from the tagger, `replaceState` from the keeper).
  `getChannelRule` hands the browser `legacyParams` too. Up to 4 names, each once, none equal to `param`.
- `funnel.wire.channelField` takes a list of up to 4 field names as well as one (#689), so pages cached before a
  rename keep sending their channel; one value in all counts, as with `stepFields`. Its parsed type widens to
  `string | string[] | null`.
- Migrate (optional): an app renaming its parameter sets `channel: { param: "<new>", legacyParams: ["<old>"] }`, and,
  only if its pages send the channel in the beacon body, `funnel.wire.channelField: ["<new>", "<old>"]`. Nothing else
  changes: `<ChannelKeeper />` and the tagger pick the names up from the config. Without `legacyParams` nothing
  changes.

## 0.2.1

- `@softure-ai/analytics/jobs` (#491): `analyticsJobHandlers` and `createAnalyticsJobSchedules({ keepDays })` run
  `pruneFunnelCounts` daily as a `@softure-ai/jobs` schedule; `@softure-ai/jobs` (^0.1.1) is a new optional peer. Migrate
  (optional): an app with `@softure-ai/jobs` adds `...createAnalyticsJobSchedules({ keepDays })` (the days it kept
  so far) to `jobs({ schedules })` and `...analyticsJobHandlers` to its worker's handlers, then removes its own cron.
  Without jobs nothing changes.

## 0.2.0

- **Breaking (#446):** the built-in `pl` dictionary is gone; English is the only built-in copy and the fallback for
  every other locale, which is now any BCP 47 tag. Migrate: an app that shows Polish keeps its own translation and
  passes it as the overrides for its locale, `analytics({ messages: { pl: myTranslation } })`; a key it leaves out
  reads English.

## 0.1.11

- `createFunnelRoute({ getContext })` (`/next`): the endpoint counts in the context the app hands in (e.g. a
  test database) instead of the registered config's database. An app no longer keeps a copy of the route to
  inject one (#324).
- The funnel's days come from core's `toCalendarDay` and `addCalendarDays` instead of local copies; `formatDay`
  (`/server`) stays and returns the same days. Requires `@softure-ai/core` `^0.1.9` (#312).

## 0.1.10

- The first-party origins include the config's `origins.trustedOrigins` (between `appOrigin` and
  `analytics({ origins })`), and `Host` and `X-Forwarded-Proto` are read with core's rule (#311). Needs
  `@softure-ai/core` 0.1.8.

## 0.1.9

- `funnel.steps[].pages` on a `pixel` step: the pathnames (`["/"]`) or a predicate `(page: URL) => boolean`
  naming the pages the pixel sits on. The endpoint counts a pixel only from one of them; from any other
  first-party page it answers the same GIF and counts nothing, so a link prefetch that loads another page's
  pixel no longer counts that step. Without `pages` a pixel counts from any first-party page, as before;
  the README warns about prefetch. Exports `FunnelStepPages` and `MAX_STEP_PAGES`.
- `createChannelTagger(config, { targets })`: the navigations `tag` may redirect, as pathnames
  (`["/register"]`) or a predicate `({ target, source }) => boolean`. Without it every path is tagged, as
  before. A bad list throws at startup; a throwing predicate is logged and tags nothing. Exports
  `ChannelTargets` and `ChannelTargetContext`.
- `tag` redirects on the request URL's own origin when `Host` names it and is not configured (a dev server
  or test stack on `localhost:<port>`), instead of jumping to `appOrigin`; the scheme follows
  `X-Forwarded-Proto`. A request whose `Host` is another unconfigured host still goes to `appOrigin`.
- `isNavigation(request)` is exported from `/proxy`; the README lists the headers it needs, so an app's
  tests can build a request `tag` acts on.

## 0.1.8

- `analytics({ origins })`: extra first-party origins (a public site on the apex next to the product on
  `appOrigin`). The funnel endpoint counts pages on any of them, `readChannel` and the proxy piece read a
  tag from them, and `getChannelRule` hands them to the browser.
- Behind a reverse proxy, the origin a request was sent to comes from `Host` (scheme from
  `X-Forwarded-Proto`), accepted only when configured (`readPublicOrigin`, `getFirstPartyOrigins` in
  `/server`). `tag` redirects on that origin instead of always on `appOrigin`.
- `carry` keeps a relative `Location` relative instead of resolving it against the request URL, which
  behind a proxy names the server's internal host.
- `createChannelTagger(config, { channelFromReferer })` tags navigations from untagged first-party pages.
- `<ChannelKeeper />` tags links to another first-party origin on click (`createChannelKeeper(rule).tagLink`),
  and now applies `normalize` in the browser as documented.
- `<FunnelPixel>` takes `className`, decodes asynchronously and is positioned absolutely without a class.
- `funnel.isKnownChannel(channel, ctx)` keeps channels the app knows from its own tables past the daily cap.

## 0.1.7

- `funnel.wire`: the step may come under several field names (`stepFields`, the first is sent by
  `<FunnelPixel>`, `<FunnelBeacon>` and `createFunnelReporter`), and `channelField` lets a beacon or pixel
  carry its channel.
- `funnel.channelFromReferer(page)` derives a channel from the URL of an untagged page a step was sent from.
- `channel.normalize: "trim-lowercase"` repairs a tag before the checks, on the server and in the
  browser keeper (`ChannelRule.normalize`).

## 0.1.6

- Adapters and commands use the configured database handle.
- `module.json` names `security` as an optional dependency (its body reader is used as a library).
