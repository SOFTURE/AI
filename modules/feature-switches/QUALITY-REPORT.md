# Security report

<!-- softure-quality-review format 1 -->

A read-only security review of `modules/feature-switches` (@softure-ai/feature-switches) at one commit (`@softure-ai/quality-review`). Each run replaces this
file; the format is documented in the package README, "Report format".

| Field | Value |
| --- | --- |
| Date | 2026-12-22T06:12:45Z |
| Commit | `26ecc10258a53b825a17fe40f9cc1450976165b5` |
| Focus | security |
| Scope | `modules/feature-switches` (@softure-ai/feature-switches) |
| Model | claude-opus-5-5 |
| Cost | 0.4181 USD of a 15.00 USD budget |
| Tokens | input 22, output 4252, cache read 436430, cache write 49137 |
| Turns | 24 |
| Files read | 18 |
| Status | complete |
| Findings | 0 critical, 0 warning, 0 suggestion |
| Ignored | 0 |

No findings: the review found nothing to report at this commit.

## Coverage

| Scenario | Status | Files | Note |
| --- | --- | --- | --- |
| auth-session | traced | `modules/feature-switches/src/next/actions.ts`, `modules/feature-switches/src/next/pages.tsx`, `modules/auth/src/next/current-user.ts` | The package has no sign-in, cookie or reset flow of its own. Both the panel page (requireRole → notFound) and setSwitchAction (authorizeRole before reading the form) take the user and role from auth's session lookup, which is cached once per request, and never from client input. |
| oauth-flow | no surface | - | The Glob of modules/feature-switches lists no OAuth, authorization-server or client-registration code. The package only reads auth's session and role. |
| token-scope | traced | `modules/feature-switches/src/next/actions.ts`, `modules/feature-switches/src/server/switches.ts`, `modules/feature-switches/src/server/reader.ts`, `modules/feature-switches/src/server/privacy.ts` | The package has no API tokens or MCP tools. The only write path, setSwitchAction, needs panelRole, and setSwitch refuses names that are not declared. The privacy helpers and the switch reader take a userId or name only from trusted internal callers. |
| webhook-verification | no surface | - | The file list of modules/feature-switches shows no webhook receiver or route handler. The only entry points are one server page and one server action. |
| command-injection | no surface | - | Nothing in the package's src/ runs a process or opens SSH: per the Glob and the files read, it only queries the database through Drizzle with parameters. |
| ssrf | no surface | - | No fetch or outbound request appears in the package's sources (all of src/ was read except contract, schema and messages). Its only I/O is the configured database. |
| csrf | traced | `modules/feature-switches/src/next/actions.ts`, `modules/feature-switches/src/ui/switch-panel.tsx`, `modules/feature-switches/src/next/index.ts` | The only state change is the Next server action setSwitchAction. It is reached by POST, which Next checks for Origin/Host, and it is gated by the role check. Pages and GET paths only read. |
| rate-limit | traced | `modules/feature-switches/src/next/actions.ts`, `modules/feature-switches/src/server/health.ts`, `modules/feature-switches/src/next/is-enabled.ts` | There are no public or credential endpoints. The only write is admin-only, the health probe runs `select ... limit 0`, and isEnabled reads once per request through React cache. |
| secrets | traced | `modules/feature-switches/src/server/env-override.ts`, `modules/feature-switches/src/server/switches.ts`, `modules/feature-switches/src/next/actions.ts`, `modules/feature-switches/src/next/panel-rows.ts` | Logs name only the environment variable, never its value. Database errors are logged through errorLogLabel (error name and SQLSTATE) and returned as safeError codes. A Grep for credentials found only test fixtures (example.com users and a dummy localhost URL). |
| runtime-hardening | no surface | - | The Glob of modules/feature-switches shows no Dockerfile, compose file, CI workflow or host configuration. The package ships only library code and one SQL migration. |

## Critical

None.

## Warnings

None.

## Suggestions

None.
