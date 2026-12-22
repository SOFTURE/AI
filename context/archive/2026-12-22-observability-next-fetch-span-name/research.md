---
change_id: observability-next-fetch-span-name
---

# Research: observability-next-fetch-span-name

Sources: `foundation/observability/src/node/stable-http-attributes.ts`, `node_modules/next/dist/server/lib/patch-fetch.js`,
`tests/stable-http-attributes.test.ts`.

- Next.js traces `fetch` with `kind: CLIENT`, `spanName: "fetch <METHOD> <url>"`, `http.url` and `next.span_name`
  holding the same text; the processor already sees these spans in `onEnding`.
- The SDK span accepts `updateName` until it has ended, so `onEnding` can rename it.
