# Plan: files-slow-link-for-tests

## Approach
`startSlowLink({ handle, roundTripMs, bytesPerSecond, readTimeoutMs, dropPuts })` starts a node HTTP server on a free
port. Per request: half the round trip, then the body read no faster than the rate (unread bytes push back on the real
sender over TCP); a body that cannot be in before the read timeout is answered `502` and its socket closed; a PUT named
in `dropPuts` loses its socket after half its body; an abandoned body never reaches the route. A whole body becomes a
`Request` with the origin the route expects, the answer waits the other half of the round trip. `stats` counts PUTs,
timeouts, drops, abandoned bodies and the most requests in flight.

## Phases
1. **Link and tests (test-after).** `src/testing/slow-link.ts`, export from `src/testing/index.ts`;
   `tests/slow-link.test.ts`: (a) a file crosses whole with 6 chunks in flight and none cut; (b) a chunk needing twice
   the read timeout is cut on every attempt and nothing is held (the 4 MiB chunk on a phone); (c) three dropped PUTs are
   retried and the file arrives whole; (d) a link dropped past the retries answers `files.network` and the next send
   finishes; (e) a send stopped midway (the page suspended) is resumed by a new send carrying only the missing chunks.
   Every passing case compares the stored file's SHA-256 with the sent bytes.
2. **Docs and version.** README (`/testing` list, a section with an example), CHANGELOG, version 0.9.0.

## Done when
- The five tests pass three runs in a row; typecheck, ESLint and the language gate green.

## Progress
- [x] 1 Link and tests (slow-link.test.ts 5 green in 3 runs in a row, about 22 s)
- [x] 2 Docs and version (README `/testing`, CHANGELOG, version 0.9.0)

## Decisions (auto)
- A real socket rather than a fake `fetch`: the rate has to push back on the real sender, and drops have to surface as
  the fetch errors a browser sees.
- The read timeout is judged from the rate (a body that cannot make it by the deadline is cut at the deadline), so the
  tests do not wait for real slowness to accumulate.
