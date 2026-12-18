# @softure-ai/billing

**Depends on:** core, db, ui, security, auth (mailing optional, for `@softure-ai/billing/mailing`; jobs optional, for
`@softure-ai/billing/jobs`).

Decides whether an account may still write: a trial every account starts with, paid access (dated
or lifetime) and a read-only state once both end, or a free tier without an end (`free`, for a
freemium product) held only by its usage limits. It replaces FIRE_TRACKER's access logic
(`src/lib/access.ts`, `src/db/access.ts`, `src/components/{access-badge,access-notice*}.tsx`), with
the `paid_until` and `trial_ends_at` columns moved off the users table into `billing.entitlements`
and the hand-written guard replaced by a pure state machine. FIRE's hard-coded prices and its access
script become plans in the config, a payment page and an admin page that grants a plan. Accounts
that exist when billing is turned on keep their access through a trial floor (`trial.startsAt`), an
import of what the old system knew (`import-entitlements`) and a pin step for derived trials
(`pin-trials`); see "Existing accounts" in §4.

## 1. What it provides

- **A pure state machine** (`resolveEntitlement`, `applyEntitlementEvent` from the root entry): a
  record (trial end, paid until, lifetime) and an instant give `trial | paid | free | read_only`, with the
  days left and whether the reminder window is open; an event (`grant`, `grant_lifetime`, `revoke`,
  `shorten`, `end_lifetime`, `extend_trial`, `import`) gives the next record. No database and no clock.
- **`billing.entitlements`**, at most one row per account, apart from `auth.users`. An account
  without a row is on the trial that starts at its `auth.users.created_at` (see §5).
- **The write guard**: `requireWriteAccess()` (`/next`) for server actions, `checkWriteAccess()`
  (`/server`) for other hosts.
- **`getEntitlement()`** and `getCurrentEntitlement()` to read where an account stands, and
  **`changeEntitlement()`**, the one write path (grants, revokes, trial extensions) the payment
  adapters build on.
- **`AccessBadge` and `AccessNotice`** (`/ui`), standalone with slots, `unstyled` and messages, and
  `CurrentAccessBadge` / `CurrentAccessNotice` (`/next`) wired to the signed-in account, with an "Unlimited access"
  reading for very long access, a compact label and the app's tones, plus the date and day-count formatters they
  use, for the app's own sentences (see §9).
- **Plans in the config** (`billing({ plans })`): name, description, price in the currency's minor
  unit, period (days, weeks, months, years or lifetime), feature lines; `formatPrice` and the
  period copy follow the app's locale.
- **`PricingTiles`** (`/ui`) and **`Pricing`** (`/next`, wired to the config), a **`PaymentPage`**
  to mount at `routes.payment`, and a **`BillingAdminPage`** at `routes.admin` where an admin
  works the open invoice requests (grant or dismiss each), grants a plan by email, extends a trial
  for free (never written as paid access), and looks up an account's history of grants, trial
  extensions and payments with a revoke button on each manual grant. Both pages render an `<h1>`
  first in their `<main>` (see "Page headings" in §4).
- **A `PaymentProvider` interface** and its first adapter, **`manual({ onRequest })`**: the buyer
  requests an invoice, the app hands the request to its owner (a mail, a ticket), and the owner
  grants the plan once it is paid. The request is stored in `billing.payment_requests` before it is
  handed over, reaches the owner once however often the buyer asks again, and stays until the
  admin grants or dismisses it or it expires (`expireStaleRequests`). **`grantPlanManually()`** grants and records a plan in
  `billing.manual_grants`; **`revokeManualGrant()`** takes back only what one grant added.
- **`stripe()`**, a card, BLIK and transfer adapter on Stripe Checkout (one-time payments), and
  **`stripeWebhookRoute`** (`/next`): a verified Stripe webhook that grants a paid checkout's plan
  and, on a refund, takes back what that one payment granted (a partial refund its share, by the
  `partialRefunds` policy), exactly once per payment, recorded in `billing.payments`, and gives it
  back when the refund fails (see "Refunds" and "Failed refunds" below).
- **Reminder mail** (`@softure-ai/billing/mailing`): `sendAccessReminders(ctx)` mails every
  account whose trial or dated paid access is in its reminder window, or ended in the last few
  days, once per account and window through `@softure-ai/mailing`'s delivery ledger; the app runs
  it on a schedule (see "Reminder mail" in §4), with the package's mail or the app's template
  (`buildMail`) and delivery scopes (`getScope`), as one `runDeliveries` run (`dryRun`, `limit`,
  `retakeUncertain`, `onDelivery`). `findAccessReminders` (`/server`) is the same list without mail,
  for an app that sends its own.
- **Jobs** (`@softure-ai/billing/jobs`): `billingJobHandlers` and `billingJobSchedules` run the reminder mail and
  the invoice request expiry as daily `@softure-ai/jobs` schedules instead of an app cron, with retries after a mail
  outage (see "Scheduled runs" in §4).
- **Plan and trial scripts** (`@softure-ai/billing/scripts`): `grant-plan`, `grant-lifetime`,
  `revoke-grant` and `extend-trial`, ops scripts (dry run by default, `--commit` writes) for a host without the admin
  page; their grants and extensions are in the account's history like the admin page's; and the
  read-only `entitlement-status` (see "Scripts" in §4).
- **Existing accounts**: `trial.startsAt` gives accounts created before a chosen day a trial from
  that day; `import-entitlements` (`importEntitlement()` on the server) records the trial ends, paid
  periods and lifetime access another system knew, never shortening access, or with `--exact`
  (`mode: "replace"`) exactly as it knew them for accounts billing has no row of yet; `pin-trials`
  (`pinDerivedTrials()`) writes every derived trial into a row before a config change would move it
  (see "Existing accounts" in §4).
- **Usage limits** for a metered resource (AI calls a month, exports a month): limits per meter in
  `trial.limits`, `paid.limits`, `free.limits`, `readOnly.limits` and each plan's `limits`; **`getLimits()`** answers
  an account's state, the plan paying for today and its limits; **`consumeUsage()`** counts usage per
  calendar month in `billing.usage` and refuses atomically once the limit is used up, naming the plans
  that would raise it (see "Usage limits" in §4).
- **A free tier** (`free: { limits }`): an account without paid access, once its trial ends, keeps
  writing in state `free` under the free limits instead of turning read-only (see "Free tier" in §4).
- **Entitlement state in SQL** (migration `0012`): `billing.entitlement_states(...)` and
  `billing.entitlement_state(user_id, ...)` answer what `getEntitlement()` answers, for an app's own SQL
  (recipient selection, reports); `getEntitlementStatesSql(ctx)` (`/server`) fills in the app's trial policy (see
  "Entitlement state in SQL" in §5).
- **Test fixtures** (`@softure-ai/billing/testing`): `createTestEntitlement()` writes an account's row and
  `setTestEntitlementState()` puts it in a named state at the clock's instant, so tests never insert into
  `billing.entitlements` by hand (see "Test fixtures" in §5).
- **A sales feed for other systems** (`@softure-ai/billing/feed`): `billingFeedRoute` hands payments, refunds,
  failed refunds and access changes oldest first by an opaque cursor, and `billingPlansRoute` the plans and prices, to
  an API token with the `billing:feed` scope of a billing admin (see "Sales feed for other systems" in §4).
- Export and deletion of the entitlement row, the payments, the invoice requests, the manual grants, the trial extensions, the usage ledger and the sales feed events (`@softure-ai/privacy`), and a health check for
  `GET /api/health`.

## 2. Installation

```bash
npm install @softure-ai/billing @softure-ai/auth @softure-ai/security @softure-ai/core @softure-ai/db @softure-ai/ui drizzle-orm zod
```

Peer dependencies: `next` 16, `react` 19, `drizzle-orm`; `@softure-ai/mailing` (optional) for
`@softure-ai/billing/mailing`; `@softure-ai/jobs` 0.1.1 or later (optional) for `@softure-ai/billing/jobs`;
`@softure-ai/mcp-access` 0.7.11 or later (optional) for `@softure-ai/billing/feed`. The
module depends on `security` and `auth`; a configuration without them fails at startup.

## 3. Configuration

```ts
import { billing, BILLING_RATE_LIMIT_BUCKETS, manual } from "@softure-ai/billing";

// in defineSoftureConfig({ timezone: "Europe/Warsaw", modules: [...] }):
security({ buckets: { ...AUTH_RATE_LIMIT_BUCKETS, ...BILLING_RATE_LIMIT_BUCKETS } }),
// ... auth(...), then:
billing({
  trial: { days: 14, reminderDays: 3 },
  paid: { reminderDays: 7 },
  plans: [
    { id: "monthly", name: { en: "Monthly", de: "Monatlich" }, price: { amount: 2900, currency: "PLN" }, period: "month", features: [{ en: "Unlimited notes" }] },
    { id: "yearly", name: { en: "Yearly" }, price: { amount: 29000, currency: "PLN" }, period: "year", isFeatured: true },
    { id: "lifetime", name: { en: "Lifetime" }, price: { amount: 79000, currency: "PLN" }, period: "lifetime" },
  ],
  payment: manual({ onRequest: async (request, ctx) => sendInvoiceRequestMail(request, ctx) }),
}),
```

