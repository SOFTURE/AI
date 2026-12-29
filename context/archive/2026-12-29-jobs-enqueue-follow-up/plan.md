# Plan: jobs-enqueue-follow-up

## Approach
`EnqueueJobInput.whileRunning?: "join" | "follow-up"` (default `"join"`). With `"follow-up"` and a `dedupKey` K:
1. Read the live jobs of the queue holding K or its follow-up key K2 = `buildDedupKey("next", [K])`.
2. A pending one is joined (`isDuplicate: true`).
3. Otherwise insert under the first of K, K2 that no running job holds (`ON CONFLICT DO NOTHING`); a conflict means a
   race, so the round repeats (at most 3 rounds, as today).
4. Both held by running jobs: insert the job without a key, so it still runs after the caller's write.
Refused with a `RangeError` without `dedupKey`, with a value other than the two, and in `enqueueJobs`.

## Decisions (auto)
- D1 Second key instead of a new column: the unique index allows one live job per key, so a pending follow-up next to
  a running job needs its own key; `next:` mirrors `schedule.next`.
- D2 Both keys running: an unkeyed job, not a join. Joining a running job is the bug this fixes; the case needs two
  workers on one key and is rare, so the extra job is cheap.
- D3 Default unchanged; the option is opt-in per call.

## Phase 1
- Red first in `tests/enqueue.test.ts`: a running job with the key gets a follow-up (`isDuplicate: false`, key
  `next:<K>`); later calls join the follow-up; a pending job is joined; with the key and its follow-up both running an
  unkeyed job is written; after the running job finishes the main key is used again; refusals; the default still
  joins a running job.
- Implement, README, CHANGELOG `## 0.1.28`, version bump.
- Done when: jobs tests, typecheck, lint, language gate and the jobs build are green.

## Risks and rollback
- A caller that passes the option on a hot key may get more jobs while one runs (at most one pending follow-up, plus
  unkeyed ones only when two run). Rollback: revert the PR.

## Progress
- [x] Phase 1 (1ef6053): red first (5 of 8 new tests failed: the running job was joined, no follow-up key, no
  refusals), then green. `tests/enqueue-follow-up.test.ts` 9 passed: pending joined, one follow-up behind a running job
  joined by later calls (key `next:<K>`), unkeyed job while both keys run, key reused after the running job finished,
  hashed follow-up key for a 200-character key, default still joins, refusals (no key, unknown value, `enqueueJobs`
  writes nothing). jobs suite 530 passed; typecheck, ESLint and the language gate clean; version 0.1.28.
