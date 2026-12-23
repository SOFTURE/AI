# Plan: mailing-outreach-sender-pacing

## Approach
Three phases, a failing test first in each.

## Phases
### Phase 1: the gap holds for a backlog (bug)
- Test (red first): pacing 09:00 to 16:00, `dailyCap: 10`, no warm-up, `minGapMinutes: 20`; ten messages queued at
  15:00, dispatched once a minute: the second send waits 20 minutes. Pure test of `getDueCount` with
  `minutesSinceLastSend`.
- `getDueCount({ minutesSinceLastSend })` answers 0 while it is below `minGapMinutes`; `claimNext` and
  `getOutreachBudget` read the latest `sent_at` / live `claimed_at` of the mailbox.
- Done when: `npx vitest run modules/mailing/tests/outreach.test.ts modules/mailing/tests/pacing.test.ts` passes.

### Phase 2: pacing at run time
- Tests: `dispatchOutreach(ctx, { mailbox, pacing })` uses the given window and cap; `resolvePacing` reaches the job
  path and the budget; an invalid pacing throws; cap and warm-up still counted per mailbox.
- `outreach.resolvePacing` option; `resolveOutreachPacing` (call > resolver > static) parsed with the pacing schema;
  `dispatchOutreach` / `getOutreachBudget` take `pacing`.
- Done when: the mailing outreach tests pass, typecheck green.

### Phase 3: sender per message
- Tests: `queueOutreach({ from })` refused on another domain or malformed, kept with the row, the provider gets it,
  a follow-up keeps it.
- Migration 0010 `from_address`; schema; queue and dispatch; README, CHANGELOG `## 0.3.4`, version bump.
- Done when: `npx vitest run modules/mailing` passes; typecheck, lint, build green.

## Progress
- [x] Phase 1: the gap holds for a backlog (8760b66; red first: the issue scenario sent the backlog one a minute, budget dueNow 7; after: pacing + outreach tests pass)
- [x] Phase 2: pacing at run time (e252935; red first: 3 new tests failed; after: `npx vitest run modules/mailing` 1015 passed, tsc green)
- [x] Phase 3: sender per message (e7ae1c8, bump 5910583; red first: 2 new tests failed; after: `npx vitest run modules/mailing` 1017 passed, typecheck, ESLint and language gate green)
