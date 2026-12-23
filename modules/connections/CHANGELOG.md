# Changelog

Newest first. Each version lists what changed for an app that uses `@softure-ai/connections`. When an app has run a
version in production, the version gets a line `verified in: <app>@<commit>` ([docs/05](../../docs/05-adoption-playbook.md),
"Definition of done").

## Unreleased

- Every outbound call sends a `User-Agent` (issue #1964): the GitHub App calls, the GitHub user code exchange, and the
  OAuth token, refresh and revoke calls (module and `/user-oauth`). Before, none was sent, so on a runtime whose
  `fetch` adds none (Cloudflare Workers) GitHub answered every call with 403. The default is `softure-ai-connections`
  (exported as `DEFAULT_USER_AGENT`); `userAgent` in the module options, the `/github-app` call options and the
  `/user-oauth` call options names the app's own. `requestWithConnection` adds the module's `userAgent` only when the
  caller's headers carry none.
- Testing: `createFakeGithubApp` and `createFakeOAuthProvider` answer 403 to a request without a `User-Agent`, as
  GitHub does; `fake.calls.lastUserAgent` records the last one. A test that calls a fake's `fetch` by hand sends one.
- Migrate: an app that wrapped `fetch` to add a `User-Agent` on Workers can drop the wrapper, or keep it (a header the
  caller sets wins on `requestWithConnection`; elsewhere pass `userAgent`).
- A rejected action (the network drops mid-submit, a stale action after a deploy) no longer crashes
  `ConnectionsPanel` to the error boundary: Connect, the key form and Disconnect show the generic `core.unexpected`
  error under the connection and report the cause with `console.error`; the key form keeps a typed username (never a
  password or key). `ConnectionFormState` may carry `username`, which fills the field again. Needs `@softure-ai/ui`
  0.3.14 (`useGuardedActionState`). Migrate: update `@softure-ai/ui` to `^0.3.14`.

## 0.8.0

- **`@softure-ai/connections/user-oauth`**: OAuth 2.0 connections that belong to the app's own users (each user
  connects their own account at a provider, one grant per user kept by the app beside its records):
  `defineUserOAuthProvider`, `createUserOAuthState` and `hashUserOAuthState` (a one-time state stored as its hex
  sha256, and a PKCE verifier), `createCodeChallenge`, `buildUserAuthorizationUrl`, `exchangeUserCode`,
  `refreshUserAccessToken` (`connections.user_oauth_reconnect_required` on `invalid_grant`, the new refresh token of a
  rotating provider), `revokeUserGrant` (RFC 7009 or a bearer POST) and `sealUserSecret` / `openUserSecret` (bound to
  the user, the provider and an optional connection name). Stateless, Workers-safe, no table or configuration.
- A token answer's own identifiers (`account_id`, `uid`) reach the grant as `fields`; a field named like a token or a
  secret never does.
- `createFakeOAuthProvider` serves the user flow: `fake.user.definition` and `fake.user.client`, `answerFields`, and
  `revokeStyle: "bearer"`.
  - Migrate: nothing.

## 0.7.0

