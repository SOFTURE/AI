---
change_id: testing-bench-first-byte-etag-2090
status: archived
---

# Plan: first byte, conditional requests, named causes, prepare on requests

Input: change.md, research.md. Complexity: medium (one package entry, four additions).

## Phase 1: first byte and headers

Files: `src/bench/server.ts`, `sections.ts`, `budgets.ts`, `report.ts`; tests `bench-server.test.ts`,
`bench-requests.test.ts`, `bench-budgets.test.ts`.

- `PageResponse.firstByteMs?` and `headers?` (lower-case names); `startBenchServer` fills both.
- `Measurement.firstByteColdMs`, `firstByteWarmMs`, `firstByteMs`, metrics of the same names; `benchRoutes` and
  `benchRequests` summarize them when the client reports them.
- The report prints a first-byte column only when a measurement has it, so a run without one prints as before.
- Evidence: the fixture server streams a head then a delayed body: first byte under the full time; exact JSON of
  measurements on a fake client; a budget on `firstByteColdMs` exceeded; the table of 0.12.0 unchanged.

## Phase 2: requests built per sample, `withCurrentCopy`

Files: `src/bench/sections.ts`, `index.ts`; tests `bench-requests.test.ts`, `bench-server.test.ts`.

- `RequestScenario` is `{ path, init? }` or `{ request(client) }` returning `{ path, init?, expectStatus? }`, called
  untimed before the check call and every timed request; `expectStatus` fails any other status.
- `withCurrentCopy({ path, init? })`: an untimed request reads `etag`, then the request carries `if-none-match` and
  expects `304`; no `ETag` fails the scenario.
- Evidence: a fixture route with an `ETag` that changes with a write answers `304` in the bench; a missing `ETag` and a
  `200` where `304` was expected fail with exact messages.

## Phase 3: a request without an answer, prepare on requests

Files: `src/bench/sections.ts`, `server.ts`, `browser.ts` (not touched unless it calls `client.request`); tests.

- `BenchClient.readProcess?()` -> `{ pid, running, exitCode?, signal? }`; `startBenchServer` implements it.
- Every `client.request` of a section goes through one helper: a rejected request becomes a `BenchFailure`
  `<section> <name>: <METHOD> <path> got no answer: <message> (<code>: <cause message>); the server's process <pid>
  is running | exited with code N | was killed by SIGX`.
- `RequestScenario.prepare` / `setup` (as `benchWrites`): before the check call and every sample, untimed; with a
  journal each sample is undone after it and `rows` measured.
- Evidence: a fake client that rejects with a coded cause gives the exact message; the real server stopped mid-run
  names its exit; prepare SQL and setup on a PGlite journal undone after every sample with exact `rows`.

## Phase 4: docs, changelog, gates

README, CHANGELOG `## Unreleased`. Gates: typecheck, lint, `vitest run foundation/testing tests/repo`, build.

## Decisions (auto)

- Request functions on `benchRequests` only: `benchRoutes` keeps fixed pages with `touch`; a conditional route is a
  request scenario.
- First byte is recorded whenever the client reports it, not behind a section option: it costs nothing and the column
  only appears when present.
- prepare / setup undo only for scenarios that declare them, so 0.12.0 runs with a journal keep their behaviour.
- A scenario whose every request expects a status is exempt from `MIN_SAMPLE_MS`: a `304` on a local server took
  0.9 ms in the server test, and the expected status proves the server ran its check.
- A failed request waits up to 1 s for the server's exit to land before naming the process state: the crash closes
  the socket before the parent sees the exit (seen as "is running" without the wait).

## Progress

- [x] Phase 1: first byte and headers (bb217c2; `vitest run foundation/testing/tests/bench-first-byte.test.ts`: exact
  first-byte summaries, a `firstByteColdMs` budget exceeded, the table unchanged without a first byte;
  `bench-server.test.ts`: a streamed page's first byte over 150 ms before its last byte on the real server)
- [x] Phase 2: requests built per sample, `withCurrentCopy` (bb217c2; fake client follows a new ETag after every
  `touch`; real server answers 304 after a POST that changes the ETag; no ETag and 200-for-304 fail with exact messages)
- [x] Phase 3: a request without an answer, prepare on requests (bb217c2; coded and aggregated causes with running,
  exited, killed and unknown process; real server that exits mid-request named with `UND_ERR_SOCKET` and exit code 3;
  SQL prepare and setup on a PGlite journal undone after every sample, `rows` 1, the table back to its seed)
- [x] Phase 4: docs, changelog, gates (bb217c2; `vitest run foundation/testing`: 262 passed, 61 skipped (browser);
  `vitest run tests/repo`: 45 files passed; typecheck and lint clean in the pre-commit hook)
