# Security report

<!-- softure-quality-review format 1 -->

A read-only security review of `modules/waitlist` (@softure-ai/waitlist) at one commit (`@softure-ai/quality-review`). Each run replaces this
file; the format is documented in the package README, "Report format".

| Field | Value |
| --- | --- |
| Date | 2026-12-22T06:13:14Z |
| Commit | `26ecc10258a53b825a17fe40f9cc1450976165b5` |
| Focus | security |
| Scope | `modules/waitlist` (@softure-ai/waitlist) |
| Model | claude-opus-5-5 |
| Cost | 0.7059 USD of a 15.00 USD budget |
| Tokens | input 28, output 7280, cache read 808242, cache write 79705 |
| Turns | 25 |
| Files read | 18 |
| Status | complete |
| Findings | 0 critical, 1 warning, 0 suggestion |
| Ignored | 0 |

## Coverage

| Scenario | Status | Files | Note |
| --- | --- | --- | --- |
| auth-session | traced | `modules/waitlist/src/next/actions.ts`, `modules/waitlist/src/server/signups.ts`, `modules/waitlist/src/server/confirmation-token.ts`, `modules/waitlist/src/next/confirm-page.tsx` | There is no sign-in or session. The credential-like flow is the double opt-in link. Its token is 32 random bytes, stored only as a sha256 hash and checked for shape before lookup. The link expires, it is replaced when a new request comes in, it is matched under a row lock, and only a POST confirms it. The page sets referrer=same-origin so the token does not leak to other sites. |
| oauth-flow | no surface | - | Grep for oauth, authorization and Bearer in modules/waitlist finds only a comment in actions.ts. The package has no authorization server or OAuth client. |
| token-scope | traced | `modules/waitlist/src/server/privacy.ts`, `modules/waitlist/src/server/unsubscribe.ts` | There are no API or MCP tokens. The privacy contributor resolves the userId that privacy passes in to that account's own email and touches only that row. `withdrawWaitlistConsents` acts on the recipient key that mailing has already verified. |
| webhook-verification | no surface | - | Grep for webhook in modules/waitlist finds nothing. The only inbound flows are the two server actions. |
| command-injection | no surface | - | Grep for child_process, execa, spawn and ssh in modules/waitlist finds nothing. The import script only reads a JSON file that the operator names. |
| ssrf | traced | `modules/waitlist/src/server/confirmation-mail.ts` | The package makes no outbound fetch. The confirmation link is built on config.appOrigin, and `isConfirmationPath` limits the app's rewrite to the same origin, the confirm path and the same token. |
| csrf | traced | `modules/waitlist/src/next/actions.ts`, `modules/waitlist/src/next/confirm-page.tsx` | Both state changes are Next server actions, which go through Next's Origin check, and neither uses cookies. Opening the confirm page with GET changes nothing; confirming needs the form POST. |
| rate-limit | traced | `modules/waitlist/src/server/signups.ts`, `modules/waitlist/src/server/setup.ts`, `modules/waitlist/src/next/actions.ts` | `joinWaitlist` spends the per-client `waitlist` bucket before any check, and the per-address `waitlist-email` bucket (a hashed subject key) before it writes or sends mail. `confirmSignup` spends the client bucket before the token lookup. `assertWaitlistSetup` refuses a config without both buckets. The client key comes from security's `identifyClient`. |
| secrets | traced | `modules/waitlist/src/next/actions.ts`, `modules/waitlist/src/jobs/confirmation-mail-job.ts`, `modules/waitlist/src/server/confirmation-mail.ts`, `modules/waitlist/src/server/import.ts`, `modules/waitlist/src/scripts/import-signups-script.ts`, `modules/waitlist/src/server/welcome-mail.ts` | Logs carry only `errorLogLabel` kinds and error codes, never tokens or addresses. The client gets `safeError` codes. Import refusals name row numbers only. The package has no committed env files or keys. |
| runtime-hardening | no surface | - | modules/waitlist holds only package.json, module.json, the tsconfigs, the docs, src and migrations (Glob of the package root). It ships no Dockerfile, compose file, CI workflow or host config. |

## Critical

None.

## Warnings

### QR-05504bb9: With unsubscribeLinkOnSuccess, anyone who signs up an address that is not on the list yet gets that address's permanent signed unsubscribe link

- Severity: warning
- Category: security
- Rule: other-security
- Location: `modules/waitlist/src/next/actions.ts:83`
- Symbol: `joinWaitlistAction`
- Problem: Attack path: with `unsubscribeLinkOnSuccess` on and double opt-in off, an outsider submits the public form with a victim's address that is not on the waitlist yet. `joinNow` (signups.ts:189-198) inserts the row and returns `isNew: true`, so line 83 sets `isCreated`. `getUnsubscribeUrl` (lines 88-91) then calls mailing's `buildUnsubscribeLinks` (mailing unsubscribe-link.ts:129-136) and returns the victim's signed recipient key in the response. The signature is an HMAC of the key with no expiry, and the same query also works on the one-click route. Nothing checks that the person at the form controls the mailbox.
- Impact: The attacker keeps a credential that never expires and can, at any time, put the victim on mailing's suppression list, which covers all of the app's list mail (not only the waitlist), and withdraw their recorded consents. The README says nobody receives the link of an address they typed but do not own, which is not true for a new address.
- Fix: Hand out the unsubscribe link only after control of the mailbox is proven: refuse `unsubscribeLinkOnSuccess` unless `doubleOptIn` is on and return the link from the confirmation instead. Otherwise, drop it from the join answer and rely on the link in the welcome mail.

## Suggestions

None.