- **Connections each signed-in user owns**: a provider with `owner: "user"` keeps one connection per user (Dropbox,
  Google Drive, any per-user OAuth), connected from the app's own page with `startOwnConnectionAction` and
  `disconnectOwnAction` (any signed-in user; the owner is always the session's user) and read with
  `listOwnConnections(userId)`. Every call that names a connection takes `ownerId` (`getAccessToken`,
  `requestWithConnection`, `downloadWithConnection`, `replaceRejectedToken`, `disconnect`, …); a missing or misplaced
  owner answers the new `connections.wrong_owner`. The callback route serves any signed-in user for their own
  authorizations and lands them on the provider's `returnPath` (required for a user provider) or `accountReturnPath`.
  Owned rows are sealed with their owner, never listed on the admin panel, exported (`ownConnections`) and deleted
  with the user (`deletedConnections`). `subjectField` keeps the provider's account id as `subject`.
- **`keysEnv`**: the keyring's variable, for an app that already keeps one under its own name.
- `completeAuthorization` answers its target (`provider`, `accountId`, `ownerId`) on success, and on a failure after
  the state was found; hook events (`onReconnectRequired`, `onConnectionChanged`) carry `ownerId`.
- `createFakeOAuthProvider`'s `consent` takes `tokenFields`, extra fields of the exchange's answer.
  - Migrate: run `softure migrate` (0003 adds `owner_id` and `subject`, nullable, and splits the unique key). Code
    that compares `completeAuthorization`'s value, a hook event or an export with `toEqual` sees the new fields.

## 0.6.0

- **`createFakeGithubApp` serves repository contents** through the git data API, for an app that reads a user's
  repository with an installation token: a repository input takes `files` (the default branch's head), and
  `commitFiles` and `rewriteHistory` push a new head. It answers `GET /repos/{owner}/{repo}/commits/{branch or sha}`,
  `/git/trees/{sha}` (with `?recursive=1`, folders as `tree` entries, git's own blob ids), `/git/blobs/{sha}` (raw with
  `application/vnd.github.raw`, base64 JSON otherwise) and `/compare/{base}...{head}` (`ahead`, `identical` or
  `diverged`; a moved file is a rename), only to a live token of an installation that reaches the repository.
  `calls.contents` counts them.
  - Migrate: nothing.

## 0.5.0

- **`@softure-ai/connections/github-app`**: the calls an app needs when its own users connect a GitHub App
  installation (each user's installation id kept by the app, which it is not a secret): `createGithubAppJwt` (RS256
  with WebCrypto, from the PKCS#1 key GitHub hands out or PKCS#8), `getGithubAppInstallation`,
  `createGithubInstallationToken` (narrowed by `repositoryIds` and `permissions`), `listGithubInstallationRepositories`,
  `exchangeGithubUserCode` and `listGithubUserInstallationRepositories` (the proof that an installation id from a
  redirect belongs to the signed-in user). Stateless, Workers-safe, failures as `connections.github_app_*` codes with
  the status and `retryAfterSeconds` (`GithubAppResult<T>`); nothing needs the module's tables or configuration.
- **`createFakeGithubApp`** in `@softure-ai/connections/testing`: installations, the install redirect to the setup URL,
  the App's JWT checked against its own key, installation tokens, uninstall, suspend, outages and rate limits; a user
  token is resolved by the test (`resolveUserId`), for example through auth's fake GitHub. `privateKey` hands it the
  key an app under test reads from its environment (an end-to-end stack in another process).
  - Migrate: nothing.

## 0.4.2

- Runs on Cloudflare Workers (runtime-providers RP-7): the manifest lists `runtimes: ["node", "workers"]` and the
  entries `.`, `./server`, `./next`, `./ui` are declared Workers-safe (`softure.workers`). Request-path code reaches the database through
  `@softure-ai/db/request` (db `^0.1.15`); the CLI keeps the root entry.
  - Migrate: nothing.

## 0.4.1

- **Dependencies:** `zod` ^4.6.7 (was ^4.6.5), so a fresh install takes the fixed zod release.

## 0.4.0

- `onConnectionChanged(event, ctx)` (#945), a hook beside `onReconnectRequired`, runs after a connection is
  `connected`, `reconnected` or `disconnected` (with `revoked`), and after an OAuth callback that failed once its
  authorization was found (`connect_failed` with `code`, the provider taken from the pending authorization).
  `event` carries `provider`, `accountId`, `kind`, `actorId` and `at`, never a credential. A hook that throws is
  logged by kind. Every such change also writes one `console.info` line (`@softure-ai/connections: connection
  <change> provider=… account_id=… kind=… actor_id=…`). Types `ConnectionChangedEvent`, `ConnectionChange`,
  `OnConnectionChangedHook`.
- `disconnect(ctx, { provider, accountId?, actorId? })` takes the actor (null when omitted); `disconnectAction`
  passes the signed-in admin.
  - Migrate: optional. An app that wraps `completeConnectionRoute`, `saveCredentialAction` or `disconnectAction` to
    record admin actions drops the wrappers and sets `onConnectionChanged` (or reads the log line). No database
    migration.

- A failed token refresh says what the provider answered (#936). `connections.refresh_failed` and
  `connections.client_rejected` from `getAccessToken`, `replaceRejectedToken`, `getCredentialHeader`,
  `requestWithConnection` and `downloadWithConnection` are now a `ConnectionsRefreshFailure` with `httpStatus`
  (null for a network failure or timeout) and `oauthError` (the OAuth `error` code, null when there was none). Every
  failed refresh, `invalid_grant` included, logs one warn line (`provider`, `account_id`, `http_status`,
  `oauth_error`, `code`) and stores the status and code in the new columns `last_error_http_status` and
  `last_error_oauth_error`; the connections page shows them beside the last problem (new copy keys
  `details.lastErrorDetail`, `details.httpStatus`, `details.oauthError`). `ConnectionView` gains
  `lastErrorHttpStatus` and `lastErrorOAuthError`. The fake provider of `/testing` gains the failures
  `invalid_request` and `unavailable_without_body`. Never a response body, error description or token.
  - Migrate: run `softure migrate` (migration `0002_add_last_error_detail.sql`, nullable columns only). Code that
    reads only `result.error` needs no change; to log or show the cause, narrow on the code and read `httpStatus`
    and `oauthError`. An app with its own translation adds the three copy keys (the English ones apply until then).

- The token state survives the rollback of the caller's transaction (#935). `getAccessToken`, `replaceRejectedToken`,
  `reportCredentialRejected`, `requestWithConnection` and `downloadWithConnection` called with a transaction as
  `ctx.db` (a jobs `processSyncItem` item) now read and write the account outside it, on the app's configured
  database: a refreshed (rotated) token, the refresh lease, `reconnect_required` and the `onReconnectRequired` hook
  (whose `ctx.db` is then the configured database). Before, a failed item rolled them back although the provider had
  already spent the old refresh token, so the next refresh replayed it and the provider revoked the grant, and an
  `invalid_grant` never reached `reconnect_required` or the hook. No change in the app is needed; an app that
  refreshed every token on the job's own context before each item to avoid this can drop that. The pool needs one
  connection more than the transactions that call these at once (README section 4). PGlite, which has one
  connection, keeps writing in the caller's transaction.

## 0.3.2

- `downloadWithConnection(ctx, { provider, accountId? }, options)` in `/server` and `downloadWithConnection({ provider,
  accountId? }, options)` in `/next` (#824) download a file (an invoice or report PDF) with the stored credential:
  the same header, refresh-once-and-retry on an OAuth 401 and `connections.reconnect_required` rules as
  `requestWithConnection`, on the same code path. It takes the options of core's `requestBytes` (`method`, a JSON
  `body`, `accept`, `maxBytes`, `idempotencyKey`, `headers`, `fetch`, `timeoutMs`) and answers `Ok<{ bytes:
  Uint8Array, contentType }>`, a `core.http_*` failure (`core.http_too_large` for a body above `maxBytes`, default
  25 MiB) or a `connections.*` code. Requires `@softure-ai/core` ^0.2.6, the release that carries `requestBytes`.
  - Migrate: optional. An app with its own download helper (`getCredentialHeader`, `fetch`, its own 401 and status
    handling) replaces it with `downloadWithConnection` and gains the OAuth refresh and retry.

## 0.3.1

- README: `requestWithConnection` inside a transaction takes the transaction as `db` (#785).
  - Migrate: nothing.

## 0.3.0

- The token and revocation calls go through core's `requestJson({ form, errorSchema })` (#677) instead of a copy of its
  rules. Codes and behaviour are unchanged: an OAuth error (`invalid_grant`, `invalid_client`) is read from a 2xx or
  4xx answer, a 429 or 5xx is a plain failure whatever its body says, and a redirect is never followed. Needs the
  `@softure-ai/core` release that carries `form` and `errorSchema` (the range is raised with it).
- The fake provider (`/testing`) reads a form body sent as `URLSearchParams` as well as its text.
- An `api_key` provider can say where its key goes (#675): `header: { name: "x-api-key" }` sends the bare key in that
  header, `header: { name: "authorization", scheme: "Token" }` sends `Authorization: Token <key>`. Without `header`
  nothing changes (`Authorization: Bearer <key>`). The name must be an HTTP token (it is stored lowercase), and
  `scheme` is allowed only with `authorization` (`Bearer` when omitted).
- `requestWithConnection` sends the key in that header and replaces the caller's header of the same name; the 401
  rule is unchanged, so a provider that reads `x-api-key` no longer refuses a Bearer header and marks a valid key
  `reconnect_required`.
- `getCredentialHeader(ctx, { provider, accountId? })` in `/server` and `getCredentialHeader({ provider, accountId? })`
  in `/next` answer `{ name, value }` for an app with its own HTTP client; `formatCredentialHeader(credential,
  placement?)` and `getCredentialPlacement(provider)` in `/server` do the same without a read. `getAuthorizationHeader`
  is unchanged.
- Migration for an app: optional. A client that hand-writes a custom key header with `getCredential` and repeats the
  401 handling can declare `header` on its provider and call `requestWithConnection` (or take the header from
  `getCredentialHeader`).

- `requestWithConnection` takes `requestJson`'s new `form` option (a `URLSearchParams` or a `FormData` with files)
  and sends it as it is, also on the retry after an OAuth refresh (#676). Needs the next `@softure-ai/core` release.

## 0.2.0

- `requestWithConnection(ctx, { provider, accountId? }, options)` in `/server`, and `requestWithConnection({ provider,
  accountId? }, options)` in `/next` with the app's context (#663): one API call with the stored credential of any
  kind. It sets the `Authorization` header, takes every option of `requestJson` and returns its result unchanged; on a
  401 with OAuth it refreshes once and retries once, and only a second 401 (or the first for an API key or Basic
  credential, or for OAuth without a refresh token) calls `reportCredentialRejected` and answers
  `connections.reconnect_required`. Credential failures come back as the `connections.*` codes.
- `getAccessToken(ctx, { provider, accountId?, forceRefresh: true })` refreshes now, under the row's lease, even when
  the token is not close to expiry (`invalid_grant` is terminal as before; without a refresh token the stored token is
  answered). `replaceRejectedToken(ctx, { provider, accountId?, rejectedToken })` refreshes only while the stored
  token is the refused one, so overlapping callers spend one refresh.
- `/testing`: the fake provider has a resource endpoint `fake.apiUrl` (401 for a token it does not accept),
  `fake.rejectAccessTokens()` (every issued access token refused early) and `fake.calls.api`.
- Migration for an app: optional. An API client that repeats `getAccessToken` (or `getCredential`),
  `getAuthorizationHeader`, `requestJson` and `reportCredentialRejected` on a 401 can be replaced by one
  `requestWithConnection` call with the same `requestJson` options (drop its own `authorization` header). Branch on
  `connections.reconnect_required` (terminal) versus `connections.refresh_failed` / `connections.refresh_in_progress`
  (retry later) as with `getAccessToken`.

## 0.1.1

- No change for an app: the code is that of 0.1.0. This is the first version published through the package's npm
  trusted publisher (OIDC, `release.yml`) with no token; 0.1.0 needed `NPM_TOKEN` as a new package.

## 0.1.0

- First version (#634): the app as an OAuth 2.0 client of third-party APIs and a store for their API keys and Basic
  credentials.
  - Providers from configuration (`connections({ providers })`): OAuth (authorize and token endpoints, scopes, client
    id and secret from environment variables, extra authorize parameters, PKCE, refresh-token rotation, an optional
    revocation endpoint and refresh-token lifetime), API key and Basic, each with one or more accounts.
  - Connect flow for Next.js: `startConnectionAction` (one-time state bound to the admin, PKCE verifier kept server
    side), `completeConnectionRoute` for the callback, and `ConnectionsPage` (admin-only) listing every account with
    its status (connected, expiring, needs reconnect, not connected), last refresh, granted scopes and last problem,
    with connect, reconnect, key and disconnect actions.
  - Tokens and keys sealed with AES-256-GCM under the `SOFTURE_CONNECTIONS_KEYS` keyring, the key id stored per row;
    `softure-connections key` prints a new key and `softure-connections rotate-keys [--commit]` re-seals.
  - `getAccessToken` refreshes under a lease (one refresh across workers), turns `invalid_grant` into the terminal
    `connections.reconnect_required` and other failures into retryable codes; `getCredential`,
    `reportCredentialRejected` and `getAuthorizationHeader` for keys.
  - `onReconnectRequired` hook, a privacy contributor, a health check, and `createFakeOAuthProvider` in `/testing`.
