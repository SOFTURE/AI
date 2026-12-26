---
change_id: testing-bench-requests-browser
status: archived
---

# Plan: bench requests, browser, server process, server action ids

Input: change.md, research.md. Complexity: medium (one package entry, five additions).

## Phase 1: requests and server action ids

Files: `src/bench/sections.ts`, `src/bench/server.ts`, `src/bench/server-actions.ts` (new), `index.ts`;
tests `bench-run.test.ts`, `bench-server.test.ts`, `bench-server-actions.test.ts` (new), fixture server.

- `PageRequest.readBody?: boolean` -> `PageResponse.body?: string` (the server decodes the body it already reads).
- `benchRequests({ section, requests: [{ name, path, init?, check? }], cookie?, touch? })`: per request one checked
  call outside the measurement (`readBody`; a status of 400 or more, a `check(body)` returning a message, or a thrown
  check fails the section with it), then per run `touch()`, cold, warm (no `touch`: one `ms`). Statements and bytes
  of the last cold (or only) sample.
- `readServerActionIds(buildDir)` -> `Map<"<file>#<export>", id>`; a missing or unreadable manifest fails naming
  the path. `serverActionRequest({ id, page, args?, cookie? })` -> `{ path, init }` for a `benchRequests` entry.
- Evidence: exact values from a fake client (check refusal, status failure, cold/warm counts, ms-only), the server
  returning the body of a POST, the manifest map from a fixture file.

## Phase 2: the server's process

Files: `src/bench/server.ts`, `src/bench/process-info.ts` (new), `run.ts`, `report.ts`; tests `bench-server.test.ts`,
`bench-run.test.ts`.

- `BenchServer` gets `pid`, `readPeakMemoryMb()` (VmHWM of the pid and its descendants by parent pid, summed, in MB;
  `undefined` without `/proc`), `pinnedCpus` (the list when `taskset` pinned it, else `undefined`).
- Options `cpus?: string` (via `taskset -c`), `neighbours?: { cpus: string; count?: number }` (busy Node loops, pinned
  when possible, one per processor of the list by default, stopped with the server and on exit).
- `BenchServerHandle.readPeakMemoryMb?`; `runBench` reads it before stopping, `BenchResult.peakMemoryMb?`, the report
  prints `Server peak memory: N MB` and JSON carries it.
- Evidence: pid answers, peak memory a positive number on Linux, neighbours gone after `stop()`, cpu list parsing
  exact, report line exact.

## Phase 3: the browser section

Files: `src/bench/browser.ts` (new), `index.ts`, `BenchClient.baseURL?`; test `bench-browser.test.ts` with a static
fixture server (strict CSP, a script, a style, a link).

- `benchBrowser({ section, device, cpuSlowdown?, scenarios: [{ name, path, link? }], cookie?, startPath?, isDrawn?,
  executablePath?, touch? })`; Playwright loaded by dynamic import inside `run`. Per run: a new context (empty cache),
  CPU throttled through CDP, `touch()`, full load of `path` to drawn (`coldMs`, script and style bytes), then
  `startPath`, a tap on the link to `path`, to drawn (`warmMs`). Default drawn: address matches and nothing
  `aria-busy="true"` for two consecutive frames, as a function predicate.
- Evidence: under a strict CSP the section measures both scenarios; bytes equal the fixture's script plus style; a
  missing link fails the section naming it; skipped without Chromium.

## Phase 4: docs, changelog, gates

README (sections, server options, shared-server paragraph, production numbers beside local ones, exports table),
CHANGELOG `## Unreleased`. Gates: typecheck, lint (incl. language), `vitest run foundation/testing tests/repo`, build.

## Progress

- [x] Phase 1: requests and server action ids (572c3c6; `vitest run foundation/testing/tests/bench-requests.test.ts`: 15 of 15 pass)
- [x] Phase 2: the server's process (bc33384; `vitest run foundation/testing/tests/bench-server.test.ts`: 7 of 7 pass, pinned with taskset in the container)
- [x] Phase 3: the browser section (beb85a4; `PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium vitest run foundation/testing/tests/bench-browser.test.ts`: 5 of 5 pass)
- [x] Phase 4: docs, changelog, gates (README, CHANGELOG `## Unreleased`; `npm run typecheck` 0, `npm run lint` 0,
  `vitest run foundation/testing tests/repo`: 1685 passed, 118 skipped; `npm run build` 0)
- [x] Implementation review (reviews/impl-review.md, approved)

## Decisions (auto)

- `check(body)` may return a message or throw; both fail the section (the issue's "fails the section with its message").
- Peak memory sums the VmHWM of the server and its descendants: an upper bound that also covers a forked worker.
- Neighbours default to one busy process per listed processor; `count` overrides.
- `isDrawn` replaces the whole predicate (called each frame with the expected path); the two-frame rule belongs to
  the default only, since a page function cannot wrap another across serialisation.
