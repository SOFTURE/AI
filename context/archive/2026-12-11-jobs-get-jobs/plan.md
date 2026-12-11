# Plan: jobs-get-jobs

## Approach
`getJobs(ctx, ids)` next to `getJob`: parse every id with `parseJobId`, drop the invalid ones, deduplicate, and when
any is left select `jobs` with `inArray(jobs.id, ids)` once; answer a `Map` keyed by `Job.id` (the canonical id, which
equals the input because `parseJobId` accepts no leading zeros). More than `MAX_GET_JOBS` (500, the same bound as
`listRecentJobs`) ids throw a `RangeError`, a caller bug.

## Phases
1. **getJobs and tests (test-first).** `admin.test.ts`: (a) three jobs, ask for two plus an unknown, an invalid and a
   repeated id: one select, exactly the two jobs, equal to `getJob`; (b) empty and all-invalid input: no select, empty
   map; 500 ids accepted, 501 throw with the message.
2. **Docs and version.** README table row, CHANGELOG, 0.1.17.

## Done when
- The new tests pass; the jobs suite, typecheck, ESLint and the language gate green.

## Progress
- [x] 1 getJobs and tests (admin.test.ts 9/9)
- [x] 2 Docs and version (README, CHANGELOG, 0.1.17)

## Decisions (auto)
- A `Map` by id rather than an array in input order: callers look jobs up by id, and a missing job is simply absent.
- Throw on more than 500 ids (like `listRecentJobs`' limit) instead of chunking: a page is far below it.
