# @softure-ai/crawler

Paced crawling of public pages from several sources (maps listings, booking portals, company websites, search
results), each source with its own budget. Built on `@softure-ai/jobs` (one queue per source) and
`@softure-ai/files` (the stored pages), for an app that collects data about businesses and must stay polite: a source
that shows a CAPTCHA stops on its own while the others go on, and every fetched page is kept, so a better parser runs
again over what was already fetched.

## 1. What it provides

- **Sources defined in code** (`defineCrawlSources`): per source the fetcher (`http` or `browser`), pacing
  (`minGapMs` plus jitter), an hourly cap, concurrency, a hard time limit per fetch, block and gone-page markers, and
  the parser `(page, task) => ParseResult`.
- **One jobs queue per source** (`crawl.<source>`, from `crawlerJobQueues(sources)`), so pacing, pauses and the
  backlog are per source and shared by every worker. A crawl task is a row per source and URL (`crawler.tasks`) and
  a job with the dedup key `crawl:<task id>`.
- **Three kinds of trouble told apart:**
  - a **block** (a status such as 429, a URL such as `/sorry/`, visible text such as "unusual traffic", a challenge
    page's HTML, or the parser's `pageBlocked`): the source's queue pauses (`pauseQueueLater`) for `pauseSeconds`,
    twice as long for each block in a row up to `maxPauseSeconds`, the attempt is given back and the task waits;
    other sources keep going;
  - a page that is **gone or private** (404, 410, the source's markers, robots.txt, the parser's `pageUnavailable`):
    the task ends `unavailable` and is not retried;
  - a **transient** failure (a timeout, a 5xx, a dropped connection, a browser crash): tried again after
    `transientDelaySeconds` without counting as a failure, up to `transientRetries`; then it counts.
  Other HTTP errors and URLs the fetcher refuses count as failures; `maxAttempts` of them end the task `failed`.
- **Snapshots**: every page that reaches the parser is stored gzipped in `files` (kind `crawler-snapshot`, owner
  `crawler:<source>`, expiry `snapshots.ttlSeconds`), once per source and content (SHA-256): a second fetch of the
  same content reuses the file and extends its expiry. The task links it (`snapshotFileId`).
- **`reparseSource(ctx, sources, { source, since })`**: the current parser over the stored pages, no fetch.
- **Fetchers**: the HTTP fetcher on `@softure-ai/security`'s guarded page fetch (every redirect checked against
  private and loopback addresses, a body cap, the page's charset) that honours robots.txt; the Playwright fetcher
  (`/browser`) with a persistent profile per source, resource blocking, a selector to wait for and a person-like
  scroll. Both run under the source's hard limit.
- **An admin page** (`CrawlerPage`): each source with its state (running, paused until, idle), the pause reason, the
  queue depth, tasks by status, the last block and the last page, and the newest snapshots.
- **`/testing`**: a fake browser fetcher, a local HTTP fixture server and the loopback seam for the HTTP fetcher.

## 2. Installation

```bash
npm install @softure-ai/crawler @softure-ai/jobs @softure-ai/files @softure-ai/core @softure-ai/db drizzle-orm zod
npm install playwright   # only for sources with fetcher: "browser"
npx playwright install chromium
```

The admin page also needs `@softure-ai/ui`, `next` and `react`, and `@softure-ai/auth` for its role check.

## 3. Configuration

```ts
// src/crawl/sources.ts
import { ok, err } from "@softure-ai/core";
import { defineCrawlSources, pageUnavailable } from "@softure-ai/crawler";

export const sources = defineCrawlSources({
  listings: {
    fetcher: "browser",
    pacing: { minGapMs: 20_000, jitterMs: 10_000 },
    maxPerHour: 120,
    block: { text: ["sign in to continue"] },
    unavailable: { text: ["this place is permanently closed"] },
    browser: { waitForSelector: "h1", scroll: { steps: 4 } },
    parse: (page, task) => {
      const name = readName(page.html);
      if (name === null) return err("app.no_name");
      return ok({ name, campaign: task.meta.campaign });
    },
  },
  sites: { fetcher: "http", pacing: { minGapMs: 3000, jitterMs: 2000 }, parse: parseCompanySite },
});
```

```ts
// softure.config.ts
import { crawler, crawlerJobQueues } from "@softure-ai/crawler";
import { files } from "@softure-ai/files";
import { jobs } from "@softure-ai/jobs";
import { sources } from "./src/crawl/sources";

modules: [
  jobs({ queues: { ...crawlerJobQueues(sources) } }),
  files({ storage: createLocalStorage({ dir: "/data/files" }) }),
  crawler({ sources, userAgent: "Mozilla/5.0 (compatible; acme-bot; +https://acme.example/bot)", panelGuard }),
];
```

