# Security report

<!-- softure-quality-review format 1 -->

A read-only security review of `modules/metering` (@softure-ai/metering) at one commit (`@softure-ai/quality-review`). Each run replaces this
file; the format is documented in the package README, "Report format".

| Field | Value |
| --- | --- |
| Date | 2026-12-22T06:12:19Z |
| Commit | `26ecc10258a53b825a17fe40f9cc1450976165b5` |
| Focus | security |
| Scope | `modules/metering` (@softure-ai/metering) |
| Model | claude-opus-5-5 |
| Cost | 0.3844 USD of a 15.00 USD budget |
| Tokens | input 12, output 3643, cache read 215499, cache write 53685 |
| Turns | 18 |
| Files read | 15 |
| Status | complete |
| Findings | 0 critical, 0 warning, 0 suggestion |
| Ignored | 0 |

No findings: the review found nothing to report at this commit.

## Coverage

| Scenario | Status | Files | Note |
| --- | --- | --- | --- |
| auth-session | no surface | `modules/metering/module.json`, `modules/metering/src/index.ts` | The manifest declares no routes or mounts (`routes: {}`, `mount: []`). The package has no sign-in, session, cookie or password code; the README says the app does all authorization. |
| oauth-flow | no surface | `modules/metering/src/index.ts` | No OAuth, redirect, PKCE or client registration code anywhere in modules/metering/src. |
| token-scope | traced | `modules/metering/src/server/spend.ts`, `modules/metering/src/server/limits.ts`, `modules/metering/src/server/rates.ts`, `modules/metering/src/server/options.ts` | There are no MCP tools or API routes. The exported ledger functions (reserve, settle, release, getSpend, setBudgetLimit and the rest) take the app's context directly, and the README says the app authorizes callers, for example who may change budgets. No code in the repository depends on the package, so no route exposes these functions without a check. |
| webhook-verification | no surface | `modules/metering/module.json` | No webhook receivers. The adapters in src/server/adapters.ts are in-process hooks (llm onUsage, footage onCharge), not HTTP endpoints. |
| command-injection | no surface | `modules/metering/src/jobs/index.ts` | No child_process, spawn, exec or ssh code in modules/metering/src. The only job is the prune job, which runs a parameterized delete that zod validates. |
| ssrf | no surface | `modules/metering/src/server/adapters.ts` | No fetch, http or URL handling anywhere in the package. The adapters only write charges to the database. |
| csrf | no surface | `modules/metering/module.json` | No routes or server actions. Changing a budget limit is a library call, so any CSRF protection belongs to the app's form. |
| rate-limit | no surface | `modules/metering/module.json`, `modules/metering/src/server/rates.ts` | No public endpoints. getChargeRate caps `latest` at 1000, and the attribute filters limit name and value lengths. |
| secrets | traced | `modules/metering/src/server/spend.ts`, `modules/metering/src/server/limits.ts`, `modules/metering/src/server/privacy.ts`, `modules/metering/src/server/health.ts`, `modules/metering/migrations/0001_create_charges.sql`, `modules/metering/migrations/0003_create_budget_limits.sql` | The package reads no environment variables and holds no secrets. Error messages name the operation, provider id and bounds, but not account ids or attribute values. The GDPR export and delete cover account_id and updated_by. All SQL, including the attribute filter and groupBy, goes through drizzle sql template parameters. |
| runtime-hardening | no surface | - | The package ships no Dockerfile, compose file, host configuration or workflow. It is an npm library. |

## Critical

None.

## Warnings

None.

## Suggestions

None.
