---
change_id: observability-page-timings
title: "observability: a browser reports its own page and screen load timings to the app"
status: archived
archived_at: 2026-12-14
roadmap_item: null
issue: null
branch: claude/observability-page-timings
created: 2026-12-14
updated: 2026-12-14
---

## Intent

An adopting Next.js app cannot see how long its screens take in the browser when a third-party beacon (here
Cloudflare Web Analytics) stops sending: the package has no browser telemetry, on purpose, because an OTLP token
must not reach a client bundle. `@softure-ai/observability/browser` measures each hard load (Navigation Timing:
time to first byte, first contentful paint, load) and each screen change inside the app (from the click to the new
screen painted and settled) and sends them in batches with `sendBeacon` to an app route, labelled by route pattern
(never an id) and device kind (phone or desk). `createPageTimingsRoute` (`/next`) validates a batch against the app's
route patterns and records the histogram `browser.page.timing` (s) by route, device and timing, which the app's
existing metric export carries to Prometheus. No token, no third party, no personal data.

## Context

- `foundation/observability` exports `.`, `/node`, `/workers`, `/next`; README "No browser telemetry".
- `src/node/request-db-time.ts` is the histogram pattern (explicit buckets through `advice`).
- `@softure-ai/jobs` 0.1.18 `createJobsChangeRoute` is the route-factory pattern (`isAllowed`, typed answers, no-store).
- Found by an adopting app's speed review: no browser timing for three days after the third-party beacon went quiet.

## Constraints

- The browser entry imports nothing (no OpenTelemetry, no zod): a few kilobytes in a client bundle.
- Route labels come only from the app's pattern list: the client sends the pattern, the server refuses any other.
- Bounded series: routes × 2 devices × 4 timings.
- The app decides who may report (`isAllowed`) and how often (`limit`); the package holds no rate limiter.

## Notes

- frame skipped: the need and the outcome are fixed by the adopting app's roadmap item; no competing framing.

## Done

- `@softure-ai/observability` 0.8.13: `./browser` `startPageTimings` and `matchRoutePattern`; `./next`
  `createPageTimingsRoute` and `PAGE_TIMING_METRIC_NAME` (`browser.page.timing`, s, by route, device, timing).
  README "Browser page timings", CHANGELOG.

- Archived 2026-12-14: ships in `@softure-ai/observability` 0.8.13.
