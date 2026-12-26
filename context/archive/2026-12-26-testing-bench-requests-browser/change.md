---
change_id: testing-bench-requests-browser
title: "testing: bench sections for HTTP requests and the browser, the server's process, server action ids (issue #2072)"
status: archived
archived_at: 2026-12-26
roadmap_item: null
issue: 2072
branch: claude/project-thread-0mv53f
created: 2026-12-26
updated: 2026-12-26
---

## Intent

An app benchmarks its whole surface with `@softure-ai/testing/bench` without writing generic parts itself: POST
scenarios over HTTP with cold/warm, statements and bytes and a checked call (`benchRequests`), what the person sees in
a desktop and a slowed phone browser (`benchBrowser`), the benchmarked server's pid, processor pinning, busy neighbours
and peak memory (`startBenchServer`), and the ids of server actions (`readServerActionIds`, `serverActionRequest`).
Seeds, scenario lists and budget values stay in the app (#2072, labels `enhancement`, `pkg: testing`).

## Scope

- `foundation/testing/src/bench/` (sections, server, report, run, a new `server-actions.ts` and `browser.ts`).
- `foundation/testing/tests/bench-*.test.ts` and fixtures.
- `foundation/testing/README.md`, `CHANGELOG.md`, the version bump at release.

## Constraints

- Playwright stays an optional peer: the bench entry imports it only inside `benchBrowser`'s run (type imports only at
  the top), so a benchmark without a browser section never loads it.
- Durations are never asserted in the unit suite; counts (statements, bytes) and exact results are.
- Pinning and peak memory are Linux features (`taskset`, `/proc/<pid>/status`); elsewhere the server runs unpinned and
  the peak reads `undefined`, never an error.

## Notes

- Frame: skipped. The issue states the problem, the measured gaps in an adopting app and the proposed API.

## Done

- `benchRequests`, `benchBrowser`, the benchmarked server's pid, pinning, neighbours and peak memory, server action
  ids and requests in `@softure-ai/testing/bench` (#2072). Released with the next `@softure-ai/testing` version.
