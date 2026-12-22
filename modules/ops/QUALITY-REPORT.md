# Security report

<!-- softure-quality-review format 1 -->

A read-only security review of `modules/ops` (@softure-ai/ops) at one commit (`@softure-ai/quality-review`). Each run replaces this
file; the format is documented in the package README, "Report format".

| Field | Value |
| --- | --- |
| Date | 2026-12-22T06:13:10Z |
| Commit | `26ecc10258a53b825a17fe40f9cc1450976165b5` |
| Focus | security |
| Scope | `modules/ops` (@softure-ai/ops) |
| Model | claude-opus-5-5 |
| Cost | 0.5632 USD of a 15.00 USD budget |
| Tokens | input 16, output 7903, cache read 361985, cache write 66534 |
| Turns | 21 |
| Files read | 15 |
| Status | complete |
| Findings | 0 critical, 1 warning, 2 suggestion |
| Ignored | 0 |

## Coverage

| Scenario | Status | Files | Note |
| --- | --- | --- | --- |
| auth-session | no surface | `modules/ops/src/server/health-response.ts`, `modules/ops/src/next/route.ts` | Searched modules/ops/src for session, cookie and oauth: ops has no sign-in, sessions or credential endpoints. Both of its routes (health, build info) are public and anonymous. |
| oauth-flow | no surface | - | Searched modules/ops/src for oauth, authorize, token and redirect: no authorization server or OAuth client in this package. |
| token-scope | no surface | `modules/ops/src/index.ts` | No MCP tools, API keys or token checks in modules/ops. The module only registers the public health route (index.ts manifest). |
| webhook-verification | no surface | - | Searched modules/ops/src for webhook and signature: no inbound webhook receivers. |
| command-injection | traced | `modules/ops/src/next-config/with-build-info.ts`, `modules/ops/src/scripts/ops-script.ts`, `modules/ops/recipes/initdb/01-roles.sql`, `modules/ops/recipes/existing-database.sql` | The only process call is execFileSync('git', ['rev-parse','HEAD']) with an argument list and no shell input. The ops-script CLI validates argv through a regex and the script's zod schema and reads secret files without a shell. The SQL recipes build their DDL with format(%I/%L) and psql :"var" quoting. |
| ssrf | no surface | `modules/ops/src/server/health-database.ts` | No fetch or HTTP client in modules/ops/src. The only outbound connection is the database pool, opened from the config's DATABASE_URL, which the operator sets. |
| csrf | traced | `modules/ops/src/next/route.ts`, `modules/ops/src/next/build-info-route.ts` | Both routes are GET handlers with no input. They only read state (a select 1 and environment values), so nothing changes state cross-site. |
| rate-limit | traced | `modules/ops/src/server/health-response.ts`, `modules/ops/src/server/health.ts`, `modules/ops/src/server/build-info.ts`, `modules/ops/src/server/health-database.ts` | On Node the health route is bounded by single flight and a pool of two connections. On Workers it runs per request with no bound (finding). The build info route only reads the environment. |
| secrets | traced | `modules/ops/src/server/health.ts`, `modules/ops/src/server/health-response.ts`, `modules/ops/src/scripts/ops-script.ts`, `modules/ops/src/server/build-info.ts`, `modules/ops/README.md` | Health failures log only errorLogLabel or a result code, and the response is status-only by default. The ops-script CLI prints database errors as class and SQLSTATE and never prints secret values. The only credential URLs are in test fixtures (fake credentials to an unreachable host) and the README's ${VAR} placeholders. |
| runtime-hardening | traced | `modules/ops/README.md`, `modules/ops/recipes/initdb/01-roles.sql`, `modules/ops/recipes/existing-database.sql` | The Dockerfile recipe runs as a non-root user and its note tells operators to pin the base image. The compose snippet lacks capability and privilege hardening (suggestion). The role recipes give least privilege, but existing-database.sql can hand the superuser-run event trigger function to the migrator (warning). |

## Critical

None.

## Warnings

### QR-3d0cd3cc: existing-database.sql can make the migrator the owner of the superuser-run event trigger function

- Severity: warning
- Category: security
- Rule: runtime-hardening
- Location: `modules/ops/recipes/existing-database.sql:78`
- Symbol: `existing-database.sql`
- Problem: Attack path: 01-roles.sql creates public.softure_keep_ledgers_read_only() (line 92) without SECURITY DEFINER, so it runs as whoever issues the DDL, and it gives the migrator CREATE on public (line 73). The routine loop in existing-database.sql (lines 78-88) hands every routine outside SOFTURE_APP_SCHEMAS to the migrator, so an operator who sets SOFTURE_APP_SCHEMAS without `public` (README section 'Existing database' invites listing the app's own schemas) makes the migrator own that function. Whoever holds the migrator's credentials (the migrate container's DATABASE_URL) can then CREATE OR REPLACE it, and the next CREATE TABLE by the superuser runs the attacker's body with superuser rights.
- Impact: A leaked migrator URL becomes full control of the Postgres cluster, which is exactly what the two-role recipe is meant to prevent.
- Fix: Leave the event trigger function out of the ownership transfer (filter on its name or on `pg_event_trigger` dependencies, or always skip `public.softure_keep_ledgers_read_only`). Better still, create it in a schema only the superuser owns and REVOKE CREATE on that schema from the migrator.

## Suggestions

| ID | Category | Rule | Location | Symbol | Title | Problem | Impact | Fix |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| QR-c7d44ef6 | security | runtime-hardening | `modules/ops/README.md:349` | `Container recipe` | The compose recipe's app and migrate services drop no capabilities and allow privilege gain | The compose snippet in the 'Container recipe' section (lines 349-363) defines the migrate and app services with only image, command, environment and depends_on. It has no `cap_drop: [ALL]`, no `security_opt: [no-new-privileges:true]` and no `read_only: true` with a tmpfs for the cache. Operators copy this recipe. | A compromised Node process keeps Docker's default capability set and can use setuid binaries in the image, which gives an attacker more than the service needs. | Add `cap_drop: [ALL]`, `security_opt: ["no-new-privileges:true"]` and `read_only: true` (with a tmpfs for /tmp and .next/cache) to both services in the snippet, matching what softure-deploy init writes. |
| QR-cf492b9c | security | rate-limit | `modules/ops/src/server/health-response.ts:35` | `createHealthResponse` | On Workers the public health route runs a database query for every request, with no single flight and no limit | Attack path: an outsider floods GET /api/health on a Cloudflare Workers deploy → createHealthResponse takes the isWorkersRuntime() branch at line 35 and calls checkHealth directly, skipping checkHealthOnce → every request runs `select 1` plus every module check (health.ts line 30 and 59-62). The README's claim that 'a flood of probes costs one query per check at a time' holds only on Node. | Each anonymous request costs database queries and check work, so a flood can load the app's database through an endpoint the README presents as bounded. | Bound health on Workers too. For example, cache the last report for a short TTL (a second or two) in the isolate, or rate-limit the route at the edge, and correct the README's single-flight statement for Workers. |
