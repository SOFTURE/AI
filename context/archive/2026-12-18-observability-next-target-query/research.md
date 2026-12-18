# Research: observability-next-target-query

- Next.js (`node_modules/next/dist/server/base-server.js`, `handleRequest`) starts the server span with
  `http.method` and `http.target: req.url` (the path with its query) and names it by method, later by
  `next.route`; the name never carries the query. At the end it sets `http.status_code` and `next.rsc`.
- `StableHttpAttributesProcessor.onEnding` runs while the span is still writable, after Next.js's `finally` has set
  its last attributes, so overwriting `http.target` there reaches the exporter (the exporter sees the span only in
  `onEnd`).
- The processor is installed only when `traces.stableHttpAttributes` is `true` (default in the Next.js adapter,
  `false` in `startObservability`). An app that turns it off would keep the query in `http.target`.
- The `node:http` instrumentation already marks a request with a query by `url.query=REDACTED`
  (`startIncomingSpanHook` in `src/node/start.ts`), keyed on `url.includes("?")`. Its spans carry stable attributes
  (`url.path`, `url.query`), so a server-span rule keyed on `http.target` leaves them alone.
- `http.target` may be a full URL on some servers (`getPath` handles both); cutting at the first `?` keeps the form of
  the target and removes only the query.
