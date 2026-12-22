# Security report

<!-- softure-quality-review format 1 -->

A read-only security review of `modules/mailing` (@softure-ai/mailing) at one commit (`@softure-ai/quality-review`). Each run replaces this
file; the format is documented in the package README, "Report format".

| Field | Value |
| --- | --- |
| Date | 2026-12-22T06:13:23Z |
| Commit | `26ecc10258a53b825a17fe40f9cc1450976165b5` |
| Focus | security |
| Scope | `modules/mailing` (@softure-ai/mailing) |
| Model | claude-opus-5-5 |
| Cost | 1.1220 USD of a 15.00 USD budget |
| Tokens | input 42, output 8268, cache read 1656358, cache write 125032 |
| Turns | 31 |
| Files read | 22 |
| Status | complete |
| Findings | 0 critical, 0 warning, 0 suggestion |
| Ignored | 0 |

No findings: the review found nothing to report at this commit.

## Coverage

| Scenario | Status | Files | Note |
| --- | --- | --- | --- |
| auth-session | traced | `modules/mailing/src/server/unsubscribe-link.ts`, `modules/mailing/src/server/suppressions.ts`, `modules/mailing/src/next/route.ts`, `modules/mailing/src/next/page-submit.ts`, `modules/mailing/src/next/actions.ts`, `modules/mailing/src/next/pages.tsx`, `modules/mailing/src/next/admin-page.tsx`, `modules/mailing/src/next/admin-actions.ts` | The package has no sign-in or sessions of its own. Its credential is the signed unsubscribe link: an HMAC-SHA256 with domain separation, a 32-character minimum secret, a shape check and a constant-time compare over the current and previous secret before any database write. The admin page and the cancel action both go through the app's panelGuard role check and refuse when no guard is configured. |
| oauth-flow | no surface | `modules/mailing/src/providers/gmail.ts` | There is no authorization server, redirect or consent flow. gmail() only uses an access token the app supplies through getAccessToken or replaceRejectedToken (Grep for redirect_uri, code_verifier and authorize found nothing in src/). |
| token-scope | no surface | `modules/mailing/src/next/admin-actions.ts` | There are no MCP tools or API-token routes in the package. The only privileged write is cancelOutreachAction, which checks the panel role through panelGuard.authorizeRole before it reads the form. |
| webhook-verification | no surface | `modules/mailing/src/deliverability/unpack.ts`, `modules/mailing/src/deliverability/xml.ts` | The package has no inbound webhook receiver: the app hands DMARC reports to ingestDmarcReport as bytes. Unpacking caps the output size with maxOutputLength, and the XML reader refuses any DOCTYPE and limits nesting depth. |
| command-injection | traced | `modules/mailing/src/providers/smtp.ts`, `modules/mailing/src/deliverability/smtp-probe.ts`, `modules/mailing/src/address.ts`, `modules/mailing/src/server/validate-mail.ts`, `modules/mailing/src/mime.ts`, `modules/mailing/src/attachments.ts` | Nothing runs child_process. For SMTP command and header injection: to and replyTo exclude all whitespace, so no CR or LF; subjects and header values refuse line breaks; header names are RFC 5322 tokens; filenames refuse control characters; DATA is dot-stuffed; STARTTLS is required before AUTH. Every socket has a timeout. |
| ssrf | traced | `modules/mailing/src/deliverability/verify-address.ts`, `modules/mailing/src/deliverability/smtp-probe.ts`, `modules/mailing/src/providers/gmail.ts`, `modules/mailing/src/providers/smtp.ts` | Gmail and SMTP endpoints come only from config. The optional SMTP probe connects to the MX or A host of an untrusted address with no check for private ranges and no address pinning (reported). |
| csrf | traced | `modules/mailing/src/next/route.ts`, `modules/mailing/src/next/actions.ts`, `modules/mailing/src/next/admin-actions.ts`, `modules/mailing/src/next/pages.tsx` | The one-click POST is authorized by the link signature, not by cookies, as RFC 8058 requires. GET only redirects to the page and changes nothing. The admin cancel is a Next server action, protected by Next's Origin check and the role guard. |
| rate-limit | traced | `modules/mailing/src/next/route.ts`, `modules/mailing/src/server/suppressions.ts` | The one-click route has no per-IP limit on purpose (documented at route.ts lines 7-11). Each request costs one HMAC check and one idempotent insert, and the body read is capped at 8 KB. This is not reported as a finding. |
| secrets | traced | `modules/mailing/src/server/send-mail.ts`, `modules/mailing/src/cli/run.ts`, `modules/mailing/src/providers/smtp.ts`, `modules/mailing/src/providers/gmail.ts`, `modules/mailing/src/next/route.ts`, `modules/mailing/src/next/page-submit.ts` | Every log line holds only the provider, a code, field names and attachment types and sizes. Errors are logged with errorLogLabel, the CLI masks addresses, and Drizzle's query text is dropped. A Grep for key or secret patterns found no committed secrets. |
| runtime-hardening | no surface | - | modules/mailing ships no Dockerfile, compose file, CI workflow or env file (Glob over modules/mailing for Dockerfile*, *.yml, .env*, *.pem and *.key). |

## Critical

None.

## Warnings

None.

## Suggestions

None.
