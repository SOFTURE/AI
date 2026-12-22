# Security report

<!-- softure-quality-review format 1 -->

A read-only security review of `modules/security` (@softure-ai/security) at one commit (`@softure-ai/quality-review`). Each run replaces this
file; the format is documented in the package README, "Report format".

| Field | Value |
| --- | --- |
| Date | 2026-12-22T06:13:29Z |
| Commit | `26ecc10258a53b825a17fe40f9cc1450976165b5` |
| Focus | security |
| Scope | `modules/security` (@softure-ai/security) |
| Model | claude-opus-5-5 |
| Cost | 1.0548 USD of a 15.00 USD budget |
| Tokens | input 34, output 9983, cache read 1389895, cache write 115408 |
| Turns | 36 |
| Files read | 26 |
| Status | complete |
| Findings | 0 critical, 0 warning, 0 suggestion |
| Ignored | 0 |

No findings: the review found nothing to report at this commit.

## Coverage

| Scenario | Status | Files | Note |
| --- | --- | --- | --- |
| auth-session | no surface | `modules/security/src/server/identify.ts`, `modules/security/src/server/rate-limit.ts` | The package has no sign-in, session, cookie or password-reset code (Grep for session\|cookie\|oauth\|bearer over modules/security/src matched only comments). It only gives the rate limiter that credential endpoints elsewhere call. |
| oauth-flow | no surface | `modules/security/src/csp.ts`, `modules/security/src/headers.ts` | There is no authorization server, redirect URI handling, PKCE or client registration. The only OAuth mentions are comments explaining why the CSP leaves out form-action. |
| token-scope | no surface | `modules/security/src/server/index.ts` | There are no MCP tools, API keys or bearer-token routes. The server entry only exports rate-limit, webhook, guarded-request and CSP-report helpers. |
| webhook-verification | traced | `modules/security/src/server/webhook.ts`, `modules/security/src/signed-request.ts`, `modules/security/src/server/webhook-deliveries.ts`, `modules/security/src/read-small-body.ts`, `modules/security/migrations/0002_create_webhook_deliveries.sql` | handleWebhook reads the capped raw bytes and checks the HMAC with a constant-time byte compare before parsing anything. It records the delivery id, plus a hash of the signed body when the id comes from a header, in the same transaction as the handler's work. Errors log only the error kind and answer with a code. verifySignedRequest enforces a timestamp window; the replay within that window and replays after retention are documented. |
| command-injection | no surface | - | No child_process, execa, spawn or ssh2 anywhere in modules/security/src (Grep). |
| ssrf | traced | `modules/security/src/server/public-address.ts`, `modules/security/src/server/guarded-request.ts`, `modules/security/src/server/guarded-get.ts`, `modules/security/src/server/guarded-page.ts`, `modules/security/src/server/guarded-download.ts`, `modules/security/src/server/guarded-fetch.ts` | Traced sendGuardedRequest, fetchGuardedPage, downloadGuardedFile and createGuardedFetch. Each checks scheme, credentials, port and IP literals, and checks every resolved address against the RFC 6890 list plus IPv6 global unicast. On Node the check runs inside the socket's lookup, so DNS rebinding does not get through. Every redirect hop is checked again, and there is one deadline plus a size cap on the decompressed body. |
| csrf | traced | `modules/security/src/server/csp-report.ts`, `modules/security/src/csp.ts` | The only state-changing endpoints are the CSP report route and the webhook route. Neither uses cookies or authenticates by session: the report route is rate-limited and only collects data, and the webhook route is authenticated by HMAC. |
| rate-limit | traced | `modules/security/src/server/rate-limit.ts`, `modules/security/src/server/identify.ts`, `modules/security/src/client-ip.ts`, `modules/security/src/client-ip-env.ts`, `modules/security/src/options.ts`, `modules/security/src/server/options.ts`, `modules/security/src/server/csp-report.ts` | consumeRateLimit is one atomic upsert with a capped counter. identifyClient refuses unidentified clients by default, and IPv6 clients are keyed by subnet. Each resolver trusts only edge-set headers: X-Forwarded-For is read from the right, a list in a single-address header is refused, and edgeProofIp compares the proof in constant time. The CSP report handler identifies the client and consumes the limit before reading the capped body. |
| secrets | traced | `modules/security/src/server/webhook.ts`, `modules/security/src/server/rate-limit.ts`, `modules/security/src/server/identify.ts` | The two console.error calls log only errorLogLabel (the error name and SQLSTATE), which I checked in foundation/core/src/safe-error.ts. Subjects are stored as SHA-256 prefixes. The only secrets in the package are test placeholders under tests/, and none is a live credential. |
| runtime-hardening | no surface | - | The package ships no Dockerfile, compose file, host configuration or CI workflow (Glob over modules/security found only src, tests, migrations and module.json). |

## Critical

None.

## Warnings

None.

## Suggestions

None.
