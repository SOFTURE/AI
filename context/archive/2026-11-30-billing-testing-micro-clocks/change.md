---
change_id: billing-testing-micro-clocks
title: "billing/testing: entitlement clocks that carry microseconds (issue #1546)"
status: archived
roadmap_item: null
issue: 1546
branch: claude/project-thread-h6t506
created: 2026-11-30
updated: 2026-11-30
archived_at: 2026-11-30
---

## Intent
`createTestEntitlement` (`@softure-ai/billing/testing`) accepts `trialEndsAt` and `paidUntil` as an ISO 8601 string
as well as a `Date`, written with `::timestamptz`, so a test can put a sub-millisecond period end into
`billing.entitlements` without updating the row by hand. Issue #1546 (`enhancement`, `pkg: billing`).

## Context
billing 0.11.4 takes both clocks as `Date`, which has millisecond resolution; the column is `timestamptz`, which
keeps microseconds. An adopting app that checks its own SQL scope (an access reminder scope with `endsAtMicros`)
against billing's to the microsecond still writes `update billing.entitlements set trial_ends_at = '…'` by hand.

## Scope
- `TestEntitlementInput.trialEndsAt?: Date | string` and `paidUntil?: Date | string | null`; a string is an ISO 8601
  instant with an explicit offset and at most six fractional digits, written as `$1::timestamptz`.
- The returned `EntitlementRecord` keeps `Date` fields (the string parsed, so cut to the millisecond).
- A malformed string throws (a bug of the test).
- Tests, README "Test fixtures", CHANGELOG `## Unreleased`.
- Out of scope: `setTestEntitlementState` (its clocks are derived from `now` plus whole days) and `now` itself.

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue names the gap, the proposal and the acceptance test.
- Archived 2026-11-30: `createTestEntitlement` writes ISO string clocks with microseconds, with tests, README and CHANGELOG.

## Done
`createTestEntitlement` takes `trialEndsAt` and `paidUntil` as a `Date` or an ISO 8601 string with an offset and up to
six fractional digits, written with `::timestamptz`, so the row keeps microseconds; the record keeps `Date` fields. An
adopting app drops its hand-written `update billing.entitlements` in microsecond tests.
