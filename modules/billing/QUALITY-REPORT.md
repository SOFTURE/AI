# Security report

<!-- softure-quality-review format 1 -->

A read-only security review of `modules/billing` (@softure-ai/billing) at one commit (`@softure-ai/quality-review`). Each run replaces this
file; the format is documented in the package README, "Report format".

| Field | Value |
| --- | --- |
| Date | 2026-12-22T06:12:46Z |
| Commit | `26ecc10258a53b825a17fe40f9cc1450976165b5` |
| Focus | security |
| Scope | `modules/billing` (@softure-ai/billing) |
| Model | claude-opus-5-5 |
| Cost | 0.8945 USD of a 15.00 USD budget |
| Tokens | input 40, output 6005, cache read 1494973, cache write 95052 |
| Turns | 28 |
| Files read | 17 |
| Status | complete |
| Findings | 0 critical, 0 warning, 0 suggestion |
| Ignored | 0 |

No findings: the review found nothing to report at this commit.

## Coverage

| Scenario | Status | Files | Note |
| --- | --- | --- | --- |
| auth-session | no surface | `modules/billing/src/next/actions.ts`, `modules/billing/src/next/context.ts` | Billing has no sign-in, session, cookie or password reset code. It gets the session from @softure-ai/auth/next (requireUser, authorizeRole, requireRole). Grep found no cookie or session handling in modules/billing/src. |
| oauth-flow | no surface | - | No authorization server, redirect URI, PKCE or client registration code in modules/billing. Grep for oauth, redirect_uri and code_verifier found nothing; the only redirects go to Stripe Checkout URLs or the app's own routes. |
| token-scope | traced | `modules/billing/src/feed/routes.ts`, `modules/billing/src/server/sales-events.ts`, `modules/billing/src/next/actions.ts`, `modules/billing/src/next/pages.tsx`, `modules/billing/src/server/requests.ts`, `modules/billing/src/server/privacy.ts` | Both feed routes run requireApiToken with the billing:feed scope and then check from the database that the token's account holds adminRole, before the strictly checked query. Every admin server action calls authorizeRole before reading the form, BillingAdminPage calls requireRole, and startPaymentAction takes the account from the session, never from the form. |
| webhook-verification | traced | `modules/billing/src/next/route.ts`, `modules/billing/src/stripe-webhook.ts`, `modules/billing/src/server/payments.ts` | stripeWebhookRoute caps the raw body and verifies the HMAC-SHA256 over the raw payload with timingSafeEqual and a 300-second timestamp window before JSON.parse runs. Handling is idempotent through UNIQUE(provider, checkout_id) / UNIQUE(provider, payment_id) in 0002 and PRIMARY KEY(payment_id, refund_id) in 0007, and refunds through the stored refunded total. Errors answer bare status codes and log only error labels. |
| command-injection | no surface | `modules/billing/src/scripts/plan-scripts.ts` | No child_process, spawn, exec or ssh import in modules/billing. Grep found none. The ops scripts take arguments through zod strictObject and only write to the database. |
| ssrf | traced | `modules/billing/src/stripe.ts`, `modules/billing/src/server/plans.ts`, `modules/billing/src/manual.ts` | The only outbound request goes to the Stripe API base from config (default api.stripe.com). It uses core's requestJson with no redirect followed, a 10-second timeout and no-store. The return URL is built from config.appOrigin and the configured route, and the checkout URL in the answer must be HTTPS, or loopback only when apiBase is itself loopback. No URL from user input or a webhook payload is ever fetched. |
| csrf | traced | `modules/billing/src/next/actions.ts`, `modules/billing/src/next/route.ts`, `modules/billing/src/feed/routes.ts` | Every state change that a cookie can reach is a Next server action, and Next checks the Origin against the host. The webhook needs a signature and does not use cookies, and the feed routes are read-only GETs that need a bearer token. No GET handler changes state. |
| rate-limit | traced | `modules/billing/src/server/plans.ts`, `modules/billing/src/server/setup.ts`, `modules/billing/src/feed/routes.ts`, `modules/billing/src/next/route.ts` | startPayment uses the billing-payment bucket (5 per hour, keyed by account id from the session, so no client header can change the key) before the Stripe call or the onRequest hand-over. Startup fails if the bucket is missing. The feed routes rely on requireApiToken's per-address and per-token buckets. The Stripe webhook has no limit on purpose and is guarded by a body cap and the signature. |
| secrets | traced | `modules/billing/src/stripe.ts`, `modules/billing/src/next/route.ts`, `modules/billing/src/next/actions.ts`, `modules/billing/src/server/sales-events.ts` | Stripe keys are read from the environment and never logged. Logged Stripe errors carry only type and code, and every other log line uses errorLogLabel, a plan id or a checkout id, with no email or invoice data. Grep for sk_live, sk_test_ and whsec_ values found no committed key. The package ships no .env files. |
| runtime-hardening | no surface | - | modules/billing ships no Dockerfile, compose file, workflow or host configuration. A Glob for Dockerfile*, *.yml, *.yaml and .env* under modules/billing matched only module.json. Deployment lives outside this package. |

## Critical

None.

## Warnings

None.

## Suggestions

None.