| Option | Type | Default | Meaning |
| --- | --- | --- | --- |
| `trial.days` | integer 0 to 365 | `14` | Length of the trial every account starts with, the registration day included. `0`: no trial, an account is read-only until it pays. |
| `trial.startsAt` | `YYYY-MM-DD` | — | The first day a trial can start, a local day in `config.timezone`: an account without a row created before it gets its `trial.days` from this day (see "Existing accounts" in §4). A day in the future keeps those accounts writing until it, plus `trial.days`. |
| `trial.reminderDays` | integer 0 to 365 | `3` | From how many days left the trial counts as ending (badge tone, notice). `0`: never. |
| `paid.reminderDays` | integer 0 to 365 | `7` | The same for dated paid access. Lifetime access never ends. |
| `trial.limits`, `paid.limits`, `readOnly.limits` | `{ [meter]: integer 0 to 1e9 or null }`, at most 20 meters | `{}` | Usage limits per calendar month during the trial, of paid access (a meter its plan leaves out, or a paid account no recorded grant explains), and of a read-only account. `null`: no limit. See "Usage limits" in §4. |
| `free` | `{ limits? }` | — | A free tier without an end: an account without paid access is `free` once its trial ends (at once with `trial.days: 0`), keeps write access and is held only by `free.limits` (same shape as the other blocks). Absent: no free tier, an ended account is read-only. See "Free tier" in §4. |
| `plans` | array, at most 12 | `[]` | The plans, in the order the tiles show them (see below). |
| `payment` | `PaymentProvider` | — | The adapter the payment page uses: `stripe()` or `manual({ onRequest })`. The payment page throws without one. |
| `partialRefunds` | `"pro_rata"` or `"keep_access"` | `"pro_rata"` | What a partial provider refund does to access (see "Refunds" in §4): `pro_rata` takes back the refunded share of the payment's unused days, `keep_access` nothing until the whole payment is refunded. |
| `requests.expireAfterDays` | 1-365 | `30` | Days an open invoice request waits, counted from the buyer's last ask; `expireStaleRequests` (run daily, see "Scheduled runs" in §4) then closes it as `expired` and clears its invoice details. |
| `onAccessChanged` | function | — | Called after a grant, a refund or a trial extension committed (see "Hooks" in §10); a throw is logged and never fails the change. |
| `adminRole` | role | `admin` | The auth role that may grant plans in `BillingAdminPage`; declare any other in `auth({ roles })`. A role auth does not declare fails the first billing request and the readiness probe. |
| `routes.payment` | path | `/payment` | Where `PaymentPage` is mounted; the notice and the tiles link there, and Stripe Checkout returns there. |
| `routes.admin` | path | `/admin/billing` | Where `BillingAdminPage` is mounted; its actions revalidate it, and the account lookup sends the admin there with `?account=<id>`. |
| `routes.webhook` | path | `/api/billing/webhook` | Where `stripeWebhookRoute` is mounted (the Stripe endpoint's URL). |
| `messages` | partial dictionaries per locale (`en` built in; any other is the app's own translation) | — | Copy overrides. |

**A plan** is `{ id, name, description?, price: { amount, currency }, period, features?, isFeatured?, limits? }`:
`id` kebab-case and unique; `name`, `description` and each feature line a text per locale with at
least `en`; `amount` an integer in the currency's minor unit as billing pins it (2900 is 29.00 PLN,
1500 is ¥1,500, 1500 is ISK 1,500, 1250 is KWD 1.250, 2950 is HUF 29.50);
`currency` an upper-case ISO 4217 code billing knows; `period` `"day"`, `"week"`, `"month"`, `"year"`,
`"lifetime"` or `{ unit, count }` such as `{ unit: "month", count: 3 }`; `limits` the plan's usage
limits, as `paid.limits` (a meter it leaves out falls back to `paid.limits`). A plan has one currency; a
second currency is a second plan. Plans live in the config, not in a table: a price change is a
deploy, and a payment record (with the price paid) belongs to the provider.

**Minor units.** The digits of each currency's minor unit come from a pinned table
(`CURRENCY_MINOR_UNIT_DIGITS`, kept in `@softure-ai/core` and re-exported here; `formatPrice` is core's `formatMoney`): ISO 4217 List One of 2024-06-25 without funds and units that are not
prices, MGA counted without a minor unit (its subunit is a fifth, as Stripe counts it) and XCG added.
The runtime's `Intl` only supplies the notation (symbol, separators, where the sign goes), so a price
means the same amount on every Node build; `Intl`'s own digits follow its CLDR data and have changed
between builds (HUF had 0 on some and 2 on others). A code outside the table (HRK, SLL, a typo) is
refused when the config loads. Where `Intl` on current runtimes counts other digits, an amount
written against `Intl`'s unit must be converted: AFN, ALL, IRR, KPW, LAK, LBP, MMK, RSD, SOS, SYP and
YER have two decimals here (ALL 1,500 is `150000`), IQD three (IQD 25,000 is `25000000`), and HUF and
TWD two on every runtime.

**A paid period** runs in local calendar days like a trial, the start day included: a month granted
on 3 October covers every day to 2 November and ends when 3 November begins. It starts when the
access the account already has ends (a running trial or paid access), so paying early loses no day,
and each grant adds one period. A month keeps the day of the month where it can: from 31 January it
ends with 27 February (the 28th starts the next period), and renewals then continue from the 28th.
A lifetime plan grants lifetime access; a dated grant to a lifetime account changes nothing.

**Stripe.** `stripe({ secretKey?, apiBase?, fetch? })` reads `STRIPE_SECRET_KEY` on every payment
(so the config loads at build time without it) and creates one Checkout session per payment
(`mode: "payment"`): the plan's price as a one-off line item in its currency, the plan's name in the
app's locale, the buyer's email, and the account id and plan id in the session's and the
PaymentIntent's metadata (`softure_user_id`, `softure_plan_id`). The buyer returns to
`routes.payment` with `?checkout=success` (the page thanks them; access follows the webhook, usually
within seconds) or `?plan=<id>&checkout=cancelled`. Payment methods are the ones enabled in the
Stripe dashboard (cards, BLIK, Przelewy24, transfers). A refusal, a timeout or a missing key is
`billing.payment_failed` for the buyer and one log line (HTTP status and Stripe's error type and
code, never its message or the key). Subscriptions are not used: each payment buys one period, and
renewing is paying again, as with `manual()`.

**Stripe's currency units.** Stripe takes amounts in its own unit per currency
([currency guide](https://docs.stripe.com/currencies)), which is not always billing's: ISK and UGX
have no decimals in ISO 4217 but two (always `00`) at Stripe. Plans stay in billing's unit;
`stripe()` converts what it sends (ISK 1,500 goes as `150000`) and the webhook converts
what Stripe reports back, so payments and refunds are stored and shown in the plan's unit. HUF and
TWD need nothing: Stripe's divisible-by-100 rule for them is for payouts, not charges. A price
`stripe()` cannot charge exactly is refused when the config loads, naming the plan: a three-decimal
amount (BHD, JOD, KWD, OMR, TND) whose last digit is not 0, or an amount finer than Stripe's unit
(IQD and LYD have three decimals in ISO 4217 and two at Stripe, so their amounts must end in 0). Stripe's minimum and maximum amounts depend on the account and the payment method, so
Stripe checks them at Checkout (`billing.payment_failed` and a log line).

**Days and time zones.** Trials end at the start of a local day in `config.timezone`: a 14-day
trial begun at any hour of 3 October ends when 17 October begins there, so 16 October is its last
day. Days left count local calendar days, today included (1 on the last day). Access covers every
instant before its end; at the end itself the account is read-only (`free` with a free tier). Paid access wins over a trial;
a trial that outlasts paid access takes over again when the payment ends.
The root's `getDayNumber`, `getStartOfDay` and `parseDay` serve billing's periods; day arithmetic
elsewhere uses `addCalendarDays`, `addCalendarMonths` and `calendarDaysBetween` from `@softure-ai/core`,
whose month arithmetic (end of month clamped) billing's periods use too.

## 4. Mounting

Mount the payment page at `routes.payment` and the admin page at `routes.admin`, one line each:

```ts
// app/payment/page.tsx
export { PaymentPage as default } from "@softure-ai/billing/next";
// app/admin/billing/page.tsx
export { BillingAdminPage as default } from "@softure-ai/billing/next";
// app/api/billing/webhook/route.ts (with stripe(); public, outside any auth guard)
export { stripeWebhookRoute as POST } from "@softure-ai/billing/next";
```

**Page headings.** Each page renders one `<h1>` as the first child of its `<main>`: the
`payment.heading` and `admin.heading` messages ("Payment", "Billing"). Pass `heading` to replace
it, or `heading={null}` when the app's own frame renders the page heading. `lead` adds one
paragraph right after the heading (first in `<main>` without one) that says what the page is for;
there is none by default:

```tsx
// app/admin/billing/page.tsx, inside the app's frame that has its own <h1>
import { BillingAdminPage, type BillingAdminPageProps } from "@softure-ai/billing/next";

export default function Page(props: BillingAdminPageProps) {
  return <BillingAdminPage {...props} heading={null} />;
}
```

**The Stripe webhook.** In the Stripe dashboard, add an endpoint at `<appOrigin>/api/billing/webhook`
for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded` and
`refund.failed`, and put its signing secret in `STRIPE_WEBHOOK_SECRET` (locally: `stripe listen --forward-to
localhost:3000/api/billing/webhook` prints one). The route checks `Stripe-Signature` (HMAC-SHA256,
at most five minutes old, any `v1` entry during a secret rotation) before it parses the body (at
most 256 KiB) or touches the database, then:

| Delivery | Effect | Answer |
| --- | --- | --- |
| a paid checkout (`completed` with `payment_status` `paid` or `no_payment_required`, or `async_payment_succeeded`) | the payment is stored and its plan granted, in one transaction | 200 |
| the same checkout again (a retry, or both events of a delayed payment) | nothing | 200 |
| a checkout still waiting for a transfer, a charge with nothing refunded, any other event, a session billing did not create | nothing | 200 |
| `charge.refunded` with `refunded: true` for a stored payment | the payment is marked refunded and what it granted taken back, once | 200 |
| `charge.refunded` with `refunded: false` for a stored payment | `amount_refunded` (the total so far) is recorded and access follows `partialRefunds`; a total not above the stored one (a retry, a late delivery) changes nothing; when that state is newer than every one recorded, it is kept for a late failure (see "Failed refunds") | 200 |
| `refund.failed` (or `refund.updated` / `charge.refund.updated` with `status` `failed` or `canceled`) for a stored payment | what the refund took is given back, once per refund (see "Failed refunds") | 200 |
| `charge.refunded` or a Refund event without the event's `created` | nothing | 400 |
| a paid checkout whose account was deleted or whose plan left the config | nothing stored; one log line with the checkout id to refund in Stripe | 200 |
| no or a wrong signature, a replay, a body that is not a Stripe event | nothing | 400 |
| no `STRIPE_WEBHOOK_SECRET`, a database failure | nothing; Stripe retries | 500 |

**Refunds.** Each payment row records what its grant added: a period (from where access ended, the
trial's end or the payment's instant, to the period's end) or lifetime access. A full refund takes
back only that, with the pure `getRefundEvent` (root entry):

- **A period** loses its unused days, `[max(from, now), until)`, counted in local days of the app's
  time zone: the dated end moves back by that many days. Access ahead of now is one unbroken run
  (every grant starts where running access ends), so the other stacked periods, manual grants and
  the trial keep their length. A period already used up takes nothing back, and an old payment
  refunded after a lapse never touches a newer period. The stored periods of the payments stacked
  after it move back by the same days, so a later refund of one of them takes back the right
  days. A dated end moved to the trial's end or before it drops paid access: the account is back
  on its trial.
- **A lifetime** ends lifetime access unless another lifetime payment of the account is still
  `paid` or an active manual lifetime grant (`billing.manual_grants`) still gives it. Lifetime
  keeps the dated end beside it (a grant on lifetime still extends it), so the months bought next
  to a refunded lifetime stay.
- **A payment stored before grants were recorded** (no grant columns) revokes paid access, as
  before.

**Partial refunds.** A payment keeps the total refunded so far (`refunded_amount`, from Stripe's
cumulative `amount_refunded`) and stays `paid` until that total reaches its amount. Under
`partialRefunds: "pro_rata"` (the default) each partial refund takes back the share of the period's
unused days that the newly refunded money is of the money not refunded before, rounded down to
whole days (the account keeps a part of a day), and the payment's stored period ends that many days
earlier; the periods stacked after it move back too. Refunding 14.50 of a 29.00 month bought for 31
unused days takes back 15. The refund that completes the amount is a full refund, so partial refunds
that add up to the payment end exactly where one full refund at the time of the last one would.
Under `"keep_access"` (refunds as goodwill or compensation) a partial refund takes nothing back,
and the completing one takes back every unused day left. Either way a partial refund never ends a
lifetime nor revokes a payment stored before grants were recorded: only the completing refund does.

**Failed refunds.** A refund the bank or card refuses after Stripe reported it (`refund.failed`)
gives back what it took, once per refund id (`billing.refund_failures`):

- the payment's `refunded_amount` drops by the refund's amount, and a payment refunded in full is
  `paid` again;
- a lifetime payment refunded in full gives lifetime access back;
- a period gets back days: each payment keeps the local days refunds took from it
  (`taken_back_days`), and a failure gives back the failed money's share of them under
  `pro_rata` (rounded down; the failure that leaves nothing refunded gives back the rest), all of
  them under `keep_access` (only the completing refund took any). While the payment is still paid
  and its period still ahead, the days go back right after that period and the periods stacked
  after it move forward again, the refund in reverse. Otherwise (refunded in full, or the period
  used up) they are a grant at the end of the account's access, from the latest of the trial's end,
  dated access and now, and the payment's stored period becomes that grant;
- a payment stored before grants were recorded gets its total and status back, not its access.

Stripe does not order events, so billing keeps the time of the newest charge state it recorded
(`refunds_seen_at`, the event's `created`). A failure of a refund created after that state, or failed
before it, was never counted: it is recorded and gives back nothing. A charge state taken before a
failure (a late retry of `charge.refunded`) still counts the failed refund; billing subtracts it, so
the delivery changes nothing. A lower `amount_refunded` on its own is never read as a failure.

A new refund can be reported before the failure of an earlier one: the bank refuses refund A, then
refund B's `charge.refunded` arrives with an `amount_refunded` that no longer counts A, so it is not
above what billing recorded. When such a state is newer than every one billing recorded, the
payment keeps it (`pending_refunded_amount`, `pending_refunds_seen_at`; only the newest) and the
delivery answers `duplicate`. Each failure billing records then gives back what the failed refund
took and applies the kept state if, less the failures it still counts, it reports more than billing
now counts: B is taken back once, by the `partialRefunds` policy (in full when it completes the
amount). A kept state waits through as many failures as it needs, and a state applied at or after
its time clears it.

The decision is made under the entitlement row's lock, so a lifetime bought at the same moment is
either seen or granted after the refund.

There is no rate limit on the route: Stripe sends from a few addresses, and an unsigned request costs
one HMAC.

`PaymentPage` needs a session (a visitor goes to the login page and back) and shows the account's
badge and the plans; with `?plan=<id>` it shows the order and the provider's form: the invoice
details for `manual()`, one checkout button for a hosted provider. An account with lifetime access
sees that it has nothing left to pay for instead of the order (`startPayment` refuses it with
`billing.lifetime_active`). Show the plans anywhere else, e.g. a public pricing page, with
`<Pricing LinkComponent={Link} />`.

**The admin page.** `BillingAdminPage` answers "not found" to anyone without `adminRole`; every
action checks the role from the session again before reading its form. It has four cards:

- **Invoice requests**: the open requests, oldest first, with the account, the plan, when it was
  asked for, the price it quoted and the invoice details (the latest ones: a buyer who asks again
  refreshes them without a new hand-over, so the owner's mail may hold older ones). **Grant** applies the plan and closes the request in one
  transaction (`grantPaymentRequest`); **Dismiss** closes it without a grant; **History** opens the
  account's history. A request is granted or dismissed once: a second click finds it closed.
- **Grant access**: a plan for the account with a given email, recorded like a request's grant.
  The list ends with **Lifetime access, free of charge**, offered even when no declared plan is a
  lifetime one (or none is declared): it grants lifetime access without a price through
  `grantLifetimeManually`, so it is in the account's history and revoked there like any manual
  grant. An account with lifetime access is refused (`billing.lifetime_active`): a dated period under
  lifetime would be invisible.
- **Extend a trial**: the account's email and the trial's new last day (a date field; the trial
  ends when the next day begins in the app's time zone). `extendTrialAction` calls
  `extendTrialManually(ctx, { userId, until, adminId })` (`/server`), which moves the trial end
  later and records it in `billing.trial_extensions` with the end before and after. It never writes
  `paid_until`, so an app that counts paying accounts by it does not count a free extension (an
  invited user, a longer trial for an account). It works under paid access too (paid access still
  comes first; the longer trial shows once it ends) and on a trial that already ended. An end at or
  before now is `billing.end_not_in_future`, one at or before the current trial end
  `billing.trial_not_extended`, a malformed day `billing.day_invalid`; a refusal writes nothing.
- **Account history**: the email lookup sends the admin to `?account=<id>` (no address in a URL),
  which shows the account's badge and its manual grants, trial extensions and provider payments,
  newest first, each with its price, the access it added and its state. **Revoke** on an active manual grant takes back only
  what it added, like a refund: a period loses its unused days and the periods stored after it
  (manual or paid) move back; a lifetime ends unless another active manual lifetime or a paid
  lifetime payment still gives it. Provider payments are refunded at the provider, not here.

**Invoice requests.** `startPayment` stores a manual request first, then claims its hand-over on
the row and calls `onRequest`; an open request is handed over once, and asking again only
refreshes its details, price and time. When `onRequest` answers an `Err` or throws, the claim is
released: the buyer sees `billing.payment_failed`, the admin page still lists the request, and the
next ask hands it over. A claim left without an answer (the process stopped while `onRequest` ran)
blocks other asks for a minute; the first ask after that hands the request over again. Invoice details are refused with a code per field:
`billing.invoice_field_required`, `billing.invoice_field_too_long` (the copy names the limit:
200, 32, 500) or `billing.invoice_field_control_characters` (line breaks, tabs and other control
characters, in every field, so a name cannot add lines to the owner's mail; the database refuses
them too). `expireStaleRequests(ctx)` (`/server`) closes requests nobody asked again for in
`requests.expireAfterDays` days; it returns `{ expired }`, and a repeated run closes nothing new. Run it daily (see
"Scheduled runs" below).

**Reminder mail.** With `mailing({ ... })` in the config, `sendAccessReminders(ctx)`
(`@softure-ai/billing/mailing`) mails the accounts due a reminder. Run it daily (see "Scheduled runs" below).

Each run mails the four states the notice shows: the trial or dated paid access ending (from
`trial.reminderDays` / `paid.reminderDays` days left, "ends on {date}") and ended ("has ended",
from the day it ended through `catchUpDays` days after it, default 3, so turning reminders on never
mails accounts that lapsed long ago; an account created without a trial gets no "trial ended" mail).
Lifetime access gets nothing. The mail is transactional (no unsubscribe footer: it is an account
notice), in the app's locale, with the notice's link text and the absolute payment page URL. Each
account gets one mail per kind and end (scope `billing.<kind>:<account id>:<end>` in
`mailing.deliveries`): a run repeated the same day, or two runs at once, send nothing new, while an
extended trial or a renewal is a new window. The run is mailing's `runDeliveries`, so it takes its
options: `dryRun` (reads the ledger, sends and writes nothing; `sent` counts what would go out),
`limit` (most mails handed to the provider; the rest is counted in `remaining`), `retakeUncertain`
(the operator's word to resend claims old enough that their mail may have gone out), `onDelivery`
(each outcome with the reminder it was for, `{ accountId, kind, scope }`, never the address; an account
`buildMail` skipped gets no call), `stopOnRetryLater` (default `true`) and the claim windows. Its
own: `catchUpDays` (0 to 365) and `pauseMs` between two mails the provider was called for (default
500, Resend's two requests per second). The summary is `runDeliveries`' (`sent`, `skipped` when the
template returned null, `done`, `inFlight`, `uncertain`, `rejected` by reason, `retryLater`,
`halted`, `remaining`) plus `due`. The run stops at a refused account, a spent quota and the first
mail the provider could not take now; the next run resumes there. A database failure throws; the
next run resumes. Candidates come from two range queries, the stored ends and
`auth.users.created_at` (indexed by auth's `0004`) for accounts without a row, never a scan of every
account.

The app's own template and scopes: `buildMail(context)` gets `{ reminder, lastDay, link, mail, ctx }` (the due
account's `userId`, `email`, `kind`, `endsAt` and `endsAtMicros`, the last day as the locale writes it, the payment URL, the
package's own mail and the module context the run was given: `ctx.db`, `ctx.clock` and `ctx.config`, the job's own
under `createBillingJobHandlers`, so the template can read the account at send time; it runs in a dry run too, so it
must not write) and returns `{ subject, text, html }` (`html` may be left out for a plain-text mail), or `null` to send that account nothing this run (a
later run asks again); it may be async (to read the account's name). `getScope(reminder)` replaces the delivery
scope: an app moving from its own job passes the scope that job wrote to `mailing.deliveries`, so accounts it
already mailed are not mailed again. `endsAtMicros` is the end exactly as stored (microseconds since
the epoch, a decimal string, equal to `(extract(epoch from <column>) * 1000000)::bigint::text`), for a
scope that job built in SQL; `endsAt` is a `Date` and drops the microseconds. The default scope keeps
milliseconds, as earlier versions wrote it. A scope must stay unique per account, kind and end.

```ts
await sendAccessReminders(ctx, {
  buildMail: ({ reminder, lastDay, link, mail }) =>
    reminder.kind === "trial-ending" ? renderTrialEndingMail({ lastDay, link }) : mail,
  getScope: (reminder) => `app.${reminder.kind}:${reminder.userId}:${reminder.endsAtMicros}`,
  limit: 100, // a shared daily quota
});
```

**Scheduled runs.** With `@softure-ai/jobs`, both run as daily schedules (00:00 UTC) of the app's job worker: add
billing's schedules to the jobs config and its handlers to the worker's.

```ts
// softure.config.ts
import { billingJobSchedules } from "@softure-ai/billing/jobs";

jobs({ schedules: { ...billingJobSchedules } }); // billing.access-reminders and billing.expire-requests, daily
```

```ts
// src/jobs/handlers.ts
import { createBillingJobHandlers } from "@softure-ai/billing/jobs";

export const handlers: JobHandlers = {
  // `billingJobHandlers` is the same with the package's own mail and defaults.
  ...createBillingJobHandlers({ reminders: { buildMail, getScope, limit: 100 } }), // sendAccessReminders' options
};
```

- `billing.access-reminders` runs `sendAccessReminders` with `reminders` (every option but `dryRun`). A mail the
  provider could not take now (`mailing.unavailable`) makes the job retry with the queue's backoff; the delivery
  ledger keeps the mails already sent from going out twice. A refused sending account or a spent quota
  (`mailing.provider_refused`, `mailing.quota_exceeded`) fails the job at once, since a retry minutes later rarely
  helps; the next day's run resumes. Needs `mailing({ ... })`: without it every run throws, so an app without
  mailing schedules only the expiry, `schedules: { "billing.expire-requests": billingJobSchedules["billing.expire-requests"] }`.
- `billing.expire-requests` runs `expireStaleRequests`.
- Another period: write the entry yourself, e.g. `"billing.access-reminders": { every: "6h" }`; repeated runs send
  nothing twice. Queue settings (`maxAttempts`, `backoff`) go in `jobs({ queues })` as for any queue.
- The entry loads without `@softure-ai/mailing`; the reminder handler loads the mailing adapter on its first run.

Without jobs, a cron job (or a platform scheduler) runs a script daily:

```ts
// scripts/billing-daily.ts (cron: 0 3 * * *)
import { sendAccessReminders } from "@softure-ai/billing/mailing";
import { expireStaleRequests } from "@softure-ai/billing/server";
import { systemClock } from "@softure-ai/core";
import { createDatabase } from "@softure-ai/db";
import config from "../softure.config.ts";

if (config.database === null) throw new Error("billing-daily: the config has no database");
const database = await createDatabase(config.database.url, { max: 1 });
try {
  const ctx = { db: database.db, clock: systemClock, config };
  console.log(JSON.stringify({ expiry: await expireStaleRequests(ctx), reminders: await sendAccessReminders(ctx) }));
} finally {
  await database.close();
}
```

Guard every write action of the app, before reading any input:

```ts
"use server";
import { requireWriteAccess } from "@softure-ai/billing/next";

export async function saveNote(formData: FormData) {
  const access = await requireWriteAccess(); // no session: redirects to the login page
  if (!access.ok) return access; // Err("billing.read_only"), for the form to show
  // ... the app's own authorization and the write, as access.value.user
}
```

Show where the account stands in any server component (both render nothing without a session):

```tsx
import { CurrentAccessBadge, CurrentAccessNotice } from "@softure-ai/billing/next";
import Link from "next/link";

<CurrentAccessBadge />
<CurrentAccessNotice LinkComponent={Link} />
```

Both take options (and `AccessBadge` / `AccessNotice` in `/ui` the same props):
`unlimitedAfterDays={1826}` makes the badge read "Unlimited access" (`messages.badge.unlimited`, success tone,
`data-unlimited="true"`) for trial or dated paid access with more days left than that, e.g. the long trials an app
gives invited accounts; unset, it never does. `compact` writes a shorter detail: "5 days" for a trial
(`formatDayCount`) and `until 11/30/2026` for paid access (`formatShortLastDay`). `tones` sets the status colour
(`neutral`, `success`, `warning`, `danger`) per kind, `trial`, `trial-ending`, `paid`, `paid-ending`, `lifetime`,
`unlimited` or `read-only`, keeping the default for the kinds left out; `getAccessBadgeKind(entitlement, {
unlimitedAfterDays })` (`/ui`) names the kind for the app's own use. `texts` words any kind the app's way, one
function per kind receiving `{ kind, entitlement, daysLeft, endsAt, text }` (`text` is the badge's own) and returning
`{ status, detail?, short? }`; kinds left out keep the badge's text. `variant` is `full` (default), `short` (the
`short` text, or the status) or `responsive` (short below the `md` breakpoint, full from it). `srPrefix` is read by
screen readers before the label and not shown. `toneScope="pill"` puts the tone on all the pill's text instead of
the status alone.

```tsx
<CurrentAccessBadge
  srPrefix="Access status:"
  variant="responsive"
  toneScope="pill"
  texts={{
    trial: ({ daysLeft }) => ({ status: `Trial · ${daysLeft} days`, short: `${daysLeft} d` }),
    "paid-ending": ({ daysLeft }) => ({ status: `Paid · ${daysLeft} days` }),
    lifetime: () => ({ status: "Unlimited access" }),
  }}
/>
```

`texts` are functions, so pass them from a server component (as `CurrentAccessBadge` is) or a client one rendering
`AccessBadge`, not across the server-client boundary. The app's words go through its own message layer. The notice's `tones={{ ending, ended }}` sets its
frame, `neutral` (the raised surface) or `danger` (default `neutral` and `danger`). `extraActions` adds the app's
own actions after the payment link, in the `actions` slot, whenever the notice shows (ending or ended access), e.g. a
link to the app's data export that answers "did I lose anything?" in the read-only state:

```tsx
<CurrentAccessNotice
  LinkComponent={Link}
  extraActions={<Link href="/account/export">Download your data</Link>}
/>
```

The nodes are the app's own, so their link component, wording and style come from the app (an `unstyled` notice
leaves them as they are). To show an action only when access has ended, render `AccessNotice` (`/ui`) with
`getCurrentEntitlement()` and pass `extraActions` when `entitlement.status === "read_only"`.

Server functions, for scripts and other hosts (`@softure-ai/billing/server`):
`grantPlanManually(ctx, { userId, planId, adminId, requestId? })` grants one payment of a plan,
records it in the account's history (closing the request when given) and returns
`{ grantId, entitlement }` (`Err<billing.plan_unknown | billing.account_unknown |
billing.lifetime_active | billing.request_closed>` otherwise); `grantLifetimeManually(ctx, { userId,
adminId })` grants lifetime access without a plan and records it the same way, under the plan id
`LIFETIME_GRANT_PLAN_ID` (`"_lifetime"`, which no declared plan can take) with no price
(`Err<billing.account_unknown | billing.lifetime_active>` otherwise; its usage limits are
`paid.limits`); `grantPaymentRequest(ctx, { requestId,
adminId })` does it for an open request; `revokeManualGrant(ctx, { grantId, adminId })` takes one
back (`Err<billing.grant_revoked>` when it was revoked before); `getAccountHistory(ctx, userId)`,
`listOpenRequests(ctx, limit?)`, `dismissPaymentRequest(ctx, requestId)`. `grantPlan(ctx, userId,
planId)` grants without a record: nothing to revoke, not in the history; scripts that grant for
an admin use `grantPlanManually`. `startPayment(ctx, input)` counts the `billing-payment` bucket
per account, checks the plan, lifetime access and the invoice details (`parseInvoiceDetails`, a zod
schema, `invoiceDetailsSchema` from the root entry), stores a request for a provider that hands
requests over and calls the provider once per open request (see "Invoice requests");
`expireStaleRequests(ctx)` closes requests older than `requests.expireAfterDays`; `findAccountByEmail(ctx, email)`,
`findAccountById(ctx, id)`, `getBillingPlans(config)`.
`receiveStripeWebhook(ctx, { payload, signature, secret })` is the route without Next;
`recordPayment(ctx, { provider, checkoutId, paymentId, userId, planId, amount, currency })` and
`refundPayment(ctx, { provider, paymentId })` are its two writes, for another provider's webhook.
`getEntitlement(ctx, userId)` returns the `Entitlement` or null for an unknown account;
`checkWriteAccess(ctx, userId)` returns `Ok<Entitlement>` or `Err<billing.read_only | billing.account_unknown>`;
`changeEntitlement(ctx, userId, event)` returns the `Entitlement` after the change or
`Err<billing.end_not_in_future | billing.account_unknown>`. A refused event writes nothing. `event`
may also be a function of the current record, run under the row's lock (how `grantPlan` extends a
period without losing a concurrent grant).

**Scripts.** `@softure-ai/billing/scripts` builds ops scripts on `@softure-ai/ops/scripts` (dry run by
default, `--commit` writes, one transaction), for an operator without the admin page or at a
terminal: `grant-plan`, `grant-lifetime`, `revoke-grant`, `extend-trial` and `entitlement-status` here, `import-entitlements` and `pin-trials` under
"Existing accounts" below. The app bundles them like its other scripts and runs them with its
database URL:

```ts
// scripts/grant-plan.ts: npm run grant-plan -- --email=member@example.com --plan=monthly [--commit]
import { createGrantPlanScript } from "@softure-ai/billing/scripts";
import { runOpsScript } from "@softure-ai/ops/scripts";
import config from "../softure.config";

process.exitCode = await runOpsScript({ script: createGrantPlanScript(config), argv: process.argv.slice(2), config });
```

- `grant-plan --email=… --plan=<plan id>` grants one payment of a declared plan through
  `grantPlanManually` (no admin: `granted_by` is null), so it is in the account's history and the
  admin page can revoke it. Refuses an undeclared plan (naming the declared ones), an unknown email
  and an account with lifetime access.
- `grant-lifetime --email=…` grants lifetime access, free of charge and without a plan, through
  `grantLifetimeManually` (no admin), for an app whose plans are all dated: the owner's own account
  or a complimentary one. It is in the account's history and revocable like a plan grant. Refuses an
  unknown email and an account with lifetime access. On a VPS deployed with `@softure-ai/deploy` it
  runs in the app container (`deploy.sh run`), since it needs no file.
- `revoke-grant --email=… --grant=<id>` revokes one active manual grant of that account through
  `revokeManualGrant` (a script's or the admin page's) and takes back what it added. Refuses an
  unknown email and an id that is not an active manual grant of the account (another account's,
  revoked, mistyped).

All three print the account's state `before` and `after`: the user id (never the email), the
entitlement and the active manual grants with their ids, newest first; a dry run of either script
shows the id `revoke-grant` takes. `createGrantPlanScript(config, { clock? })`,
`createGrantLifetimeScript(config, { clock? })` and `createRevokeGrantScript(config, { clock? })` take a clock for tests (`executeOpsScript`).

- `extend-trial --email=…|--user=<account id> --until=YYYY-MM-DD|--days=N` extends one account's
  trial through `extendTrialManually` (no admin: `extended_by` is null), so it is in the account's
  history like the admin page's "Extend a trial". `--until` is the trial's new last day, as in the
  form (the trial ends when the next day begins in the app's time zone). `--days` (1 to 36500) adds
  days of access after the current last day, or from today when the trial has ended: a trial
  through 19 October extended by 10 runs through 29 October; one that ended before today, extended
  by 10, runs through the tenth day counting today. It never writes paid access and refuses an unknown email or id, a
  last day that has passed and one the trial already reaches (naming its current last day). It
  prints `before` and `after` as `{ userId, trialEndsAt, access }`, `after` with the new
  `extensionId`. `createExtendTrialScript(config, { clock? })`.

```ts
// scripts/extend-trial.ts: npm run extend-trial -- --email=invitee@example.com --days=365 [--commit]
import { createExtendTrialScript } from "@softure-ai/billing/scripts";
import { runOpsScript } from "@softure-ai/ops/scripts";
import config from "../softure.config";

process.exitCode = await runOpsScript({ script: createExtendTrialScript(config), argv: process.argv.slice(2), config });
```

- `entitlement-status --email=…|--user=<account id>` shows where one account stands and writes nothing, with or
  without `--commit` (the runner's dry-run lines still print; `before` and `after` are the same reading):
  `{ userId, state, trialLastDay, paidLastDay, isLifetime, access }`, `state` one of `trial`, `paid`, `lifetime`,
  `free`, `read_only`, the last days `YYYY-MM-DD` in the app's time zone (`paidLastDay` null when no dated paid access was
  ever bought). Never the email; an unknown email or id is refused. `createEntitlementStatusScript(config, { clock?
  })`.

**Usage limits.** A meter is a kebab-case name (`ai-calls`) some limits block declares; its limit
is a count per calendar month in `config.timezone` (from the start of the 1st), or `null` for none.

```ts
billing({
  trial: { days: 14, limits: { "ai-calls": 20 } },
  paid: { limits: { "ai-calls": 200 } },
  readOnly: { limits: {} },
  plans: [
    { id: "pro", name: { en: "Pro" }, price: { amount: 4900, currency: "PLN" }, period: "month", limits: { "ai-calls": 2000 } },
  ],
});
```

- **Which limit applies.** The trial's block during the trial, `free.limits` on the free tier,
  `readOnly.limits` once the account is read-only, and for paid access the plan's `limits`, else
  `paid.limits`. A declared meter a
  block leaves out has limit 0 there: deny by default, `null` when a state is unlimited.
- **The plan paying for today** is read from the grants billing records, never stored apart: a
  lifetime payment still paid for or an active lifetime grant wins, else the earliest provider
  payment or manual grant whose period has not ended (the one holding today, or the first one after
  the trial it was bought during). Refunds and revokes keep those periods true, so the plan follows
  them. Paid access no recorded grant explains (`importEntitlement`, a `grant` event applied by hand)
  has no plan and takes `paid.limits`; so do the meters of a plan id the config no longer declares.
- **`getLimits(ctx, userId)`** (`/server`) answers `{ status, planId, limits }` with every declared
  meter, or null without an account.
- **`consumeUsage(ctx, { userId, meter, amount?, period? })`** adds `amount` (1 by default) to the
  account's count for the current month and returns `Ok({ meter, period, used, limit, remaining,
  periodStart, resetsAt })`; when the amount would pass the limit it consumes nothing and returns
  `billing.quota_exhausted` with the same state in `usage` and `upgradePlanIds`, the plans whose limit
  for the meter is higher than the account's now (a `null` limit counts as higher), in the config's
  order, for an upgrade prompt; empty when no plan raises it (copy:
  `messages.errors.billing.quota_exhausted`). `findUpgradePlanIds(options, meter, limit)` (root) is the
  same rule, pure. It is one conditional upsert on the account's row for
  the meter and month, so concurrent consumers never pass the limit together. An undeclared meter
  or an amount that is not a whole number from 1 throws: that is a bug in the app.
- **With the app's write.** Pass a transaction's context and the quota commits or rolls back with
  the app's own write:

  ```ts
  await db.transaction(async (tx) => {
    const consumed = await consumeUsage({ ...ctx, db: tx }, { userId, meter: "ai-calls" });
    if (!consumed.ok) return consumed;
    // ... the app's insert ...
  });
  ```

  The account's row for that meter stays locked until the transaction ends, so keep it short: the
  account's other consumers of that meter wait for it.
- **`getUsage(ctx, { userId, meter })`** reads the same state without consuming.
- **When a limit changes** (another plan, the trial ends) what was used this month stays: a lower
  limit refuses until the next month. A new month starts from 0. Rows of past months stay in
  `billing.usage` until the account is deleted.

**Existing accounts.** An account without a `billing.entitlements` row is on the trial derived from
its creation day (§5), so turning billing on for accounts that already exist would make every one
older than `trial.days` read-only at once. Three tools, in this order, keep their access:

1. **A trial floor**, `billing({ trial: { startsAt: "2026-11-01" } })`: every account created before
   that local day gets its `trial.days` from it, on every read, without a write; accounts created on
   or after it keep their own trial. The reminder mail sees the floored trials too, so all those
   accounts get their trial-ending mail in the same window.
2. **An import** of what the old system knew (e.g. its `trial_ends_at`, `paid_until` columns):

   ```ts
   // scripts/import-entitlements.ts: npm run import-entitlements -- --file=entitlements.json [--commit]
   import { createImportEntitlementsScript } from "@softure-ai/billing/scripts";
   import { runOpsScript } from "@softure-ai/ops/scripts";
   import config from "../softure.config";

   process.exitCode = await runOpsScript({ script: createImportEntitlementsScript(config), argv: process.argv.slice(2), config });
   ```

   The file (its path relative to the working directory) is a JSON array, at most 50,000 rows:

   ```json
   [
     { "email": "ada@example.com", "trialEndsAt": "2026-08-15T00:00:00+02:00", "paidUntil": "2027-01-01T00:00:00+01:00" },
     { "email": "grace@example.com", "isLifetime": true }
   ]
   ```

   Each row needs `email` and at least one of `trialEndsAt`, `paidUntil` (ISO 8601 with an offset,
   the first instant without access, as `billing.entitlements` stores it; `null` for none) and
   `isLifetime`. Each is merged onto the account's current record (its row, or its derived and
   floored trial) by the `import` event: an end only moves later, lifetime only turns on, so an
   import never takes access away and running the same file again changes nothing. An imported end
   earlier than the account's own is therefore not recorded; past ends later than it are (an ended
   paid period shows as `paid_ended`). The import is not a grant: it is not in the account's history
   and is not revocable from the admin page (correct a mistake with `changeEntitlement`'s `revoke` or
   `shorten`). The whole file is one transaction and refused as a whole for a file that cannot be
   read, a row that fails the format, an email repeated in the file (compared as auth stores emails)
   or an email no account has; refusals name row numbers, never emails. The report counts the named
   accounts by state (`trial`, `paid`, `lifetime`, `readOnly`) `before` and `after`. Split a very
   large file: every row takes its locks until the end of the run. `importEntitlement(ctx, { userId,
   trialEndsAt?, paidUntil?, isLifetime? })` (`/server`) is the same merge for an app that migrates in
   its own code; it returns the `Entitlement` or `Err<billing.account_unknown>`.

   **An exact import** (`--exact`, `importEntitlement(ctx, { ...row, mode: "replace" })`) stores each
   row as given instead: when the old system had shortened access (a trial counted from a later day
   than `created_at`, a revoked purchase), a merge would give the account back its longer derived
   trial, the exact import keeps it ended. `trialEndsAt` omitted or `null` keeps the derived trial,
   `paidUntil` `null` means none. It writes only an account's first row: an account that already has
   one (a change, a pin) is refused with `billing.entitlement_exists`, unless its row holds exactly
   that record, so running the same file again changes nothing. The script refuses the whole file,
   naming the rows, when any account already has a different row. Run it before anything writes
   rows (before `pin-trials` and before the app opens billing to its accounts).
3. **A pin** before any change of `trial.days`, `trial.startsAt` or `config.timezone`:
   `npm run pin-trials [-- --commit]` (`createPinTrialsScript(config)`, no arguments) writes the trial
   every account without a row is on, exactly as reads derive it, into a row, so the change moves no
   existing trial and applies to new accounts only. Rows written meanwhile by a change are kept; a
   second run pins nothing. The report gives `accountsWithoutRow` `before` and `after`, and `pinned`.
   `pinDerivedTrials(ctx)` (`/server`) is the same step, returning how many rows it wrote.

Both scripts take `{ clock? }` for tests, like the plan scripts.

**A payment provider** (`PaymentProvider` from the root entry) has a `name`, says whether the page
collects invoice details (`collectsInvoiceDetails`) and whether it hands requests to the owner
instead of sending the buyer to a checkout (`handsOverRequests`: billing then stores the request
before the call and makes the call once per open request), and implements
`startPayment(ctx, { plan, account, invoice, returnUrl })`, which resolves with
`{ type: "redirect", url }` (a hosted checkout; the action redirects there), `{ type: "requested" }`
(handed over, only for `handsOverRequests: true`; the page confirms) or
`Err<billing.payment_failed>`. Granting access afterwards goes through `grantPlanManually` (an
admin) or `recordPayment` (a webhook).

### Sales feed for other systems

Another system of the owner's (a lead tool that moves a contacted company to "customer", an accounting export) reads
who bought what from a read-only feed instead of each product writing its own admin endpoint. It needs
`@softure-ai/mcp-access` 0.7.11 or later (an optional peer) with `apiTokens`, and is served from its own entry, so an
app without mcp-access never loads it:

```ts
// softure.config.ts
security({ clientIp, buckets: { ...BILLING_RATE_LIMIT_BUCKETS, ...MCP_RATE_LIMIT_BUCKETS, ...API_TOKEN_RATE_LIMIT_BUCKETS } }),
billing({
  plans,
  // Optional: the account's acquisition channel, e.g. what auth's onChannel stored; null when unknown.
  getAccountChannel: async (accountId, ctx) => (await findSignupChannel(ctx, accountId)) ?? null,
}),
mcpAccess({
  serverName: "shop",
  apiTokens: { scopes: [{ name: "billing:feed", access: "read", description: { en: "Reads who bought what." } }] },
}),
```

```ts
// app/api/billing/feed/route.ts
export { billingFeedRoute as GET } from "@softure-ai/billing/feed";
// app/api/billing/plans/route.ts
export { billingPlansRoute as GET } from "@softure-ai/billing/feed";
```

- **Access:** `Authorization: Bearer <token>` with the `billing:feed` scope (`BILLING_FEED_SCOPE`), issued on the token
  page by an account that holds `billing({ adminRole })` (its role rows or `adminEmails`). `requireApiToken` counts
  the address in `api` and the token in `api-token` before anything is read. Refusals: `401 api_token_missing` or
  `api_token_invalid`, `403 api_scope_missing`, `403 forbidden` (the token's account is not a billing admin),
  `429 rate_limited`, `503 unavailable` (logged). Answers are JSON and never cached.
- **`GET /api/billing/feed?after=<cursor>&limit=<n>`:** events oldest first after the cursor (from the first one
  without it), at most `limit` (1 to 500, default 100): `200 { events, cursor, hasMore }`. Keep `cursor` and pass it
  as `after` next time; an empty page keeps the given cursor. `400 invalid_cursor` for a cursor the feed never issued,
  `400 invalid_limit`. Event ids are stable, so a consumer that lost its place re-reads from an older cursor and drops
  the ids it has.
- **`GET /api/billing/plans`:** `200 { plans: [{ id, name, price: { amount, currency }, period }] }`, so the consumer
  never hard-codes a product's prices.
- **Server functions** (`/server`) for a route of the app's own: `readBillingFeed(ctx, { after, limit })`,
  `getFeedPlans(config)`, `isBillingAdmin(ctx, userId)`.

```bash
curl -H "Authorization: Bearer $TOKEN" "https://app.example.com/api/billing/feed?limit=100"
```

```json
{
  "events": [
    {
      "id": "6f1c…",
      "type": "payment.recorded",
      "occurredAt": "2026-12-18T09:12:00.000Z",
      "accountId": "0b6e…",
      "email": "buyer@example.com",
      "planId": "yearly",
      "amount": 29900,
      "currency": "PLN",
      "provider": "stripe",
      "providerReference": "cs_live_…",
      "invoice": null,
      "endsAt": null,
      "channel": "outbound"
    }
  ],
  "cursor": "f2s",
  "hasMore": false
}
```

| `type` | When | Fields set |
| --- | --- | --- |
| `payment.recorded` | a paid checkout (`recordPayment`, the Stripe webhook), or a manual grant with a price (the admin page, `grant-plan`, a granted invoice request) | `planId`, `amount`, `currency`, `provider` (`stripe`, or `manual` with the grant's id as `providerReference`), `invoice` (`name`, `taxId`, `address`) when the grant answered an invoice request |
| `payment.refunded` | a full or partial refund (the money it newly refunds), or a revoked manual grant with a price (its price) | `planId`, `amount`, `currency`, `provider`, `providerReference` |
| `refund.failed` | a refund that failed (`failRefund`) | `planId`, `amount` (the refund's), `currency`, `provider`, `providerReference` |
| `access.granted`, `access.refunded`, `access.trial_extended` | every access change, exactly as `onAccessChanged` gets it (§10) | `planId` (null for a trial extension), `endsAt` |

Money is in the currency's minor unit; `providerReference` links a refund to its payment. `email` is the account's
current address and `channel` what `getAccountChannel` answers (one call per account and page; a throw is logged and
gives null). A trial that starts or ends is not an event: billing derives it from dates and records no change.

How it works: each change appends its events to `billing.feed_events` (§5) in its own transaction, so a refused or
repeated change appends nothing, and a refund after a payment shows both. Erasing the account (privacy, or deleting
it) takes its events out of the feed. The transfer is processor to processor: the feed hands out only what an invoice
needs, to the owner's own systems; the consumer keeps it under its own records of processing.

## 5. Migrations and tables

`migrations/0001_create_entitlements.sql` creates `billing.entitlements`:

| Column | Meaning |
| --- | --- |
| `user_id` | `uuid`, primary key, references `auth.users(id)` `ON DELETE CASCADE`. |
| `trial_ends_at` | The first instant the trial no longer covers. |
| `paid_until` | The first instant dated paid access no longer covers; NULL when never paid or revoked. Kept under lifetime (since `0003`). |
| `is_lifetime` | Paid access without an end; it wins over `paid_until`. |
| `created_at`, `updated_at` | The first change and the last one. |

**No row until something changes.** Reads never write: an account without a row gets its trial
derived from `auth.users.created_at`, `trial.days`, `trial.startsAt` and `config.timezone`, and
auth's single `onRegistered` hook stays free for the app. Accounts created before billing was
enabled are on that derived trial too, so without `trial.startsAt` or an import those older than
`trial.days` are read-only from the first read (see "Existing accounts" in §4). The first change
(`changeEntitlement`, an import, `pin-trials`) stores the derived trial end with the event applied,
so the trial end never moves when a row appears. Until then every read derives it again, so for
accounts without a row:

| Config change | Effect |
| --- | --- |
| shorter `trial.days` | every derived trial ends earlier: accounts past the new end are read-only at once |
| longer `trial.days` | every derived trial ends later: accounts whose trial had ended can write again |
| `trial.startsAt` set, moved or removed | the trial of every account created before the (old or new) floor day moves with it |
| `config.timezone` | every derived trial ends at the start of the same local day in the new zone, hours earlier or later |

Run `pin-trials` before such a change to keep existing trials where they are.

`migrations/0002_create_payments.sql` creates `billing.payments`, one row per paid provider checkout:

| Column | Meaning |
| --- | --- |
| `id` | `uuid`, primary key. |
| `user_id` | The account, references `auth.users(id)` `ON DELETE CASCADE`. |
| `provider` | The adapter's name, `stripe`. |
| `checkout_id` | The provider's checkout (`cs_...`); unique per provider: a checkout grants once. |
| `payment_id` | The provider's payment (`pi_...`) refunds name; unique per provider; NULL for a free checkout. |
| `plan_id`, `amount`, `currency` | The plan and what the provider charged, in the currency's minor unit. |
| `status`, `paid_at`, `refunded_at` | `paid` or `refunded`; a CHECK ties `refunded_at` to the status. |
| `grant_kind`, `granted_from`, `granted_until` | What the payment granted (`0003`): `period` with its start and end, or `lifetime` with no dates; all NULL for rows recorded before. A CHECK (`payments_grant_shape`) ties the dates to the kind. A partial refund moves `granted_until` back by the days it took. |
| `refunded_amount` | The total refunded so far, in the currency's minor unit (`0005`): `amount` once `refunded`, below it while `paid` (CHECK `payments_refunded_amount_by_status`). |
| `taken_back_days` | The local days refunds took from the payment's period so far (`0007`); a failed refund gives back its share. |
| `refunds_seen_at` | When Stripe took the newest charge state billing recorded (`0007`, the event's `created`); NULL before any refund. |
| `pending_refunded_amount`, `pending_refunds_seen_at` | The newest charge state billing did not apply because it reported no more than billing counted (`0009`): Stripe's raw `amount_refunded` and the event's `created`, applied by a later failure; both NULL when none is kept (CHECK `payments_pending_charge_state_shape`). |

`migrations/0003_record_payment_grants.sql` adds the grant columns and drops the CHECK that kept
`paid_until` NULL under lifetime. `migrations/0005_record_refunded_amounts.sql` adds
`refunded_amount` (set to `amount` on payments refunded before).
`migrations/0006_record_request_handover_and_prices.sql` adds `handed_over_at` (set to
`requested_at` on open requests, which were all handed over), the price columns of both manual
tables, the `expired` status and the control-character CHECKs.
`migrations/0007_record_failed_refunds.sql` adds `taken_back_days` (0 on payments refunded before:
their failure gives back no days) and `refunds_seen_at` (set to `refunded_at`, or the migration's
time, on payments with a refund), and creates `billing.refund_failures`, one row per failed refund:
`payment_id` (references `billing.payments(id)` `ON DELETE CASCADE`), `refund_id`, `amount`,
`refund_created_at`, `failed_at` (the event's `created`) and `recorded_at`, primary key
`(payment_id, refund_id)`.
`migrations/0008_record_request_handover_claims.sql` adds `handover_claimed_at`; `handed_over_at`
keeps its values, so requests from before count as handed over.
`migrations/0009_record_pending_charge_states.sql` adds `pending_refunded_amount` and
`pending_refunds_seen_at` (NULL on every payment from before: nothing was kept).

The insert, the grant and its grant columns share a transaction, as do the refund's conditional update and the change it makes,
so a delivery seen twice changes nothing. Every write takes the account first (like the privacy
erase); a refund and a manual revoke then take the entitlement before their own row, since moving
the later periods back updates other rows under that lock.

`migrations/0004_create_requests_and_grants.sql` creates the manual payments' two tables:

`billing.payment_requests`, one row per invoice request:

| Column | Meaning |
| --- | --- |
| `id`, `user_id`, `plan_id` | The request, its account (`ON DELETE CASCADE`) and the plan asked for. |
| `invoice_name`, `invoice_tax_id`, `invoice_address` | The details as typed, kept **only while the request is open**: closing it clears them (CHECK `payment_requests_details_while_open`). No control characters in new values (`0006`, CHECKs `payment_requests_invoice_*_printable`, `NOT VALID`: older rows are not rewritten). |
| `status`, `requested_at`, `closed_at` | `open`, `granted`, `dismissed` or `expired` (`0006`); a CHECK ties `closed_at` to the status. `requested_at` is the last ask. |
| `handed_over_at` | When the hand-over to the owner answered `Ok` (`0006`; since `0008`, before it the claim time): never handed over again once set. |
| `handover_claimed_at` | When an ask claimed the hand-over (`0008`); NULL when none runs, the claim failed and was released, or the hand-over answered. A claim a minute old is taken over by the next ask. |
| `amount`, `currency` | The plan's price at the last ask, in the currency's minor unit (`0006`); NULL on rows stored before. |

One open request per account and plan (partial unique index `payment_requests_one_open`): asking
again refreshes its details and time.

`billing.manual_grants`, one row per plan an admin granted:

| Column | Meaning |
| --- | --- |
| `id`, `user_id`, `plan_id` | The grant, its account (`ON DELETE CASCADE`) and the plan. |
| `request_id` | The request it answered (unique), or NULL for a grant by email. |
| `granted_by`, `revoked_by` | The admins (`ON DELETE SET NULL`). |
| `granted_at`, `grant_kind`, `granted_from`, `granted_until` | What it added, as `billing.payments` records it (CHECK `manual_grants_grant_shape`). |
| `status`, `revoked_at` | `active` or `revoked`; CHECKs tie `revoked_at` and `revoked_by` to the status. |
| `amount`, `currency` | What it was granted for (`0006`): the price its request quoted, else the plan's price when granted; NULL on rows stored before. |

`migrations/0010_record_trial_extensions_and_index_foreign_keys.sql` creates
`billing.trial_extensions`, one row per trial an admin extended:

| Column | Meaning |
| --- | --- |
| `id`, `user_id` | The extension and its account (`ON DELETE CASCADE`). |
| `extended_by` | The admin (`ON DELETE SET NULL`); NULL for one made without an admin. |
| `extended_at` | When it was extended. |
| `previous_ends_at`, `ends_at` | The trial end before and after (CHECK: later, and after `extended_at`). |

It also indexes the foreign keys `payment_requests.user_id`, `manual_grants.granted_by` and
`manual_grants.revoked_by` (partial, `IS NOT NULL`), so deleting an account or an admin does not
scan those tables; every billing foreign key now has an index that starts with its column.

`migrations/0011_create_usage.sql` creates `billing.usage`, the ledger behind `consumeUsage`:

| Column | Meaning |
| --- | --- |
| `user_id` | The account (`ON DELETE CASCADE`). |
| `meter` | The meter, kebab-case, at most 64 characters (CHECK). |
| `period`, `period_start` | `month` and the first instant of that calendar month in `config.timezone`. |
| `used` | What the account used of the meter in that period (CHECK: from 0). |
| `updated_at` | The last consumption. |

`migrations/0014_create_feed_events.sql` creates `billing.feed_events`, the sales feed's events (see "Sales feed for
other systems" in §4):

| Column | Meaning |
| --- | --- |
| `seq` | `bigint` identity, primary key: the feed's order and its cursor. Every writer takes one transaction-level advisory lock just before its insert, as the last step of its transaction, so the values become visible in order and a reader never skips one that commits late. |
| `id` | `uuid`, unique: the event's stable id. |
| `user_id` | The account (`ON DELETE CASCADE`). |
| `type` | One of the six event types (CHECK). |
| `occurred_at` | When billing recorded the change. |
| `plan_id`, `amount`, `currency`, `provider`, `provider_reference` | The money of a payment, refund or failed refund (CHECK: all set for those types). |
| `invoice_name`, `invoice_tax_id`, `invoice_address` | The invoice details of a manual payment that answered a request. |
| `ends_at` | The end of the access an access event is about. |

The migration backfills the money events already recorded (payments, refunded totals, failed refunds, priced manual
grants and their revocations) in the order they happened; access changes were never stored, so the feed has them from
the migration on.

**Free tier.** For a freemium product ("5 a month for free, more with a plan"), declare `free`:

```ts
billing({
  trial: { days: 0 }, // or a trial first: the account is free once it ends
  free: { limits: { "ai-calls": 5 } },
  plans: [{ id: "pro", name: { en: "Pro" }, price: { amount: 4900, currency: "PLN" }, period: "month", limits: { "ai-calls": 500 } }],
});
```

- An account without paid access is in state `free` once its trial ends (`{ status: "free", since, reason }`, `reason`
  `trial_ended` or `paid_ended`; without a trial, `since` is the account's start). `free` writes: `requireWriteAccess`
  and `checkWriteAccess` pass, so every route keeps its guard and only `consumeUsage` holds the account.
- A trial and paid access say what follows them: `afterEnd: "free"` (absent without a free tier). The ending notices
  and mails then say the account keeps the free plan instead of promising a loss of access; the ended mails tell the
  account it is on the free plan now.
- `AccessBadge` reads "Free" (kind `free`, tone `neutral`); `AccessNotice` shows a neutral "You are on the free plan"
  with the plan link (render it only where an upgrade offer belongs); the admin page shows the badge.
- With `free` declared no account reaches read-only, and `readOnly.limits` does not apply: billing has no operator
  restriction. Remove `free` to go back to read-only after the trial.

The primary key is `(user_id, meter, period, period_start)`, which also serves the account's
foreign key.

A grant and the request it closes share a transaction; a grant and a revoke take the account, then
the entitlement, then their row (a conditional update), the order of a refund.

**Entitlement state in SQL.** `migrations/0012_create_entitlement_state_functions.sql` creates two functions, the
stable contract for an app's own SQL: a change to the package's rules or tables keeps their names and columns, so
an app never re-implements the state machine over `billing.entitlements`. `0013` adds the free tier: a last
parameter and two columns at the end, so a query written for `0012` answers as before.

- `billing.entitlement_states(as_of timestamptz, trial_days integer, time_zone text, trial_starts_on date DEFAULT
  NULL, has_free_tier boolean DEFAULT false)`: one row per account in `auth.users`.
- `billing.entitlement_state(user_id uuid, as_of, trial_days, time_zone, trial_starts_on, has_free_tier)`: the same
  columns without `user_id` for one account; no row when no account has this id.

| Column | Meaning |
| --- | --- |
| `user_id` | The account (`entitlement_states` only). |
| `status` | `trial`, `paid`, `free` (only with `has_free_tier`) or `read_only`, as `getEntitlement()` answers at `as_of`. |
| `ends_at` | When the trial or dated paid access ends; NULL for lifetime access, the free tier and read-only. |
| `read_only_since`, `read_only_reason` | When write access ended and why (`trial_ended` or `paid_ended`); NULL unless read-only. |
| `trial_ends_at`, `paid_until`, `is_lifetime` | The record the state comes from: the stored row, or the derived trial. |
| `is_stored` | Whether the account has a row in `billing.entitlements`. |
| `free_since`, `free_reason` | When the trial or paid access ended and which (`trial_ended` or `paid_ended`); NULL unless free. |

The trial of an account without a row depends on `trial.days`, `trial.startsAt` and `config.timezone`, and the
fallback on whether `free` is declared, which the database does not know, so they are arguments. In TypeScript, `getEntitlementStatesSql(ctx, asOf?)` (`/server`)
fills them from the config (and `as_of` from the clock), so nothing is copied:

```ts
import { getEntitlementStatesSql } from "@softure-ai/billing/server";
import { sql } from "drizzle-orm";

// Accounts read-only after their trial, with no paid access on record: an offer mail.
const states = getEntitlementStatesSql(ctx);
const { rows } = await ctx.db.execute(sql`
  select u.id, u.email from auth.users u
  join ${states} s on s.user_id = u.id
  where s.status = 'read_only' and s.read_only_reason = 'trial_ended' and s.paid_until is null
`);
```

A plain SQL report passes the app's values itself, e.g. for `billing({ trial: { days: 14 } })` in Warsaw:
`select status, count(*) from billing.entitlement_states(now(), 14, 'Europe/Warsaw') group by status`. The functions
read the tables with the caller's rights; `days_left` and `is_ending` stay in TypeScript (they follow the reminder
options).

**Test fixtures.** `@softure-ai/billing/testing` (server-only, never imported by the module's runtime) writes
entitlement rows for tests; the account must exist first (`createTestAccount` from `@softure-ai/auth/testing`). Both
helpers take a billing context (`{ db, clock, config }`) or a bare database, write with an upsert (a second call
moves the account to a new state; `created_at` stays) and throw for an unknown account.

```ts
import { createTestEntitlement, setTestEntitlementState } from "@softure-ai/billing/testing";

await createTestEntitlement(ctx, { userId, paidUntil: new Date("2026-12-01T00:00:00Z") });
await createTestEntitlement(db, { userId, trialEndsAt, lifetime: true, now });
await createTestEntitlement(ctx, { userId, trialEndsAt: "2026-12-30T12:00:00.123456Z" }); // microseconds kept
await setTestEntitlementState(ctx, { userId, state: { status: "trial", days: 2 } });
await setTestEntitlementState(ctx, { userId, state: { status: "read_only", reason: "paid_ended" } });
```

- `createTestEntitlement(target, { userId, trialEndsAt?, paidUntil?, lifetime?, now? })`: without `trialEndsAt`, the
  account's derived trial with a context, or its creation (no trial left) with a bare database; `now` (the clock or
  the wall clock) is `created_at` and `updated_at`.
  `trialEndsAt` and `paidUntil` take a `Date` or an ISO 8601 string with an explicit offset and up to six fractional
  digits (`"2026-12-30T12:00:00.123456Z"`), written with `::timestamptz` so the row keeps the microseconds a `Date`
  cannot carry; the returned record has `Date` fields (cut to the millisecond). Any other string throws.
- `setTestEntitlementState(target, { userId, state, now? })`: `state` is `{ status: "trial", days? }` (default 7),
  `{ status: "paid", days? }` (default 30), `{ status: "lifetime" }`, `{ status: "read_only", reason?, days? }`
  (default `trial_ended`, 1 day ago) or `{ status: "free", reason?, days? }` (the same record: `free` under a config
  with `billing({ free })`, read-only without one); days are 24-hour days from `now`.

An app no longer needs a row at registration to keep its fixtures and SQL simple: reads derive the trial, the SQL
functions derive it the same way, and fixtures write rows through these helpers.

## 6. Environment variables

| Name | Required | Meaning |
| --- | --- | --- |
| `STRIPE_SECRET_KEY` | with `stripe()` unless `stripe({ secretKey })` | The secret API key (`sk_test_...` in the sandbox), read on every payment. |
| `STRIPE_WEBHOOK_SECRET` | when `stripeWebhookRoute` is mounted | The webhook endpoint's signing secret (`whsec_...`). |

## 7. Switches

None.

## 8. Appearance

`AccessBadge` takes `classNames` for its slots `root`, `status`, `detail`, `full`, `short` and `prefix`; the status colour
follows the state (`--sft-color-foreground` for a trial, `success` when paid, `warning` in a
reminder window, `neutral` on the free tier, `danger` when read-only; `tones` overrides any of them). It sets `data-status`, in a
reminder window `data-ending="true"` and for effectively unlimited access `data-unlimited="true"` for
app styles, and always `data-kind` (the kind, e.g. `paid-ending`) and `data-tone` (the tone after `tones`), for
end-to-end tests and an app's own tint of the whole pill (a `[data-tone="warning"]` selector, or the
`data-[tone=warning]:` variant in a `classNames.root` of the app's Tailwind). The other slots are `full` and `short` (the two texts of the `responsive` variant, swapped by
`display`) and `prefix` (`srPrefix`, visually hidden); an `unstyled` badge hides `prefix` and one of `full`/`short`
itself. `AccessNotice` takes `root`, `message` and `actions` (a wrapping row with a gap, holding the payment link and
`extraActions`) and renders the `@softure-ai/ui` `ButtonLink`; ended access uses the danger surface of `FormError`.
Both accept `unstyled`. `PricingTiles` takes `root`, `tile`, `badge`, `name`, `description`,
`priceRow`, `price`, `period`, `features`, `feature`, `featureIcon` and `action`; a featured or chosen
tile gets `--sft-border-strong` and a shadow, and sets `data-plan`, `data-featured` and
`aria-current`. `PaymentForm` and `GrantForm` take `root`, `form` and `notice`.

## 9. Copy

`billingMessages` (English, the only built-in language): `dayCount` (plural forms of a bare day count), `badge` (status names, `daysLeft` plural forms, `until`), `notice`
(the four notices, `trialEndingFree` and `paidEndingFree` for an account that keeps the free tier, `free` for the
free tier's notice, and their two link texts), `pricing` (period plural forms per unit, `lifetime`,
`featured`, `choose`, `empty`), `reminderMail` (`subject` and `body` of `trialEnding`,
`paidEnding`, `trialEnded` and `paidEnded`, and their `*Free` forms for an account that falls back to the free
tier; the link text is the notice's), `payment` (the payment page and its `heading`, the invoice form and the notices after a
hosted checkout, `checkoutSuccess` and `checkoutCancelled`), `admin` (the page's `heading`, the
grant form, `trial` for the trial form, `requests`, `history`) and `errors`. Plan names, descriptions and features come from the config, per locale. `{date}` is the last day of access in
the app's locale and time zone, `{count}` the days left. Override them with
`billing({ messages: { en: { notice: { choosePlan: "See plans" } } } })`; `getBillingMessages(config)` (`/next`
or `/server`) returns the copy in the app's locale with those overrides merged over the defaults.

**Formatters** (`/ui`), for components and the app's own sentences. Dates take the app's locale and time zone; an end
is the first instant without access, so the `*LastDay` forms print the day before an end at midnight:

| Function | Output (en) | Use |
|---|---|---|
| `formatDay(instant, locale, timezone)` | `October 3, 2026` | when something happened, a first day of access |
| `formatLastDay(end, locale, timezone)` | `October 16, 2026` | the last day with access |
| `formatShortDay(instant, locale, timezone)` | `10/03/2026` (`03.10.2026` in de) | the numeric form of `formatDay` |
| `formatShortLastDay(end, locale, timezone)` | `10/16/2026` (`16.10.2026` in de) | the numeric form of `formatLastDay` |
| `formatDaysLeft(days, locale, messages)` | `5 days left` | the badge's sentence (`badge.daysLeft`) |
| `formatDayCount(days, locale, messages)` | `5 days` | a bare count (`dayCount`): "Trial ends in 5 days" |
| `formatPeriod(period, locale, messages)` | `per 3 months` | how long one payment lasts (`pricing.period`) |

```ts
import { getBillingMessages } from "@softure-ai/billing/next";
import { formatDayCount } from "@softure-ai/billing/ui";

const messages = getBillingMessages(config);
if (entitlement.status === "trial") {
  line = `Trial ends in ${formatDayCount(entitlement.daysLeft, config.locale, messages)}`;
}
```

The client components (`PaymentForm`, `TrialForm`, `GrantForm`, `AccountLookup`) take their `locale` from the prop, then from the nearest
`UiLocaleProvider` of `@softure-ai/ui`, then `en`, so an app that mounts the provider once can leave the prop out.
Server components (`PricingTiles`, `AccessBadge`, `AccessNotice`) cannot read the provider and keep a required `locale`.

## 10. Hooks

`manual({ onRequest(request, ctx) })` receives every invoice request (plan, account, invoice
details, return URL) and resolves with `Ok` once handed over, or an `Err` the buyer sees as
`billing.payment_failed`. Mailing the request to the operator with the buyer as the reply-to
(`@softure-ai/mailing` 0.1.10 or later) lets the operator answer the buyer with "Reply":

```ts
payment: manual({
  onRequest: async (request, ctx) => {
    const sent = await sendMail(ctx, { to: OPERATOR, replyTo: request.account.email, subject: `Invoice request: ${request.plan.id}`, text: describeRequest(request) });
    return sent.ok ? ok() : err(sent.error);
  },
}),
```

`billing({ onAccessChanged(event, ctx) })` is called once per change of access that billing records, after its
transaction committed, with the context the change ran with:

| `change` | Called by | `planId` | `endsAt` |
| --- | --- | --- | --- |
| `granted` | `grantPlanManually`, `grantPaymentRequest`, `grantLifetimeManually` (the admin page, the `grant-plan` script), `recordPayment` (a paid checkout, the Stripe webhook), `failRefund` when it gives access back | the plan's id (`LIFETIME_GRANT_PLAN_ID` for lifetime access granted without a plan) | paid access' end after the change; null for lifetime access |
| `refunded` | `revokeManualGrant` (the admin page, the `revoke-grant` script), `refundPayment` (a full or partial refund, the Stripe webhook), `failRefund` when a kept refund applies | the refunded grant's or payment's plan | paid access' end after the change; null when none is left (or lifetime access stays) |
| `trial_extended` | `extendTrialManually` (the admin page, the `extend-trial` script) | null | the new trial end |

The event also carries `accountId` and `entitlement` (where the account stands after the change, as `getEntitlement`
returns it). A refusal, a repeated webhook delivery and an unknown payment call nothing; so do the low-level
`grantPlan`, `changeEntitlement` and `importEntitlement`, which run inside the caller's transaction and record nothing.
The hook may read the change through `ctx.db` (it is committed; called with a `ctx` whose `db` is the app's own open
transaction, it runs after the function's work but before the app commits). A throw or a rejection is logged as
`@softure-ai/billing: onAccessChanged failed for a "<change>" change: <error name>` (never the message or the account)
and the change still answers as done, so the hook is for side effects that may be lost, such as analytics:

```ts
billing({
  onAccessChanged: async ({ accountId, change, planId }) => {
    await captureServerEvent({ distinctId: accountId, event: `plan_${change}`, properties: { planId } });
  },
}),
```

## 11. GDPR

- Export: the account's entitlement row (`trialEndsAt`, `paidUntil`, `isLifetime`, `createdAt`,
  `updatedAt`), or `entitlement: null` for an account without one, its payments oldest first
  (`provider`, `checkoutId`, `paymentId`, `planId`, `amount`, `currency`, `status`, `paidAt`,
  `refundedAt`, `refundedAmount`, `grantKind`, `grantedFrom`, `grantedUntil`), the refunds of them that
  failed (`paymentId`, `refundId`, `amount`, `refundCreatedAt`, `failedAt`), its invoice requests (`planId`, the
  invoice details while open, `amount`, `currency`, `status`, `requestedAt`, `closedAt`) and the
  plans granted to it by hand (`planId`, `grantedAt`, the grant, `status`, `revokedAt`, `amount`,
  `currency`) and the trials extended for it by hand (`extendedAt`, `previousEndsAt`, `endsAt`).
  Which admin granted, revoked or extended is the admin's data and stays out of the account's export.
  Its usage ledger, oldest month first (`meter`, `period`, `periodStart`, `used`, `updatedAt`).
  Its sales feed events, oldest first (`type`, `occurredAt`, `planId`, `amount`, `currency`, `provider`,
  `providerReference`, the invoice details, `endsAt`).
- Deletion: the row, the payments (their failed refunds with them), the requests, the manual grants, the trial extensions, the usage ledger and the sales feed events, and the foreign keys remove
  them with the account too; an erased admin's id is cleared from the grants and extensions they made.
  Stripe keeps its own record of each payment (the controller's accounting record there).
- Reminder mail: what was sent is in `mailing.deliveries` under a recipient key (never the
  address) and a scope naming the account id and the end; mailing keeps that ledger after an account
  is deleted (see its README §11), when the id no longer points at anyone.
- Retention: invoice details are personal data the app needs only until the request is handled,
  so granting or dismissing it erases them, and `expireStaleRequests` erases them from a request
  nobody asked again for in `requests.expireAfterDays` days (30 by default). The sales feed keeps the invoice details of a
  granted request for the system that issues the invoice, until the account is erased. What `onRequest` delivered (the mail to the owner) and
  the issued invoice are the app's and the owner's own records.

## 12. Limitations

- A refund that reaches the app before its checkout (Stripe does not order events) finds no
  payment and is not retried.
- A failed refund gives back a share of the days refunds took, not the exact days that refund took
  at its time: under `pro_rata` a failed completing refund may give back a day more or less than it
  took, while failures that undo every refund give back exactly what was taken. Payments refunded
  before migration `0007` recorded no taken days, so their failure gives back the status and the
  amount only. Times are Stripe's whole seconds: a refund created in the second of a charge state
  counts as included in it.
- A new refund kept until a late failure explains it (see "Failed refunds") takes back its share
  of the days unused when that failure arrives, not when Stripe reported the refund, as a late
  `charge.refunded` delivery would. A state reported before migration `0009` was not kept.
- The charge's currency is not compared with the payment's: a Checkout payment has one charge, in
  the session's currency.
- A dated manual grant keeps its length when a refund or a revoke takes back another period.
- A refund of a period moves the dated end back by local days; a `grant { until }` an app applies
  by hand with an end inside the stack is not a period of its own and shifts with it.
- A payment recorded before migration `0003` has no grant: its refund revokes all paid access.
- The Stripe adapter is tested with a stubbed `fetch`, with signed webhook fixtures, and in the example app against a
  local fake Stripe (checkout, payment, webhook and refund; `e2e/billing-checkout.fake-stripe.spec.ts`). No test
  calls Stripe's own service. Only the card flow is paid end to end; BLIK and Przelewy24 are not.
- A grant through `grantPlan` (or a raw `changeEntitlement`, an import) is not recorded: it is not
  in the history and cannot be revoked; the `grant-plan` and `grant-lifetime` scripts record theirs.
- The owner hears of an open request once: a buyer who corrects the details later changes the
  admin page, not the mail already sent. Two asks at once for the same plan hand over once; if that
  hand-over fails, the other ask has already answered "sent", and the next ask retries.
- A hand-over cut off after its claim (the process stopped while `onRequest` ran) is handed over
  by the first ask a minute later; an ask within that minute answers "sent" without one. If the
  owner's mail did go out before the stop (or `onRequest` answered but recording it failed), the
  retry mails again: after a crash the hand-over is at least once.
- The admin page lists up to 50 open requests and 100 entries of each source in a history; there
  is no paging.
- The write guard is per action: a read-only account can still call a write the app did not guard.
- There is no operator restriction: with `free` declared no account is read-only, and a misbehaving free account is
  held only by its limits.
- Reminder mail is plain text with a minimal HTML body unless the app passes `buildMail`, and it
  uses the app's locale (accounts have none of their own).
- No history of entitlement changes beyond grants: a row holds the current state; provider
  payments and manual grants are stored, trial extensions and raw events are not.
