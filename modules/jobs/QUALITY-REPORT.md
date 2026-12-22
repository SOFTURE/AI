# Security report

<!-- softure-quality-review format 1 -->

A read-only security review of `modules/jobs` (@softure-ai/jobs) at one commit (`@softure-ai/quality-review`). Each run replaces this
file; the format is documented in the package README, "Report format".

| Field | Value |
| --- | --- |
| Date | 2026-12-22T06:13:13Z |
| Commit | `26ecc10258a53b825a17fe40f9cc1450976165b5` |
| Focus | security |
| Scope | `modules/jobs` (@softure-ai/jobs) |
| Model | claude-opus-5-5 |
| Cost | 0.6885 USD of a 15.00 USD budget |
| Tokens | input 30, output 6069, cache read 846840, cache write 79518 |
| Turns | 27 |
| Files read | 19 |
| Status | complete |
| Findings | 0 critical, 0 warning, 0 suggestion |
| Ignored | 0 |

No findings: the review found nothing to report at this commit.

## Coverage

| Scenario | Status | Files | Note |
| --- | --- | --- | --- |
| auth-session | no surface | `modules/jobs/src/next/job-status-route.ts`, `modules/jobs/src/next/jobs-change-route.ts` | The jobs module has no sign-in, session cookie, password reset or credential endpoint: the status and change routes call the app's own getOwnerId/isAllowed session check, and the panel uses the app's panelGuard from @softure-ai/auth. A Grep for cookie/session handling finds only these delegations. |
| oauth-flow | no surface | - | No OAuth, redirect_uri, PKCE, authorization code or client registration code anywhere in modules/jobs/src (the file list under modules/jobs/src covers queues, worker, admin and the status routes only). |
| token-scope | traced | `modules/jobs/src/next/job-status-route.ts`, `modules/jobs/src/server/own-jobs.ts`, `modules/jobs/src/next/actions.ts`, `modules/jobs/src/next/pages.tsx`, `modules/jobs/src/server/admin.ts`, `modules/jobs/src/next/panel-rows.ts`, `modules/jobs/src/next/jobs-change-route.ts`, `modules/jobs/src/next/context.ts` | The status route's GET and DELETE check the owner in the SQL itself (and(eq(id), eq(ownerId))), so another user's job answers not_found, and the answer never carries the payload. Every admin action checks panelGuard.authorizeRole on the server before it reads the form, with no guard meaning everything is refused, and the page calls requireRole/notFound. Panel rows are built field by field and leave the payload out. |
| webhook-verification | no surface | - | The module has no inbound webhook receiver. 'webhook.stripe' shows up only as an example origin string in enqueue.ts and the README, and Grep for signature/webhook handlers in modules/jobs/src finds no route. |
| command-injection | no surface | `modules/jobs/src/worker/health.ts`, `modules/jobs/src/worker/process.ts` | Grep for child_process, spawn, exec( and ssh in modules/jobs/src found nothing. The only file-system effect is the health file write/rm at a path the app configures. |
| ssrf | traced | `modules/jobs/src/react/use-job-status.ts`, `modules/jobs/src/workers/scheduled.ts` | The only fetch calls are the browser hooks, which call the app's own relative route (/api/jobs/<encoded id>). The server side makes no outbound request; handlers and hooks belong to the app, and the Workers database URL comes from the Worker's env. |
| csrf | traced | `modules/jobs/src/next/actions.ts`, `modules/jobs/src/next/job-status-route.ts`, `modules/jobs/src/next/jobs-change-route.ts` | State changes go only through Next server actions (Next's built-in origin check plus the role check) and the status route's DELETE, which is off by default and owner-scoped, and which a cross-site form cannot send without a CORS preflight. The GET routes only read. |
| rate-limit | traced | `modules/jobs/src/next/job-status-route.ts`, `modules/jobs/src/next/jobs-change-route.ts`, `modules/jobs/src/next/actions.ts`, `modules/jobs/src/server/enqueue.ts` | The module has no public or credential endpoint. Its routes refuse callers without a session and each answers with one indexed read. The admin actions are behind the admin role, and enqueueing is a server-side library call bounded by dedup keys and input limits. |
| secrets | traced | `modules/jobs/src/server/logger.ts`, `modules/jobs/src/server/error-code.ts`, `modules/jobs/src/workers/scheduled.ts`, `modules/jobs/src/server/tick.ts`, `modules/jobs/src/server/round.ts`, `modules/jobs/src/worker/run-job-worker.ts`, `modules/jobs/src/worker/process.ts` | The console logger reduces the error field to errorLogLabel (class name and SQLSTATE), and last_error holds only dotted codes. The raw error.message in scheduled.ts:80 and process.ts:99 is reached only by configuration errors: every database failure in tick, round and the worker loop is caught and logged through the label. |
| runtime-hardening | no surface | - | modules/jobs ships no Dockerfile, compose file, CI workflow or host config: a Glob of modules/jobs outside src found no files. The worker image and service come from @softure-ai/deploy. |

## Critical

None.

## Warnings

None.

## Suggestions

None.
