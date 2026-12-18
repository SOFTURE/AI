# Plan: observability-next-target-query

## Approach
- `StableHttpAttributesProcessor` gets an option `copyStableNames` (default `true`). In `onEnding`, for a server span
  whose `http.target` holds a `?`: set `url.path` from it first (when missing), then set `http.target` to the part
  before the `?` and `url.query` to `REDACTED`. The stable-name copy runs only with `copyStableNames`.
- `startObservability` installs the processor whenever traces are exported, with
  `copyStableNames: traces.stableHttpAttributes === true`, so the query is dropped even with the copy turned off.

## Decisions (auto)
- D1 Query redaction is not tied to `traces.stableHttpAttributes`: it is privacy, not naming, so turning the copy off
  must not bring the query back. The processor touches only server spans with a `?` in `http.target`, so Node.js
  apps (whose `node:http` spans carry no `http.target`) see no change.
- D2 `url.query` is set to `REDACTED` even when the span had a value there: any real value is the query itself.
- D3 Cut at the first `?` rather than rewriting to `getPath`: a full-URL target keeps its form, only the query goes.
- D4 Patch release 0.8.16: a behaviour fix with no new API; `modules/backup` asks `^0.8.2`.

## Phases
1. **Test first** (`tests/stable-http-attributes.test.ts`): a server span with `http.target=/x?name=secret` ends
   with `http.target=/x`, `url.path=/x`, `url.query=REDACTED`, and no attribute holds `secret`; the same with the
   copy off; a target without a query keeps its value and gets no `url.query`; `registerObservability` with
   `stableHttpAttributes: false` exports no query. Red before the fix.
2. **Fix**: the processor and `start.ts`.
3. README (Next.js section, option table), CHANGELOG, version bump.

## Done when
- New tests red before and green after; observability suite, typecheck, lint (with the language gate), build and CI
  green; released on npm.

## Progress
- [x] Phases 1-3: fix, tests, README (f36bda2). `tests/stable-http-attributes.test.ts` 7 tests red before the fix (5 new,
  2 OTLP tests extended with a query), 16 green after.
- [x] Release bump: observability 0.8.16 (patch, D4).
- Gates: `npm run typecheck` exit 0; ESLint on the changed files clean; `npm run lint:language` exit 0; observability
  suite 25 files, 368 tests passed; `npm run build -w @softure-ai/observability` exit 0.
