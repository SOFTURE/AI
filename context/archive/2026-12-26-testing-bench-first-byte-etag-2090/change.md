---
change_id: testing-bench-first-byte-etag-2090
title: "testing: bench time to first byte, conditional (ETag, 304) requests, and a named cause when a request gets no answer (issue #2090)"
status: archived
archived_at: 2026-12-26
roadmap_item: null
issue: 2090
branch: claude/project-thread-mozclf
created: 2026-12-26
updated: 2026-12-26
---

## Intent

An app measures a streamed page by its first byte, a route that answers `304` to a client holding the current copy,
and an HTTP write that needs an untimed preparation, with `@softure-ai/testing/bench` alone; and a request that gets no
answer fails the run with the section, the scenario, the request, the cause and whether the server still runs (#2090,
labels `enhancement`, `pkg: testing`).

## Scope

- `foundation/testing/src/bench/` (sections, server, budgets, report, index).
- `foundation/testing/tests/bench-*.test.ts`.
- `foundation/testing/README.md`, `CHANGELOG.md`, the version bump at release.

## Constraints

- Existing options and output keep working: a run whose client reports no first byte prints the same table as 0.12.0.
- Durations are never asserted; statuses, headers, counts and failure messages are.
- Scenario lists, seeds and budget values stay in the app.

## Notes

- Frame: skipped. The issue names the four gaps, the proposed API and that a working version exists in an adopting app.

## Done

- First byte (`firstByteColdMs` / `firstByteWarmMs` / `firstByteMs`, budgets, optional columns), response headers,
  requests built per sample with `expectStatus` and `withCurrentCopy`, a named `BenchFailure` for a request without an
  answer with the server's process state, and `prepare` / `setup` on `benchRequests` in `@softure-ai/testing/bench`
  (#2090). Released with the next `@softure-ai/testing` version.
