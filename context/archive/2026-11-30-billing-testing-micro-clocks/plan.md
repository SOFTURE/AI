# Plan: billing-testing-micro-clocks

## Approach
- `TestEntitlementInput.trialEndsAt?: Date | string`, `paidUntil?: Date | string | null`.
- A helper turns a clock into the value written: a `Date` as is, a string checked against
  `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$` (and a valid `Date` parse) and written as
  `sql\`${value}::timestamptz\``; anything else throws `createTestEntitlement: … is not an ISO 8601 instant …`.
- The insert and the conflict update both write those values; the returned record parses strings to `Date`.

## Phases
### Phase 1: string clocks (TDD)
- Tests first (red) in `modules/billing/tests/testing.test.ts`: `trialEndsAt: "2026-12-30T12:00:00.123456Z"` and
  `paidUntil: "2027-01-30T12:00:00.654321+01:00"` read back to the microsecond (`to_char … US` in UTC), the record has
  `Date` fields cut to the millisecond, a second call with a string overwrites; a string without an offset and one
  with seven fractional digits throw.
- Code, README "Test fixtures", CHANGELOG `## Unreleased`.
- Done when: `npx vitest run modules/billing` passes; typecheck, lint (with the language gate) and the billing build
  pass.

## Decisions (auto)
- Accept an ISO string on the existing fields (the issue's first proposal) instead of a separate `micros` variant:
  one field per clock, and a string is how the app's SQL already writes the value.
- Require an explicit offset and at most six fractional digits, so the written instant never depends on the
  session time zone and is never rounded.
- `setTestEntitlementState` stays `Date`-based: its clocks are `now` plus whole days, and a test that needs
  microseconds names the instant with `createTestEntitlement`.
- Released as a minor: a widened input type, no change for existing callers.

## Progress
- [x] Phase 1: string clocks (TDD) (12aff03; red first: `npx vitest run modules/billing/tests/testing.test.ts` 3 failed with `value.toISOString is not a function`; after: 12 passed, `npx vitest run modules/billing` 42 files, 723 passed, 10 skipped (Postgres-only); typecheck, ESLint, language gate and `npm run build` pass)