| Option | Default | Meaning |
| --- | --- | --- |
| `userAgent` | `Mozilla/5.0 (compatible; softure-ai-crawler)` | the `user-agent` of every fetch; its token (`acme-bot`) is the name looked up in robots.txt |
| `robots.honour` | `true` | skip URLs robots.txt disallows (the task ends `unavailable`, `crawler.robots_disallowed`); a robots.txt that cannot be reached (5xx, a timeout, a network failure) holds the page and the task is tried again (`crawler.robots_unreachable`, a transient failure); a source may set `robots: false` |
| `robots.cacheSeconds` | `3600` | how long a site's robots.txt stays in the worker's memory (an unreachable one is not kept: each retry reads it again); the worker keeps at most 1000 sites and about 32 MiB of rules and drops the oldest first; a robots.txt with more than 5000 rules for the crawler is read as disallow all |
| `http.timeoutMs` | `30000` | the HTTP fetcher's limit for one page (the source's `timeoutMs` still applies) |
| `http.maxBytes` | 5 MiB | body bytes kept after decompression; a longer page is cut |
| `http.allowedPorts` | `[80, 443]` | ports a URL and its redirects may name |
| `snapshots.ttlSeconds` | 30 days | how long a stored page is kept |
| `sources` | none | the app's sources, for the admin page |
| `panelRole` | `admin` | the role that may open the admin page |
| `panelGuard` | none | `{ requireRole, authorizeRole }` from `@softure-ai/auth/next`; without it the page is "not found" |
| `routes.panel` | `/admin/crawler` | the page's path |

A source (`defineCrawlSources`; names are lowercase letters, digits, `_` and `-`):

| Field | Default | Meaning |
| --- | --- | --- |
| `fetcher` | `http` | `http` or `browser` (needs `fetchers.browser` in the worker) |
| `pacing` | `{ minGapMs: 10000, jitterMs: 5000 }` | jobs `rateLimit`: after a fetch, none until `minGapMs` plus up to `jitterMs` |
| `maxPerHour` | none | runs of the source in any hour, the cap of its jobs queue's `rateLimit` (a rolling hour, beside the pacing); at the cap the tasks wait pending until the oldest run leaves the hour |
| `concurrency` | `1` | fetches of the source one worker runs at once |
| `maxAttempts` | `3` | counted failures before the task is `failed` |
| `transientRetries` | `5` | transient failures retried without counting |
| `transientDelaySeconds` | `60` | the delay before a transient failure is tried again |
| `timeoutMs` | `45000` | the hard limit of one fetch; past it the fetch is aborted (a transient failure) |
| `robots` | the module's `robots.honour` | honour robots.txt for this source |
| `block.urls` / `.text` / `.html` / `.statuses` | the defaults below | added to the defaults; `block.replaceDefaults: true` drops them |
| `block.pauseSeconds` / `.maxPauseSeconds` | `900` / `21600` | the first pause and the longest one |
| `unavailable.statuses` / `.urls` / `.text` | `404`, `410` | a gone or private page |
| `browser.blockResources` | `["image", "media", "font"]` | resource types the browser does not load |
| `browser.waitForSelector` | none | wait for it before reading the page (a page without it is still read) |
| `browser.scroll` | `{ steps: 0, delayMs: 700 }` | scroll like a person before reading (lazy lists) |
| `parse` | (required) | `(page, task) => ParseResult` |

Default block markers: statuses `429`; final URL `/sorry/`, `captcha`, `cf-challenge`, `/cdn-cgi/challenge`; raw HTML
`cf_chl_opt`, `cf-challenge`; visible text `unusual traffic`, `verify you are human`, `are you a robot`, `complete the
captcha`, `solve the captcha`. Text markers are matched against the page's visible text (scripts, styles and tags
dropped, case ignored), so a contact form's reCAPTCHA script is not a block. Add a source's login wall to `block.text`
or `block.urls`; add `403` to `block.statuses` for a source that answers a refusal with it.

**The parser** gets the page (`url`, `finalUrl`, `status`, `html`, `fetchedAt`, `isSnapshot`) and the task (`meta`
is what `enqueueCrawl` got) and returns:

- `ok(value)`: stored as the task's `result` (JSON); the task is `done`;
- `pageUnavailable(code)`: the task ends `unavailable` with `code` (the snapshot is kept);
- `pageBlocked(code)`: a block the markers missed: the source pauses, nothing is stored;
- an `Err`: kept as `parseError`, the task is `done` (a fetch would give the same page; fix the parser and
  `reparseSource`). A throw or a value that is not JSON is `crawler.parse_threw` / `crawler.result_not_json`.

