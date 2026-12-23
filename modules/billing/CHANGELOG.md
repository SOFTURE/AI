# Changelog

Newest first. Each version lists what changed for an app that uses `@softure-ai/billing`. When an app has run a version in
production, the version gets a line `verified in: <app>@<commit>` ([docs/05](../../docs/05-adoption-playbook.md),
"Definition of done"). Versions before the first one below are described in their GitHub Releases (`billing@x.y.z`).

## Unreleased

- A rejected server action (the network drops mid-submit, a stale action after a deploy) no longer crashes
  `PaymentForm`, `GrantForm`, `TrialForm`, `AccountLookup`, `GrantHistory` or `PaymentRequestList` to the error
  boundary: the form shows the generic `core.unexpected` error, keeps what was typed (invoice details, email, plan,
  last day) and reports the cause with `console.error`. Needs `@softure-ai/ui` 0.3.14 (`useGuardedActionState`).
  Migrate: update `@softure-ai/ui` to `^0.3.14`.

## 0.13.0

- A sales feed for another system (issue #1827): `billingFeedRoute` and `billingPlansRoute` in the new entry
  `@softure-ai/billing/feed` serve every recorded payment, refund step, failed refund, manual grant, revoke and trial
  extension, oldest first with a cursor that never skips an event committed late, and the plans with their prices.
  Both need an API token of `@softure-ai/mcp-access` (new optional peer `^0.7.13`) with the scope `billing:feed`
  held by an account with `adminRole`. New `listSalesEvents` (`/server`), `billing({ feed: { getAccountChannel } })`,
  the export and erasure of the account's events. Migration `0014` creates `billing.sales_events` and backfills the
  stored history.
  - Migrate: run `softure migrate`. To serve the feed, install `@softure-ai/mcp-access`, declare `BILLING_FEED_SCOPE`
    in `mcpAccess({ apiTokens: { scopes } })` with `access: "read"`, add `API_TOKEN_RATE_LIMIT_BUCKETS` to
    `security({ buckets })` and mount the routes (README §4, "Sales feed"). An app that does not changes nothing else.

## 0.12.0

- `createTestEntitlement` (`@softure-ai/billing/testing`) takes `trialEndsAt` and `paidUntil` as an ISO 8601 string
  too (issue #1546): `"2026-12-30T12:00:00.123456Z"` is written with `::timestamptz`, so a test sets a period end with
  microseconds without updating `billing.entitlements` by hand. The string needs an explicit offset and at most six
  fractional digits; the returned record keeps `Date` fields. New type `TestEntitlementClock`.
  - Migrate: nothing.

## 0.11.4

- Works with `@softure-ai/mailing` `^0.3.0` (issue #1418), the release that keys a recipient with
  `SOFTURE_EMAIL_KEY_SECRET`: the peer range and the manifest's `dependsOn` move from mailing `^0.2` to `^0.3.0`.
  - Migrate: when the app lists mailing, upgrade it to `^0.3.0` and set `SOFTURE_EMAIL_KEY_SECRET` (see mailing's
    CHANGELOG). An app without mailing changes nothing.

## 0.11.3

- `./jobs` is declared Workers-safe (`softure.workers`, runtime-providers RP-4): its handlers run from the
  Workers Cron Trigger of `@softure-ai/jobs/workers` as well as from the Node worker.
  - Migrate: nothing.

## 0.11.2

- Runs on Cloudflare Workers (runtime-providers RP-7): the manifest lists `runtimes: ["node", "workers"]` and the
  entries `.`, `./server`, `./mailing`, `./next`, `./ui` are declared Workers-safe (`softure.workers`). Request-path code reaches the database through
  `@softure-ai/db/request` (db `^0.1.15`); the CLI keeps the root entry.
  - Migrate: nothing.

## 0.11.1

- **`stripe({ apiBase })` works with a local test server**: when `apiBase` is a plain-HTTP server on the same
  machine (`http://localhost:<port>`, `127.0.0.1`, `[::1]`), its checkout page may be a plain-HTTP page on the same
  machine too, so an app's e2e can pay through a fake Stripe without Stripe's network. Every other answer still has to
  name an HTTPS page, as before.

## 0.11.0

- **A free tier without an end (freemium)** (#962): `billing({ free: { limits } })`. An account without paid access is
  in a new state `free` once its trial ends (at once with `trial.days: 0`): it keeps write access (`requireWriteAccess`
  and `checkWriteAccess` pass) and is held only by `free.limits`. `Entitlement` gains `{ status: "free", since, reason
  }`, `ENTITLEMENT_STATUSES` and `EntitlementStatus` gain `free`, and with a free tier the `trial` and `paid` states
  carry `afterEnd: "free"` (type `AccessFallback`). Without `free` nothing changes: the same states, objects, copy and
  SQL answers as before. With `free` declared no account reaches read-only (billing has no operator restriction).
- **A spent quota names the plans that raise it** (#962): `consumeUsage`'s `billing.quota_exhausted` result carries
  `upgradePlanIds`, the declared plans whose limit for the meter is higher than the account's now, in the config's
  order (empty when none); `findUpgradePlanIds(options, meter, limit)` from the root entry is the same rule. Additive.
- **The UI, reminders and scripts know `free`** (#962): `AccessBadge` kind `free` ("Free", neutral tone),
  `AccessNotice` a neutral free-plan notice with the plan link, and the ending notices and reminder mails of an account
  that falls back to the free tier say it keeps the free plan (copy `notice.trialEndingFree`, `notice.paidEndingFree`,
  `notice.free`, `reminderMail.{trialEnding,paidEnding,trialEnded,paidEnded}Free`, `badge.free`). `AccessReminder` and
  `AccessReminderDue` carry `afterEnd: "free"`; `renderAccessReminderMail` takes `afterEnd`. `entitlement-status`
  reports state `free`, `import-entitlements` counts `free` in its summary, and `setTestEntitlementState` takes
  `{ status: "free", reason?, days? }`.
- **Migration `0013`**: `billing.entitlement_states` and `billing.entitlement_state` take a last parameter
  `has_free_tier boolean DEFAULT false` and append the columns `free_since` and `free_reason`; status `free` only when
  it is true. A call written for `0012` answers as before; `getEntitlementStatesSql(ctx)` passes the config's free
  tier. The migration drops and re-creates both functions, so a view of the app over them must be dropped before
  migrating and re-created after.

  Breaking only for TypeScript that switches over every status: an exhaustive `switch (entitlement.status)` (or over
  `AccessBadgeKind`) needs a `free` case, which only occurs when the app declares `free`.

  Migration for an app that emulates freemium with `readOnly.limits` and unguarded routes:
  1. Move the free limits from `readOnly.limits` to `free: { limits }` and remove `readOnly.limits` (no account reaches
     read-only any more).
  2. Put `requireWriteAccess` back on the routes it skipped: a free account passes it.
  3. Drop the app's own badge, notice and reminder texts that worked around "read-only" for free accounts; the
     package's copy now says "Free" and "you keep the free plan". Override `messages` if the wording should differ.
  4. Where the app shows an upgrade prompt after `billing.quota_exhausted`, read `upgradePlanIds` instead of comparing
     plan limits itself.
  5. App SQL that counts `status = 'read_only'` accounts as free users: read `status = 'free'` from
     `getEntitlementStatesSql(ctx)` (which passes the free tier), or pass `true` as the fifth argument in plain SQL.

## 0.10.0

- **A hook on access changes** (#696): `billing({ onAccessChanged(event, ctx) })` is called after a grant, a refund (or
  a revoked manual grant) or a trial extension committed, with `{ accountId, change: "granted" | "refunded" |
  "trial_extended", planId, endsAt, entitlement }` and the context the change ran with. It covers the admin page, the
  ops scripts and provider payments (`recordPayment`, `refundPayment`, `failRefund`, so the Stripe webhook too). A
  throw is logged by the change's kind and never fails the change. Types `AccessChange`, `AccessChangedEvent`,
  `OnAccessChanged` from the root entry. Additive.
- **`sendAccessReminders`' `onDelivery` names the reminder** (#696): a second argument `{ accountId, kind, scope }`
  (type `AccessReminderDelivery` from `/mailing`); an account `buildMail` skipped gets no call. A one-argument
  callback keeps working.

  Migration for an app that records billing analytics:
  1. Pass `onAccessChanged` to `billing({ ... })` and send the event there (e.g. `plan_granted` with `planId`, and
     the person's current plan from `entitlement`), instead of polling `billing.entitlements` or wrapping the
     package's server actions.
  2. In `sendAccessReminders` (or `createBillingJobHandlers({ reminders })`), read the account from `onDelivery`'s
     second argument and drop the recipient remembered from the last `buildMail` call.

## 0.9.1

- `stripe()` creates the Checkout session through core's `requestJson({ form, errorSchema })` (#677) instead of its own
  `fetch` call. Codes, the logged HTTP status and Stripe's `error.type`/`error.code` are unchanged, and the request
  still goes out with `cache: "no-store"`. Two fixes come with it: a redirect is refused (logged with its status)
  instead of followed with the secret key, and a network failure is logged by its code (`core.http_unreachable`)
  instead of the error's name. Needs the `@softure-ai/core` release that carries `form` and `errorSchema` (the range is
  raised with it).

## 0.9.0

- **The access notice takes the app's own actions** (#587): `AccessNotice` (`/ui`) and `CurrentAccessNotice`
  (`/next`) take `extraActions` (React nodes), rendered in the `actions` slot after the payment link whenever the
  notice shows. The `actions` slot default gains `sft:flex-wrap sft:items-center sft:gap-3`, so two actions sit
  apart and wrap on a narrow screen; with only the payment link the notice looks as before. Additive: existing
  callers keep working unchanged.

  Migration for an app that kept its own notice (or dropped a second action) to show e.g. "Download your data":
  1. Replace the app's notice with `<CurrentAccessNotice LinkComponent={Link} extraActions={<Link
     href="/account/export">Download your data</Link>} />`, with the link's text from the app's message layer.
  2. To show the action only once access has ended, render `AccessNotice` with `getCurrentEntitlement()` and pass
     `extraActions` only when `entitlement.status === "read_only"`.
  3. An app that styles the `actions` slot through `classNames.actions` checks the gap between the two actions.

## 0.8.0

- **The reminder template gets the run's context** (#575): `AccessReminderMailContext` gains `ctx`, the module
  context `sendAccessReminders(ctx, ...)` was called with. Under `createBillingJobHandlers({ reminders })` that is the
  job's own context, so `buildMail` can query with the job's `ctx.db` and read `ctx.clock` and `ctx.config` (read
  only: the template also runs in a dry run). Additive: existing templates and `sendAccessReminders` callers keep
  working unchanged.

  Migration for an app that wrapped the reminder run in its own `defineJobHandler` to reach the database:
  1. Move the account check into `buildMail({ reminder, ctx, mail })`, reading with `ctx.db` and `ctx.clock`
     instead of the handler's context; return `null` to skip the account this run.
  2. Register `...createBillingJobHandlers({ reminders: { buildMail, getScope, limit } })` in the worker's handlers
     and delete the app's own `billing.access-reminders` handler.
  3. Keep `billingJobSchedules` (or the app's schedule for `billing.access-reminders`) in the jobs config.

## 0.7.0

- **Entitlement state in SQL** (#555): migration `0012` adds `billing.entitlement_states(as_of, trial_days,
  time_zone, trial_starts_on)` (one row per account) and `billing.entitlement_state(user_id, as_of, ...)`, a stable
  contract for an app's own SQL that answers what `getEntitlement` answers (`status`, `ends_at`, `read_only_since`,
  `read_only_reason`, the record behind it and `is_stored`), checked against it by a property test across trial
  policies and time zones. The trial policy is an argument, because the database does not know the config;
  `getEntitlementStatesSql(ctx, asOf?)` (`/server`) fills it from `softure.config.ts` for SQL built in TypeScript.
- **`@softure-ai/billing/testing`** (#555): `createTestEntitlement(target, { userId, trialEndsAt?, paidUntil?,
  lifetime?, now? })` writes (upserts) an account's row and `setTestEntitlementState(target, { userId, state })` puts
  an account on a trial, paid or lifetime access, or read-only after either, relative to the clock. `target` is a
  billing context or a bare database.
  Migrate (optional), for an app that re-derives access in SQL or inserts entitlement rows itself:
  1. Run `softure migrate` (adds the two functions; no table changes).
  2. Replace SQL that reads `billing.entitlements` to decide access (trial from `created_at` when there is no row,
     `paid_until`, `is_lifetime`) with a join on `getEntitlementStatesSql(ctx)`, or on
     `billing.entitlement_states(now(), <trial.days>, '<timezone>'[, '<trial.startsAt>'])` in plain SQL; filter on
     `status`, `read_only_reason` and `paid_until`.
  3. Replace fixture inserts and helpers that update `billing.entitlements` with `createTestEntitlement` or
     `setTestEntitlementState`.
  4. Drop the row the app inserts at registration (e.g. in `onRegistered`) if it existed only for fixtures and SQL:
     reads, the SQL functions and the first change all derive the same trial. Rows already written stay valid; an
     app that relied on them to freeze trials against a later `trial.days` change runs `pin-trials` before such a
     change instead.

## 0.6.0

- **Lifetime access without a lifetime plan** (#539): an app whose plans are all dated can still grant lifetime
  access, e.g. to its owner's own account or a complimentary one. `grantLifetimeManually(ctx, { userId, adminId })`
  (`/server`) grants it and records it in `billing.manual_grants` under `LIFETIME_GRANT_PLAN_ID` (`"_lifetime"`, root
  export) without a price, so the admin page's history lists it ("Lifetime access, granted by hand") and revokes it
  like any manual grant. The admin page's "Grant access" form always offers **Lifetime access, free of charge** after
  the plans (also with no plans declared), and the new ops script `grant-lifetime --email=… [--commit]`
  (`createGrantLifetimeScript`, `@softure-ai/billing/scripts`) does the same from a terminal or `deploy.sh run`. New
  messages `admin.grantedLifetime` and `admin.lifetimeOption`; `admin.noPlans` now says lifetime access needs no
  plan. No migration.
  Migrate (optional), for an app that wrote its own script around `changeEntitlement(ctx, userId, { type:
  "grant_lifetime" })`: replace it with `grant-lifetime`. Lifetime access granted by that script stays as it is; it
  is still not in the history.

## 0.5.0

- `@softure-ai/billing/jobs` (#490): `billingJobHandlers`, `createBillingJobHandlers({ reminders })` and
  `billingJobSchedules` run `sendAccessReminders` (`billing.access-reminders`) and `expireStaleRequests`
  (`billing.expire-requests`) as daily `@softure-ai/jobs` schedules (00:00 UTC). A reminder run that meets a mail
  outage (`mailing.unavailable`) is retried with the queue's backoff without mailing anyone twice; a refused sending
  account or a spent quota fails the job, and the next day's run resumes. `@softure-ai/jobs` (^0.1.1) is a new
  optional peer; the plain functions are unchanged, so an app without jobs keeps its cron.
  Migrate (optional), for an app that runs `scripts/send-access-reminders.ts` and `scripts/expire-invoice-requests.ts`
  from a cron today:
  1. Install `@softure-ai/jobs` 0.1.1 or later and set up its worker (jobs README, "Running the worker"; with
     `@softure-ai/deploy`, `softure-deploy init` adds it).
  2. In `softure.config.ts`, add `...billingJobSchedules` to `jobs({ schedules })` (from `@softure-ai/billing/jobs`).
     Without `mailing()` in the config, add only `"billing.expire-requests"`.
  3. In the worker's handlers, add `...billingJobHandlers`, or `...createBillingJobHandlers({ reminders: { ... } })`
     with the options the reminder script passed to `sendAccessReminders` (`buildMail`, `getScope`, `limit`,
     `catchUpDays`, `pauseMs`). Keep `getScope` as it is, so accounts already mailed are not mailed again.
  4. Deploy the worker, check that both queues run once (`getQueueStats`: `schedule.lastSucceededAt` is set), then
     remove the two cron entries and delete both scripts. Running both for a day is harmless: the delivery ledger
     sends each reminder once and a second expiry closes nothing new.

## 0.4.0

- **Usage limits** (#474): `trial.limits`, `paid.limits`, `readOnly.limits` and `plans[].limits` declare a
  limit per meter (`{ "ai-calls": 100 }`, `null` for none) per calendar month in `config.timezone`. `getLimits(ctx,
  userId)` (`/server`) answers `{ status, planId, limits }`: the plan paying for today comes from the recorded grants
  (provider payments, manual grants), `paid.limits` covers paid access none explains. `consumeUsage(ctx, { userId,
  meter, amount })` counts usage in the new `billing.usage` table and returns `Ok({ used, limit, remaining,
  periodStart, resetsAt })` or `billing.quota_exhausted` (with `usage`), atomically under concurrency and inside the
  app's own transaction when given one; `getUsage` reads without consuming. New root helpers `getUsagePeriod`,
  `resolveLimit`, `resolveLimits`, `getDeclaredMeters`; new message `errors.billing.quota_exhausted`. GDPR export
  and deletion cover the ledger; the readiness probe checks the table.
- Migration `0011_create_usage.sql` (run `softure migrate`). Options and existing calls are unchanged.
- Migrate an app that counts usage itself: declare its limits in `billing({ ... })` instead of its own constants;
  replace "count, compare, insert under its own lock" with `consumeUsage({ ...ctx, db: tx }, { userId, meter })`
  inside the transaction of the write it limits, returning early on `billing.quota_exhausted`; show
  `usage.resetsAt` (or `getUsage`) where it showed its own month end. To keep this month's count, insert one
  `billing.usage` row per account and meter (`period = 'month'`, `period_start` = the start of the month from
  `getUsagePeriod(now, timezone, "month").start`, `used` = its count) before the switch, then drop its own table.

## 0.3.0

- **Breaking (#446):** the built-in `pl` dictionary is gone; English is the only built-in copy and the fallback for
  every other locale, which is now any BCP 47 tag. Migrate: an app that shows Polish keeps its own translation and
  passes it as the overrides for its locale, `billing({ messages: { pl: myTranslation } })`; a key it leaves out reads
  English. Plan texts (`LocalizedText`) take any locale key and fall back to the locale's language, then `en`.
- `sendAccessReminders`' `buildMail` may return a plain-text mail: it returns `AccessReminderTemplateMail` (`subject`,
  `text` and an optional `html`, exported from `@softure-ai/billing/mailing`), and a mail without `html` reaches the
  provider with no HTML body. The package's own mail (`renderAccessReminderMail`, the template's `mail`) keeps its
  HTML body (#428).
- `AccessBadge` / `CurrentAccessBadge` take `texts` (the app's own text per kind, from the entitlement, the days
  left and the badge's text), `variant` (`full`, `short`, or `responsive`: short below `md`), `srPrefix` (a
  screen-reader label before the text) and `toneScope` (`pill` colours all the pill's text). The root always
  carries `data-kind` and `data-tone`; new slots `full`, `short`, `prefix`. Defaults render as before (#426).
- README: the client forms follow `UiLocaleProvider` when given no `locale` (they forward it to the ui fields, which
  read the provider); server components keep the prop (#435).

## 0.2.1

- The `@softure-ai/ui` peer range also accepts 0.2.0.

## 0.2.0

- `AccessReminderDue.endsAtMicros` (`findAccessReminders`, `sendAccessReminders`' `buildMail` and `getScope`): the
  end exactly as stored, in microseconds since the epoch as a decimal string (`endsAt` is a `Date` and drops them),
  equal to `(extract(epoch from <column>) * 1000000)::bigint::text`. An app whose own job built its scope in SQL
  rebuilds it in `getScope`, so an account with a non-zero microsecond end is not mailed twice (#388). The default
  scope is unchanged.
- `sendAccessReminders` is a `runDeliveries` run of `@softure-ai/mailing`: new options `dryRun`, `limit`,
  `retakeUncertain`, `onDelivery`, `stopOnRetryLater` and the claim windows (`pauseMs` still defaults to 500).
  **Breaking:** the summary is `runDeliveries`' `DeliveryRunSummary` plus `due`: `rejected` is counted by reason,
  `skipped` counts only a template's null, and what 0.1.11 counted there is now `done`, `inFlight` or `uncertain`;
  a stop is reported in `halted` (`remaining: null`). The run now stops at the first mail the provider could not
  take (pass `stopOnRetryLater: false` for the old behaviour) (#388).
- Requires `@softure-ai/mailing` `^0.1.12` (`runDeliveries`); stopping at the first `retry-later` needs its next
  release.

## 0.1.11

- `formatPrice` is core's `formatMoney`: thousands are always grouped, so a four-digit amount in pl reads
  `1 234,56 €` (was `1234,56 €`); en and amounts below 1000 are unchanged (#312).
- Plan periods, `parseDay` and the `/ui` day formatters use core's day arithmetic and `formatCalendarDay`; the
  results are the same. `CURRENCY_MINOR_UNIT_DIGITS` is core's table, still exported here. Requires
  `@softure-ai/core` `^0.1.9`.
- `BILLING_RATE_LIMIT_BUCKETS` declares `key: "account"` on `billing-payment` (security 0.1.8 bucket kinds).
- Requires `@softure-ai/security` `^0.1.8`: earlier versions refuse the `key` field.
- `sendAccessReminders(ctx, { buildMail, getScope })` (`/mailing`): `buildMail({ reminder, lastDay, link, mail })`
  returns the app's own mail (sync or async), or `null` to send that account nothing this run (counted in
  `skipped`); `getScope(reminder)` replaces the delivery scope, so an app moving from its own job keeps the
  ledger entries that job wrote. New type `AccessReminderMailContext`. Without them the mail and scope are as
  in 0.1.10 (#323).
- `entitlement-status` ops script (`createEntitlementStatusScript` in `/scripts`): `--email` or `--user`; prints
  `{ userId, state, trialLastDay, paidLastDay, isLifetime, access }` with the last days in the app's time zone,
  never the email, and writes nothing, also with `--commit` (#323).
- `AccessBadge` and `CurrentAccessBadge`: `unlimitedAfterDays` reads trial or dated paid access with more days
  left as "Unlimited access" (new message `badge.unlimited`, `data-unlimited="true"`); `compact` writes "5 days"
  and the numeric last day; `tones` sets the colour per kind. New `getAccessBadgeKind`, `AccessBadgeKind`,
  `AccessTone` (`/ui`). `AccessNotice` and `CurrentAccessNotice` take `tones={{ ending, ended }}` (`neutral` or
  `danger`, new type `AccessNoticeTone`) for the frame. Without the new props both render as in 0.1.10 (#323).

## 0.1.10

- `formatDayCount(days, locale, messages)` (`/ui`): a bare count of days for the app's own sentences ("5 days",
  "Trial ends in 5 days"), from a new plural table `messages.dayCount`, overridable like any message. The count is
  written in the locale's digits (a fraction reads with a comma in pl).
- `formatShortDay` and `formatShortLastDay` (`/ui`): the numeric forms of `formatDay` and `formatLastDay`
  (`22.11.2026` in pl, `11/22/2026` in en) for compact places such as a badge.
- `getBillingMessages(config)` is exported from `/next` too: the copy in the app's locale with its
  `billing({ messages })` overrides merged over the defaults.
- Existing copy, components and formatters render as in 0.1.9.
- Calendar days (trial ends, days left) are counted with `toCalendarDay` from `@softure-ai/core` instead of a local
  `en-CA` formatter. Same results; requires `@softure-ai/core` `^0.1.7` (#270).

## 0.1.9

- `extend-trial` ops script (`createExtendTrialScript` in `/scripts`): `--email` or `--user`, and `--until=YYYY-MM-DD`
  (the new last day) or `--days=N` (days of access after the current last day, or from today for an ended trial); dry run by
  default, `--commit` writes through `extendTrialManually` with no admin, so the extension is in the account's history.
- Fix: extending the trial of an account that had no entitlement row could fail on the database's
  `entitlements_updated_after_created` check, because the row was pinned with a later reading of the clock than the
  extension that updated it. The pin now takes the change's own instant (also for a manual grant).
- `PaymentPage` and `BillingAdminPage` take `lead`: one paragraph right after the `<h1>`. None by default, so pages
  render as in 0.1.8.

## 0.1.8

- `BillingAdminPage` has an "Extend a trial" card: the account's email and the trial's new last day.
  `extendTrialAction` (`/next`) and `extendTrialManually(ctx, { userId, until, adminId })` (`/server`) move the
  trial end later without writing `paid_until`, and record it in the new `billing.trial_extensions`, listed in the
  account's history (`AccountHistoryEntry` source `trial`). New codes `billing.trial_not_extended` and
  `billing.day_invalid`; new `TrialForm` (`/ui`), `TrialFormState`, `TrialFormErrorCode`, `TrialExtensionErrorCode`.
- `importEntitlement(ctx, { ...input, mode: "replace" })` and `import-entitlements --exact` store what the old system
  knew exactly, a trial shorter than the derived one included, for accounts that have no entitlement row yet; a
  different existing row is `billing.entitlement_exists` (the script refuses the whole file), the same one is a
  no-op. The default merge is unchanged.
- `PaymentPage` and `BillingAdminPage` render an `<h1>` first in their `<main>` (messages `payment.heading`,
  `admin.heading`); `heading` replaces it, `heading={null}` leaves it out for an app whose frame has its own.
- Migration `0010`: `billing.trial_extensions`, and indexes behind the foreign keys `payment_requests.user_id`,
  `manual_grants.granted_by` and `manual_grants.revoked_by`. Run `softure migrate`.
- The privacy export carries `trialExtensions` (`extendedAt`, `previousEndsAt`, `endsAt`); deletion erases them.

## 0.1.7

- `sendAccessReminders` stops at a refused mail account or a spent quota (mailing's `halted`, counted in
  `retryLater`) and skips a reminder whose send was interrupted long ago (mailing's `uncertain`, counted in `skipped`).

## 0.1.6

- `module.json` names `mailing` and `ops` as optional dependencies.
- Adapters and commands use the configured database handle; `@softure-ai/ui` is a peer dependency.
