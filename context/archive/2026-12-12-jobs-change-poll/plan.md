# Plan: jobs-change-poll

## Approach
- `src/server/jobs-change.ts`: one aggregate query over `jobs.jobs` (counts of pending, due pending, running; maxima of
  created, claimed, progress, cancel requested and finished times) into `JobsChange { version, active }`.
- `src/next/jobs-change-route.ts`: `createJobsChangeRoute({ isAllowed, getContext? })` → `{ GET }`; 200 with the
  answer, 401 / 503 / 500 with a code, always `no-store`.
- `src/react/use-jobs-change.ts`: polls every `intervalMs` (3000) while the tab is visible, at once when it shows again
  or the browser is back online; calls `onChange` when the version differs from the last seen one, and once when the
  queue falls idle (`active` 0) since the last call; a failed poll doubles the interval up to `maxIntervalMs`.

## Phases
1. **Server and route, test-first** (`tests/jobs-change.test.ts`): empty table; each state change moves the version
   (enqueue, claim, progress, cancel request, completion, retry); a lease renewal and a prune of old rows do not;
   `active` counts running and due pending, not future pending; route 200/401/503/500, no-store, no payload.
2. **Hook, test-first** (`tests/use-jobs-change.test.tsx`): first answer is the baseline; a change calls once; idle
   calls once; hidden tab pauses, visible polls at once; failure backs off; unmount stops; bad body ignored.
3. README, CHANGELOG, version 0.1.18.

## Done when
- New tests red before, green after; typecheck, ESLint, language gate, build, CI green; 0.1.18 released.

## Progress
- [x] 1 Server and route (9 tests, `tests/jobs-change.test.ts`; the new exports did not exist before)
- [x] 2 Hook (8 tests, `tests/use-jobs-change.test.tsx`)
- [x] 3 Docs and version (README "A screen follows running work", CHANGELOG, 0.1.18; 425 of 425 jobs tests, typecheck clean)
