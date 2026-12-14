# Research: observability-page-timings

## Findings
- Metrics: `startObservability` registers a global `MeterProvider` (OTLP proto) when metrics export; route code
  running after `register()` can use `metrics.getMeter`. Without a provider the API's meter is a no-op, so the route
  records nothing and still answers 204 (an app without export pays nothing).
- Next.js App Router exposes no "soft navigation finished" event; `usePathname` changes when the new route commits,
  which with `loading.tsx` is the skeleton, not the screen. The screen counts as shown when the app's own
  `isSettled()` (e.g. no skeleton in the DOM) holds after the path changed, checked once per frame; the time is taken
  after a second animation frame, when the settled frame has been painted.
- `navigator.sendBeacon` sends same-origin cookies and survives `pagehide`; a `Blob` typed `application/json` keeps
  the body JSON. When it refuses (queue full) a `fetch` with `keepalive` is the fallback.
- `PerformanceNavigationTiming` (`responseStart`, `loadEventEnd`) and the paint entry `first-contentful-paint` are
  relative to the navigation start, so they are the hard load's timings as they are. `loadEventEnd` is 0 until the
  load handlers finished: read it in a task after `load`.
- Prometheus names: `browser.page.timing` with unit `s` becomes `browser_page_timing_seconds_{bucket,sum,count}`
  with labels `route`, `device`, `timing`.
- Tests: `happy-dom` (root devDependency) for the browser part, as `modules/jobs/tests/use-jobs-change.test.tsx`;
  `InMemoryMetricExporter` for the histogram, as `tests/server-span-metrics.test.ts`.

## Risks
- A label from the client: refused unless it is one of the app's patterns (zod enum).
- A flood of reports: the app's `limit`; the body is capped at 16 KB and 50 entries.
