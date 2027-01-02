# Plan review: ci-usage-rerun-dedupe-ubicloud-cost-2191

Verdict: approved (auto).

- Covers the three asks of #2191: each job once (with a red test first), Ubicloud cost from its API when reachable
  and a lower-bound estimate otherwise, month to date against the 2.50 USD credit.
- D1 is grounded in a real rerun (research §1); dedupe in `summarizeUsage` also repairs caches from 0.2.0.
- The token stays in the environment (`UBICLOUD_TOKEN`), never an argument or an output.
- Added JSON fields only, so `schemaVersion` 1 readers keep working.
