# Security report

<!-- softure-quality-review format 1 -->

A read-only security review of `modules/connections` (@softure-ai/connections) at one commit (`@softure-ai/quality-review`). Each run replaces this
file; the format is documented in the package README, "Report format".

| Field | Value |
| --- | --- |
| Date | 2026-12-22T06:13:09Z |
| Commit | `26ecc10258a53b825a17fe40f9cc1450976165b5` |
| Focus | security |
| Scope | `modules/connections` (@softure-ai/connections) |
| Model | claude-opus-5-5 |
| Cost | 0.9164 USD of a 15.00 USD budget |
| Tokens | input 32, output 7379, cache read 1190329, cache write 106117 |
| Turns | 36 |
| Files read | 29 |
| Status | complete |
| Findings | 0 critical, 0 warning, 1 suggestion |
| Ignored | 0 |

## Coverage

| Scenario | Status | Files | Note |
| --- | --- | --- | --- |
| auth-session | traced | `modules/connections/src/next/route.ts`, `modules/connections/src/next/actions.ts`, `modules/connections/src/server/flow.ts`, `modules/connections/src/next/pages.tsx`, `modules/connections/src/next/context.ts` | The module has no sign-in, sessions or password reset of its own; it relies on auth's authorizeRole and getCurrentUser. I traced the callback and every server action: each one checks the session's role or the user's identity before reading the form, and the callback refuses a signed-out user. |
| oauth-flow | traced | `modules/connections/src/server/flow.ts`, `modules/connections/src/server/options.ts`, `modules/connections/src/server/token-client.ts`, `modules/connections/src/options.ts`, `modules/connections/src/user-oauth/client.ts`, `modules/connections/src/user-oauth/state.ts`, `modules/connections/src/user-oauth/provider.ts`, `modules/connections/migrations/0003_add_owner_and_subject.sql`, `modules/connections/src/next/route.ts` | The module is an OAuth client. State is 32 random bytes and only its sha256 is stored. The state is deleted on use and bound to created_by (and owner_id when ownOnly). PKCE S256 uses a sealed verifier. The redirect URI comes from appOrigin. Reserved authorize params are refused, endpoints must be https, and the token client follows no redirects. returnPath and accountReturnPath are checked by a regex so they stay same-origin paths. |
| token-scope | traced | `modules/connections/src/server/store.ts`, `modules/connections/src/server/credentials.ts`, `modules/connections/src/server/tokens.ts`, `modules/connections/src/server/request.ts`, `modules/connections/src/next/tokens.ts`, `modules/connections/src/server/list.ts`, `modules/connections/src/server/privacy.ts`, `modules/connections/src/user-oauth/secrets.ts`, `modules/connections/src/github-app/client.ts`, `modules/connections/src/github-app/jwt.ts` | Every read and write goes through resolveOwner/whereConnection, so app and user rows never mix. Ciphertexts are bound by AAD to provider, account and owner. The own-connection actions always use the session's user id. The GitHub App helpers expose the user-token installation check as the proof of ownership. |
| webhook-verification | no surface | - | I found no webhook receiver: Grep for webhook and signature headers over modules/connections/src returned nothing. The only inbound route is the OAuth callback. |
| command-injection | traced | `modules/connections/src/cli/run.ts`, `modules/connections/src/server/rotate.ts` | The CLI only generates a key (with a validated id) and re-seals rows through drizzle. Nothing imports child_process, execa, spawn or ssh. |
| ssrf | traced | `modules/connections/src/server/token-client.ts`, `modules/connections/src/server/request.ts`, `modules/connections/src/github-app/client.ts`, `modules/connections/src/user-oauth/client.ts` | Every outbound URL comes from app config or code (tokenUrl, revokeUrl, apiUrl, the app's own requestWithConnection URL). Nothing comes from a request or provider payload, and calls go through core's requestJson with no redirects followed. |
| csrf | traced | `modules/connections/src/next/actions.ts`, `modules/connections/src/next/route.ts`, `modules/connections/src/server/flow.ts` | State changes are Next server actions, which get Next's origin check and verify the role or user from the session. The GET callback only consumes a state that the same signed-in user created, so a cross-site callback cannot connect someone else's grant. |
| rate-limit | traced | `modules/connections/src/next/actions.ts`, `modules/connections/src/server/flow.ts`, `modules/connections/src/next/route.ts` | Admin actions need panelRole. The callback makes an outbound call only for a valid state of the caller's own. startOwnConnectionAction is open to any signed-in user and has no per-user limit; that is the one finding. |
| secrets | traced | `modules/connections/src/server/crypto.ts`, `modules/connections/src/server/tokens.ts`, `modules/connections/src/server/store.ts`, `modules/connections/src/testing/keyring.ts`, `modules/connections/src/cli/run.ts`, `modules/connections/src/next/pages.tsx` | Log lines carry only ids, codes and statuses, and errors are logged by kind only. Credentials are sealed with AES-256-GCM. The panel gets views without secrets. The only key material in the repository is the test keyring derived from fixed ids, and no env files are committed. |
| runtime-hardening | no surface | - | modules/connections ships no Dockerfile, compose file, host config or CI workflow. Glob over the package root lists only package.json, module.json, tsconfig files, docs and SQL migrations. |

## Critical

None.

## Warnings

None.

## Suggestions

| ID | Category | Rule | Location | Symbol | Title | Problem | Impact | Fix |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| QR-59c64c3c | security | rate-limit | `modules/connections/src/next/actions.ts:121` | `startOwnConnectionAction` | Any signed-in user can start unlimited own-connection authorizations, each writing a pending state row | Attack path: any signed-in user (no role needed) posts the startOwnConnectionAction server action in a loop → actions.ts:121-130 only checks getCurrentUser and that the provider is a user provider, then calls startAuthorization → flow.ts:50-61 inserts a new oauth_states row for every call. Nothing limits how many pending authorizations one user may hold within the 10-minute stateTtlMinutes window, and the only cleanup is the delete of expired rows. | A single account can grow connections.oauth_states without bound and add a write load to the database. This is a resource-exhaustion nuisance, not a data exposure. | Rate-limit startOwnConnectionAction per user, for example with the repository's rate limiter. Or cap the pending rows per created_by in startAuthorization by deleting the user's older pending states for the same provider and account before inserting the new one. |
