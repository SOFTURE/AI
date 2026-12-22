# Security report

<!-- softure-quality-review format 1 -->

A read-only security review of `modules/privacy` (@softure-ai/privacy) at one commit (`@softure-ai/quality-review`). Each run replaces this
file; the format is documented in the package README, "Report format".

| Field | Value |
| --- | --- |
| Date | 2026-12-22T06:13:02Z |
| Commit | `26ecc10258a53b825a17fe40f9cc1450976165b5` |
| Focus | security |
| Scope | `modules/privacy` (@softure-ai/privacy) |
| Model | claude-opus-5-5 |
| Cost | 0.8526 USD of a 15.00 USD budget |
| Tokens | input 42, output 7415, cache read 1237389, cache write 91335 |
| Turns | 34 |
| Files read | 22 |
| Status | complete |
| Findings | 0 critical, 0 warning, 0 suggestion |
| Ignored | 0 |

No findings: the review found nothing to report at this commit.

## Coverage

| Scenario | Status | Files | Note |
| --- | --- | --- | --- |
| auth-session | traced | `modules/privacy/src/next/actions.ts`, `modules/privacy/src/server/self-service.ts`, `modules/privacy/src/next/session-cookie.ts`, `modules/privacy/src/next/reauthentication.ts`, `modules/privacy/src/ui/delete-account-form.tsx`, `modules/auth/src/server/register.ts` | Traced the deletion re-authentication path. The user comes from the session; the checkbox is checked, then the per-account limit is counted, then either the password (isCurrentPassword) or a provider sign-in that opened this very session within the window (findRecentProviderSignIn, matched by token hash, user and expiry) is required. After deletion the session cookie is cleared with auth's attributes. The one weakness is the email-keyed consents an unverified account address reaches, reported under missing-authorization. |
| oauth-flow | no surface | - | The privacy package has no authorization server, token endpoint or client registration. It only posts to auth's oidcSignInAction from the delete form. Grep for oauth, token and redirect_uri in modules/privacy/src found nothing beyond that. |
| token-scope | traced | `modules/privacy/src/next/route.ts`, `modules/privacy/src/server/collect.ts`, `modules/privacy/src/server/consents-contributor.ts`, `modules/privacy/src/server/consents.ts` | No MCP tools or API tokens. The export route and the delete action take the user id only from getCurrentUser, never from the request. The consent read functions are server-side library calls with no route of their own. |
| webhook-verification | no surface | - | No webhook receiver in modules/privacy: Grep for webhook, signature and Bearer in modules/privacy/src found nothing, and the only route is the GET export. |
| command-injection | traced | `modules/privacy/src/scripts/copy-account-script.ts`, `modules/privacy/src/server/copy-account.ts` | No child_process, spawn or ssh in the package. The copy-account ops script passes its arguments through zod and only builds SQL. Identifiers are quoted by quote(), values are parameters, and the only sql.raw type names come from the operator's source catalog (format_type). |
| ssrf | no surface | - | No fetch or HTTP client in modules/privacy/src (Grep for fetch( found nothing). The only outbound connections are the operator-supplied database URLs of the copy-account ops script. |
| csrf | traced | `modules/privacy/src/next/actions.ts`, `modules/privacy/src/next/route.ts`, `modules/privacy/src/next/pages.tsx` | The deletion is a Next server action, which gets Next's Origin check, and it also needs the password or a fresh provider sign-in. The GET export only reads and answers no-store, so a cross-site page cannot read it. |
| rate-limit | traced | `modules/privacy/src/server/rate-limits.ts`, `modules/privacy/src/server/self-service.ts`, `modules/privacy/src/index.ts` | The export (5 per hour) and the deletion (5 per 15 minutes) are counted per account id, not by a client header, before any work. assertPrivacyBuckets refuses to run when the buckets are not configured. |
| secrets | traced | `modules/privacy/src/server/email-key.ts`, `modules/privacy/src/server/erase.ts`, `modules/privacy/src/server/collect.ts`, `modules/privacy/src/next/actions.ts`, `modules/privacy/src/next/route.ts`, `modules/privacy/src/scripts/copy-account-script.ts` | Logs carry only contributor ids, error codes and errorLogLabel, and responses only safeError codes. SOFTURE_EMAIL_KEY_SECRET is read from the environment and never logged. The copy script marks from and to as secrets. The values in tests are placeholders. |
| runtime-hardening | no surface | - | modules/privacy ships no Dockerfile, compose file, workflow or host config: a Glob for Dockerfile, *.yml and .env* in modules/privacy returned only the SQL migration. |

## Critical

None.

## Warnings

None.

## Suggestions

None.
