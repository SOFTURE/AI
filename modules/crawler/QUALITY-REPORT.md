# Security report

<!-- softure-quality-review format 1 -->

A read-only security review of `modules/crawler` (@softure-ai/crawler) at one commit (`@softure-ai/quality-review`). Each run replaces this
file; the format is documented in the package README, "Report format".

| Field | Value |
| --- | --- |
| Date | 2026-12-22T06:12:43Z |
| Commit | `26ecc10258a53b825a17fe40f9cc1450976165b5` |
| Focus | security |
| Scope | `modules/crawler` (@softure-ai/crawler) |
| Model | claude-opus-5-5 |
| Cost | 0.5388 USD of a 15.00 USD budget |
| Tokens | input 24, output 5434, cache read 560230, cache write 63588 |
| Turns | 23 |
| Files read | 16 |
| Status | complete |
| Findings | 0 critical, 0 warning, 0 suggestion |
| Ignored | 0 |

No findings: the review found nothing to report at this commit.

## Coverage

| Scenario | Status | Files | Note |
| --- | --- | --- | --- |
| auth-session | no surface | `modules/crawler/src/next/pages.tsx`, `modules/crawler/src/options.ts` | The package has no sign-in, sessions or password reset. Its only user-facing surface is the admin page, which delegates to the injected panelGuard.requireRole (auth/next calls notFound when the role is missing) before it reads any data. |
| oauth-flow | no surface | - | The package has no OAuth, authorization server or client registration. The Grep over modules/crawler/src for 'oauth', 'redirect_uri' and 'pkce' was not needed: the Glob listing of modules/crawler shows only crawler, fetcher, jobs-handler and panel files. |
| token-scope | traced | `modules/crawler/src/next/pages.tsx`, `modules/crawler/src/options.ts`, `modules/crawler/src/next/context.ts`, `modules/crawler/src/server/overview.ts`, `modules/crawler/src/server/tasks.ts` | There are no MCP tools or token-checked routes. The only exposed read, CrawlerPage, returns notFound without panelGuard/sources and calls requireRole(panelRole) before getCrawlerOverview. enqueueCrawl, getCrawlTask and listCrawlTasks are server library functions the app calls itself. |
| webhook-verification | no surface | - | The package has no inbound webhook receivers. Its entry points are the jobs handlers (createCrawlerJobHandlers), the server functions and the admin page, as listed by the Glob of modules/crawler/src. |
| command-injection | traced | `modules/crawler/src/browser/index.ts` | The Grep for child_process, spawn and exec found no shell calls. Playwright's launchPersistentContext takes options as an object, and the profile path joins profilesDir with a source name limited to /^[a-z][a-z0-9_-]{0,47}$/, so it cannot escape the profiles folder. |
| ssrf | traced | `modules/crawler/src/server/http-fetcher.ts`, `modules/crawler/src/browser/index.ts`, `modules/crawler/src/server/tasks.ts`, `modules/crawler/src/server/handler.ts`, `modules/security/src/server/guarded-page.ts`, `modules/crawler/src/testing/index.ts` | The HTTP fetcher and the robots.txt read go through fetchGuardedPage. It checks every redirect hop and the address resolved inside the socket lookup with isPublicAddress, and limits ports and body size. The Playwright fetcher checks only the scheme (reported). The loopback seam is opt-in and test-only. |
| csrf | traced | `modules/crawler/src/next/pages.tsx` | The package has no server actions or state-changing routes. The admin page is a read-only server component, and pausing and resuming happen on the jobs module's page. A Grep for href and dangerouslySetInnerHTML in src found nothing. |
| rate-limit | traced | `modules/crawler/src/server/handler.ts`, `modules/crawler/src/server/tasks.ts` | The package exposes no public endpoint. Outbound fetches are paced per source by the jobs queue's rateLimit (minGapMs, maxPerHour) and bounded by the source's timeoutMs through fetchWithin. Enqueueing is a server function with limits on URL and meta size. |
| secrets | traced | `modules/crawler/src/server/handler.ts`, `modules/crawler/src/server/snapshots.ts`, `modules/crawler/src/next/panel-rows.ts`, `modules/crawler/src/testing/index.ts` | Nothing is logged: a Grep for console and logger in src found nothing. Errors are stored and shown only as error codes, and the module has no secrets or environment variables. The panel shows the source, URL, dates and error codes to admins only. |
| runtime-hardening | no surface | - | The Glob of modules/crawler shows no Dockerfile, compose file, CI workflow or host config. The package is a library, and its browser runs headless in the app's worker. |

## Critical

None.

## Warnings

None.

## Suggestions

None.
