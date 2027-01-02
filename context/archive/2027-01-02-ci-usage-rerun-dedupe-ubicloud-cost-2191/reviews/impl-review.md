# Implementation review: ci-usage-rerun-dedupe-ubicloud-cost-2191

Verdict: approved (auto).

- Matches the plan. The dedupe key includes the run id, so only copies within one run collapse; jobs with no runner
  keep their own id (queued jobs still count apart). Earlier attempts sort first, so the original stays.
- The teardown applies only to Ubicloud runners; GitHub-hosted minutes are unchanged, and the older tests pin 0 s so
  they still check the job-time arithmetic, while new tests cover 30 s and 0 s.
- The Ubicloud token is read from the environment only, sent only to `api.ubicloud.com`, and error messages name the
  path and status, never the token (tested). The invoice answer is narrowed with zod.
- The month estimate reads extra runs only for repositories with Ubicloud minutes, under the same deadline and cache,
  and the extra runs are written back to the cache.
- JSON gains fields only; `schemaVersion` 1. Minor 0.3.0 (no package depends on ci-usage); `cli-version` follows.
