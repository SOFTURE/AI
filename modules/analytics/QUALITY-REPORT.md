# Security report

<!-- softure-quality-review format 1 -->

A read-only security review of `modules/analytics` (@softure-ai/analytics) at one commit (`@softure-ai/quality-review`). Each run replaces this
file; the format is documented in the package README, "Report format".

| Field | Value |
| --- | --- |
| Date | 2026-12-22T06:12:50Z |
| Commit | `26ecc10258a53b825a17fe40f9cc1450976165b5` |
| Focus | security |
| Scope | `modules/analytics` (@softure-ai/analytics) |
| Model | claude-opus-5-5 |
| Cost | 0.5525 USD of a 15.00 USD budget |
| Tokens | input 22, output 5668, cache read 536668, cache write 66347 |
| Turns | 24 |
| Files read | 19 |
| Status | complete |
| Findings | 0 critical, 1 warning, 0 suggestion |
| Ignored | 0 |

## Coverage

| Scenario | Status | Files | Note |
| --- | --- | --- | --- |
| auth-session | no surface | `modules/analytics/src/next/channel.ts`, `modules/analytics/src/index.ts` | The package has no sign-in, session, cookie or reset flow. It only gives auth onRegistered hooks (attributeRegistration, countFunnelStep), which read a channel from Referer and write no credential. |
| oauth-flow | no surface | `modules/analytics/src/index.ts` | There is no OAuth, authorization-server or client-registration code in modules/analytics/src. The manifest mounts only the proxy piece and the funnel route. |
| token-scope | no surface | `modules/analytics/src/next/route.ts`, `modules/analytics/src/server/endpoint.ts` | There are no MCP tools, API keys or bearer tokens. The only route is the anonymous funnel endpoint. It refuses `server` steps through findPublicStep, and its data has no owner. |
| webhook-verification | no surface | `modules/analytics/src/server/endpoint.ts` | There is no inbound webhook receiver. The only POST is the browser beacon: its body is capped at 256 bytes by readSmallBody, and it answers 204 or 503 without echoing anything. |
| command-injection | no surface | `modules/analytics/src/jobs/index.ts` | A Grep found no child_process, exec or spawn in modules/analytics/src. The job handler only runs pruneFunnelCounts through Drizzle. |
| ssrf | traced | `modules/analytics/src/proxy/index.ts`, `modules/analytics/src/server/channel.ts`, `modules/analytics/src/client/channel-keeper.ts` | The package makes no server-side fetch (Grep found no fetch). Redirect building was traced: tag() sets the target's pathname and search on a configured or own origin, carry() adds a tag only to first-party Locations, and tagPath refuses `//` and `/\\` paths. Each check holds. |
| csrf | traced | `modules/analytics/src/server/endpoint.ts`, `modules/analytics/src/next/route.ts`, `modules/analytics/src/ui/funnel-beacon.tsx` | The only state change is the anonymous counter increment, which uses no cookies and has no account effect. The GET pixel counts by design (documented). The Sec-Fetch-Site and Referer filter is a noise filter only, as the code comments say. |
| rate-limit | traced | `modules/analytics/src/server/endpoint.ts`, `modules/analytics/src/server/funnel.ts`, `modules/analytics/src/options.ts` | The funnel endpoint has no rate limit (finding reported). The daily channelCap only bounds how many rows a day can add; it does not limit the request rate. |
| secrets | traced | `modules/analytics/src/server/funnel.ts`, `modules/analytics/src/next/route.ts`, `modules/analytics/src/next/channel.ts`, `modules/analytics/src/server/endpoint.ts` | Error logs use errorLogLabel instead of driver errors, because those carry query parameters. Error responses have no body. The module has no environment variables, and there are no env, key or pem files under modules/analytics. |
| runtime-hardening | no surface | - | A Glob found no Dockerfile, compose file, environment file or key under modules/analytics. The package ships no production stack. |

## Critical

None.

## Warnings

### QR-70af12ed: The public funnel endpoint writes to the database on every request and has no rate limit

- Severity: warning
- Category: security
- Rule: rate-limit
- Location: `modules/analytics/src/server/endpoint.ts:53`
- Symbol: `countBeacon`
- Problem: Attack path: an outsider sends GET or POST requests to /api/analytics/funnel in a loop, with a forged `Referer` set to the app's origin and no `Sec-Fetch-Site` header. readVisit (line 109) accepts the request, and countStep (line 68) calls recordFunnelStepQuietly. recordFunnelStep (server/funnel.ts:59-83) then runs an INSERT … ON CONFLICT with a count(distinct) subquery for each request. The header comment at lines 19-22 says the missing rate limit is on purpose, but AGENTS.md requires public endpoints to be rate-limited.
- Impact: Anyone can inflate every pixel and beacon step without limit, which makes the funnel statistics worthless, and can keep the database busy with one write per request.
- Fix: Put a rate limit in front of the route that needs no stored visitor address, for example a global or per-step token bucket held in memory or in @softure-ai/security's limiter keyed by step. Or record the decision as an accepted exception to the AGENTS.md rule.

## Suggestions

None.
