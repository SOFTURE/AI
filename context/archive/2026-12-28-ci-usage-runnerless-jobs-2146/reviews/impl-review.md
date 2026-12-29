---
change_id: ci-usage-runnerless-jobs-2146
verdict: approved
---

# Implementation review

- Matches the plan: `getJobMinutes` returns 0 unless `hasRunner` (non-empty `runnerName`); the collector keeps
  `runner_name`; `summarizeUsage` counts started runner-less jobs in `queuedJobs { count, minutes }` and keeps them out
  of the minutes, the cost, the providers and the longest jobs; the report adds one note; the cache is version 2.
- Tests: null and empty runner name bill 0 for a 73-minute wait; the summary and the Markdown note; the collector on
  the API shape of run 50997396033 (`runner_name` null, `steps: []`); a version-1 cache is dropped, a version-2 kept.
- Evidence: `npx vitest run tools/ci-usage` 93 passed; `npx vitest run tests/repo` green (with openssh-client
  installed for deploy-workflows); `npm run typecheck`, eslint and the language gate clean.
- Version 0.2.0 with the workflow default `cli-version` and the lockfile entry; CHANGELOG and README updated.

Verdict: approved.
