# Plan: db-pool-keeps-connections

## Approach
1. `CreateDatabaseOptions` gains `idleTimeoutMillis` and `min`. `getPostgresPoolSettings(url, options)` (exported,
   pure) checks them and answers the pool's settings; a setting the caller left out is absent, so node-postgres'
   defaults stay. `createDatabase` builds the pool from it, before it loads the driver.
2. Refused with a message that names the option and the value, never the URL: `max` not a whole number of at least
   1, `idleTimeoutMillis` negative or not a number, `min` not a whole number from 0 to `max`.
3. README, "Configuration": the two options, when to set them, and the one-line `database.handle` that gives them to
   every module. CHANGELOG, version 0.1.25.

## Decisions (auto)
- D1 Options, not new defaults: a longer default would hold connections on hosts that count them (a pooler, a small
  managed plan) for apps that never asked.
- D2 No field in core's `database` config: `database.handle: () => getSharedDatabase(url, options)` already carries
  it, and a config field would be a second way to say the same thing in a second package.
- D3 `max` is now checked too (it was passed as given): a `max` of 0 made a pool that never answers.

## Phase 1
- Tests first, `tests/client.test.ts`: the settings without options are exactly `{ connectionString, max: 10 }`;
  named options pass, zero included, `min` equal to `max`; each refusal's exact message; `createDatabase` refuses
  before it opens anything; with Postgres: a pool with `min: 1` and a 50 ms idle time holds 1 client after 400 ms
  and one without `min` holds 0 (counts).
- Implement, README, CHANGELOG, version bump and lockfile.
- Done when: the db tests, typecheck, lint and the language gate are green.

## Risks and rollback
- An app that passed an invalid `max` now fails at the first connection instead of hanging: named in the changelog.
  Rollback: revert the PR; the options are additive.

## Progress
- [x] Phase 1 (c6583c0, version 722ba90): `tests/client.test.ts` `getPostgresPoolSettings` 11 passed (defaults exact,
  named options with zero and `min` equal to `max`, seven refusals by exact message, `createDatabase` refuses before
  opening, and against Postgres 16: a pool with `min: 1` and a 50 ms idle time holds 1 client after 400 ms, one
  without holds 0). db suite 336 passed, 15 skipped; typecheck, ESLint and the language gate clean; version 0.1.25
  (package, lockfile). Test-after for the settings function: source and tests were written in one sitting, before
  this plan's commit; the tests were then run against it. The package build runs in CI.
