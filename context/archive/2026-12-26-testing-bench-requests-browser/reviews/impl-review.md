---
change_id: testing-bench-requests-browser
verdict: approved
---

# Implementation review

Checked the diff against plan.md and change.md.

- Plan coverage: every phase delivered: `benchRequests` with the checked call and `readBody`, `readServerActionIds`
  and `serverActionRequest`, the server's `pid`, `pinnedCpus`, `neighbourPids`, `readPeakMemoryMb()` with the report
  line and `peakMemoryMb` in JSON, `benchBrowser` with Playwright loaded by dynamic import, the README paragraphs.
- Drift: `BenchServer.neighbourPids` was added beyond the plan, so a test (and an app) can see the neighbours are
  gone after `stop()`. `BenchClient.baseURL?` is optional, so an app's own client stays valid.
- Tests: counts, bodies, report lines and failures asserted exactly. The only duration bound is a lower one in the
  browser test (the fixture holds `aria-busy` for 30 ms by a timer), which proves the drawn rule waits and cannot
  flake. The browser test runs under `default-src 'self'` and skips without Chromium like the other browser tests;
  bytes are exact because the fixture sends a length (chunked bodies count their framing as transferred bytes).
  Peak memory reads a fake `/proc` in the unit test and the real one in the server test (skipped off Linux).
- Finding (fixed): a server that started without a pid left its group running; `stop()` now runs before the error.
- Portability: `taskset` is detected once (`taskset -V`); without it the server runs unpinned and `pinnedCpus` is
  `undefined`, so `npm test` holds on macOS.
- Gates: `npm run typecheck` 0, `npm run lint` 0 (language gate included), `vitest run foundation/testing tests/repo`
  1685 passed, 118 skipped (Chromium at `/opt/pw-browsers/chromium`), `npm run build` 0.

Verdict: approved.
