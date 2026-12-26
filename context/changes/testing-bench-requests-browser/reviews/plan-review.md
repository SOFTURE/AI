---
change_id: testing-bench-requests-browser
verdict: approved
---

# Plan review

- Intent covered: the five proposal points map to phases 1 to 4 (requests and body, browser, pid/pinning/neighbours/
  peak memory with the report line, action ids and request, README paragraph). Out of scope (seeds, scenarios, budget
  values) stays out.
- Optional peer: Playwright is imported dynamically only in `benchBrowser`; type imports are erased, so a run without a
  browser section does not need it. The browser test skips without Chromium like the other browser tests.
- Determinism: no duration asserted; bytes of the browser fixture are exact because it serves uncompressed files.
- Portability: pinning and `/proc` are optional by design; tests that need them skip off Linux, so `npm test` holds on
  macOS (AGENTS.md).
- Risk: neighbour busy loops left running after a crash; they are spawned detached and killed on `stop()` and on exit.

Verdict: approved.
