# Plan: billing-sales-feed-1827

## Approach
Store one row per reported event in `billing.feed_events`, appended at the end of the transaction that makes the
change (advisory lock, then insert). Read it oldest first after an opaque cursor, joined to the account's e-mail.
Serve it from `@softure-ai/billing/feed` behind `requireApiToken` with `billing:feed` and the admin role.

## Phases
1. **Table and writers, test-first.** `tests/feed.test.ts` red: every change adds its events (payment, partial and
   full refund, failed refund, manual grant with request details, revoke, trial extension); duplicates add none.
   Then migration 0014 with the backfill, `src/server/feed.ts` (`appendFeedEvents`), the calls in payments, grants
   and trials.
2. **Reader and privacy.** `readBillingFeed` (cursor, limit, e-mail, channel resolver), `getFeedPlans`; paging
   returns every event once in order; erase removes the account's events; export lists them.
3. **Routes.** `src/feed/index.ts`: `billingFeedRoute`, `billingPlansRoute`; tests for 401, 403 scope missing, 403
   non-admin, 400 bad cursor, 200 pages.
4. **Docs and version.** README section (config, scope, curl, event shape, privacy), CHANGELOG 0.13.0, version bump
   in package.json, module.json, lockfile.

## Done when
- New tests red before, green after; typecheck, ESLint, language gate, build and CI green; 0.13.0 on npm.

## Progress
- [x] 1 Table and writers (`tests/feed.test.ts` writers and backfill: 7 tests)
- [x] 2 Reader and privacy (`tests/feed.test.ts` reader and privacy: 9 tests; `tests/privacy.test.ts` updated)
- [x] 3 Routes (`tests/feed-route.test.ts`: 7 tests with a real mcp-access API token)
- [x] 4 Docs and version (README §1, §2, §4 "Sales feed for other systems", §5, §11; CHANGELOG 0.13.0; version in
  package.json, module.json, the manifest)