**Enqueueing** (in the caller's transaction when `ctx.db` is one):

```ts
import { enqueueCrawl } from "@softure-ai/crawler/server";

const queued = await enqueueCrawl(ctx, sources, { source: "listings", url, meta: { campaign: campaign.id } });
// queued.value.task.id; crawler.unknown_source, crawler.invalid_url, crawler.invalid_meta
```

One task per source and URL. A new or `failed` task gets a job; a `pending` one joins its live job; a `done` or
`unavailable` one is returned as it is unless `refresh: true` (a periodic refresh fetches it again). `getCrawlTask`
and `listCrawlTasks` read tasks.

**The worker:**

```ts
// scripts/worker.ts
import { createCrawlerJobHandlers } from "@softure-ai/crawler/server";
import { createPlaywrightFetcher } from "@softure-ai/crawler/browser";

const browser = createPlaywrightFetcher({ profilesDir: "/data/crawler-profiles", locale: "pl-PL" });
await runJobWorkerProcess({ config, handlers: { ...createCrawlerJobHandlers({ sources, fetchers: { browser } }) } });
await browser.close();
```

The browser reaches public addresses only: every connection it opens (the page, each redirect, subresources,
WebSockets) goes through a local proxy the fetcher starts, which refuses loopback, private, link-local and other
non-public addresses (`isPublicAddress` of `@softure-ai/security`) and ports outside `allowedPorts` (default 80 and
443), and connects to the address it checked. A refused page, also one reached through a redirect, ends as
`crawler.invalid_url`; a refused subresource is not loaded. Tests reach a fixture server on loopback with the second
argument, `createPlaywrightFetcher(options, loopbackHttpSeam)` from `/testing`; never in production.

Queues are created with `shutdown: "release"` (a deploy hands a fetch back instead of waiting for it), a lease of
twice the source's limit, and `maxAttempts` of the job covering the task's failures and transient retries: the
crawler fails the job when the task's own limits are used. An operator pauses or resumes a source on the jobs page
(`crawl.<source>`).

**Re-parsing:** `reparseSource(ctx, sources, { source, since? })` runs the current parser over the snapshots of the
source's `done` and `unavailable` tasks (fetched at or after `since`) and returns `{ reparsed, failed, unavailable,
expired, skipped }`; a task whose snapshot expired is left as it was, and so is a task that changed while its page was
parsed (`skipped`, for example a refresh queued meanwhile). Run it from a script or a manual jobs schedule.

## 4. Mounting

```ts
// app/admin/crawler/page.tsx
export { CrawlerPage as default } from "@softure-ai/crawler/next";
```

The page needs `panelGuard` and `sources` in `crawler({ ... })`; `getCrawlerOverview(ctx, sources)` (`/server`) gives
the same data to a page of the app's own, `toCrawlerPanelData` (`/next`) and `CrawlerPanel` (`/ui`) render it.

## 5. Migrations and tables

Schema `crawler`, migration `0001_create_crawler.sql`:

- `crawler.sources`: per source the blocks in a row, the last block's reason and time, the pause it set and the last
  page.
- `crawler.tasks`: one row per source and URL (unique on `source, md5(url)`): status (`pending`, `done`,
  `unavailable`, `failed`), counted and transient failures, the last error code, HTTP status, final URL, the
  snapshot's file id and SHA-256, fetch time, result, parse error.

The snapshots are rows of `files.files` with kind `crawler-snapshot`; `pruneFiles` removes them when they expire. An
app with `quotaBytesPerOwner` gives each source (owner `crawler:<source>`) that quota.

## 6. Environment variables

None. The browser's profiles folder and the user agent are options.

## 7. Switches

None.

## 8. Appearance

`CrawlerPanel` slots (`classNames`): `root`, `section`, `sectionTitle`, `list`, `item`, `header`, `title`, `status`,
`details`, `detail`, `empty`; `unstyled` drops the defaults. Items carry `data-state` (`running`, `paused`, `idle`) or
`data-status` (the task's status).

## 9. Copy

`src/messages/en.ts`: `page`, `sources` (state labels, pause, queue, task counts, last block, last page) and
`snapshots` (status labels, fetch time, parse error). Codes (`crawler.blocked`, `text:unusual traffic`) are shown as
they are.

## 10. Hooks

None of its own. `jobs({ onQueuePaused })` sees every block (`crawl.<source>`, code `crawler.blocked`): send an
operator alert from there. The hourly cap pauses nothing; it holds the tasks back at the claim.

## 11. GDPR

Nothing per user: the crawler stores public pages of businesses. If a source's pages name people, the app's own
privacy contributor decides what of its results to export or delete; snapshots expire with `snapshots.ttlSeconds`.

## 12. Limitations

- No proxies, no CAPTCHA solving, no fingerprint evasion: a block pauses the source, and that is the answer.
- Parsers of specific sites and matching the results to companies are the app's (or another package's) job.
- The Playwright fetcher opens any URL the browser reaches; the SSRF guard covers the HTTP fetcher only. Give the
  browser only URLs of the source's own site.
- The hourly cap counts runs (claims of the source's queue), so a robots.txt refusal or a transient failure spends its
  share too.
- A robots.txt that answers 5xx or cannot be read allows everything (RFC 9309 reads 5xx as "disallow all").
- Node only (Playwright, `node:zlib`).

## Build

`npm run build -w modules/crawler` runs `tsc -p tsconfig.build.json`. In this repository the export condition
`@softure-ai/source` points tests and type checks at `src/`. Releasing:
[scripts/release/README.md](../../scripts/release/README.md).
