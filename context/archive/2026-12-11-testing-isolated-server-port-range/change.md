---
change_id: testing-isolated-server-port-range
title: "testing: isolated-server tests pick free ports outside the ephemeral range (#1744)"
status: archived
roadmap_item: null
issue: 1744
archived_at: 2026-12-11
branch: claude/project-thread-l6x7sg
created: 2026-12-11
updated: 2026-12-11
---

## Intent

`foundation/testing/tests/playwright-isolated-server.test.ts` picks its port base from 40000-59999, inside the Linux
ephemeral range (32768-60999). The local end of any outgoing connection another test file opens in parallel can hold
one of those ports, so the test fails with `Port N is taken` about once per full suite (#1744). Pick ports a parallel
suite cannot take, and check they are free before the test uses them.

## Scope

- `foundation/testing/tests/playwright-isolated-server.test.ts` only. No package source changes.

## Notes

- Research and framing: skipped. The cause is stated in the issue and confirmed by reading the helper; no other test
  in the repository picks random ports (grep for `Math.random` near `port`).

## Decisions (auto)

- Range 20000-32000: below the Linux default ephemeral range (32768-60999) and the macOS/BSD one (49152-65535), so
  outgoing connections never take these ports.
- Probe the block (base .. base+3) by listening on each port before returning it, retrying on a taken port, so two
  test files that pick overlapping blocks cannot collide either.
- No release: the change touches only a test, the published package is byte-identical. It rides the next
  `@softure-ai/testing` release.

## Done

- `foundation/testing/tests/playwright-isolated-server.test.ts`: `freePortBase()` picks a probed free block in
  20000-32000, outside every common ephemeral range. Closes #1744. No release (test-only change).
