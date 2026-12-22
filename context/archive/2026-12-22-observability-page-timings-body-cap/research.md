---
change_id: observability-page-timings-body-cap
---

# Research: observability-page-timings-body-cap

Sources: `foundation/observability/src/next/page-timings-route.ts`, `src/page-timings.ts`,
`tests/page-timings-route.test.ts`.

- `Number(null ?? "0")` is 0 and `Number("many")` is `NaN`; `NaN > cap` is false, so both fall through to
  `request.text()`, which buffers the whole stream before the size check.
- A `Request` built with a `ReadableStream` body and `duplex: "half"` has no `content-length`; its `pull` and `cancel`
  callbacks show how much the route read and whether it stopped the stream.
- The text is decoded once from the collected bytes, so a multi-byte character split across chunks stays intact.
