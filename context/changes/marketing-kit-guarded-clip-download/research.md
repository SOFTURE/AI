# Research: marketing-kit-guarded-clip-download

## Current behaviour
- `download(url, dir, options)` (`src/footage/pipeline.ts`): one `fetch(url, { signal })`, default redirect mode
  (followed), `response.arrayBuffer()` into memory, written to `<file>.part`, copied to the file. No time limit
  unless the caller's signal ends it. Failures are `err(...)` with the `process` kind.
- `prepareFootage` writes `<buildDir>/clips/<clip.id>.mp4|.json`; the paid cache writes `<cacheDir>/<film.id>/...`.
  Ids are checked by the config schema (`ID_PATTERN`, lowercase words joined by hyphens) only in the CLI path.

## Existing helpers
- `@softure-ai/security/server`: `downloadGuardedFile` (pinned lookup, redirects checked, streaming, cap) and
  `isPublicAddress`. Its entry imports `drizzle-orm` and `@softure-ai/db` at load; the package's peers include
  `drizzle-orm`, and `@softure-ai/db`'s peers `pg`, `@electric-sql/pglite` and `esbuild`. `@softure-ai/core` has no
  outbound guard.
- Node: `fetch` with `redirect: "manual"` answers the 3xx response itself with its `location`; `node:dns/promises`
  `lookup(host, { all: true })` gives every address; `node:net` `BlockList` and `isIP` check ranges and literals;
  `stream/promises` `pipeline` with an async generator streams a web body to a file with a running byte count.

## Risks
- Callers that passed a `fetch` keep it as the transport; the checks run around it, so a test fake still sees only
  allowed hops. A host name needs resolving: tests pass `resolveHost`.
- A clip on a private host (a local server) is refused now; a local file path still works and is the documented way.
