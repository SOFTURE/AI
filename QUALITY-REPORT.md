# Security report

<!-- softure-quality-review format 1 -->

A read-only security review of the whole repository at one commit (`@softure-ai/quality-review`). Each run replaces this
file; the format is documented in the package README, "Report format".

| Field | Value |
| --- | --- |
| Date | 2026-12-26T03:18:56Z |
| Commit | `3e6d9c3dacb8aee53ac7794e458ac306a566ac9b` |
| Focus | security |
| Model | claude-opus-5-5 |
| Cost | 5.8958 USD of a 15.00 USD budget |
| Tokens | input 184, output 29458, cache read 18332069, cache write 327889 |
| Turns | 138 |
| Files read | 83 |
| Status | complete |
| Findings | 0 critical, 1 warning, 1 suggestion |
| Ignored | 0 |

## Coverage

| Scenario | Status | Files | Note |
| --- | --- | --- | --- |
| auth-session | traced | `modules/auth/src/server/login.ts`, `modules/auth/src/server/sessions.ts`, `modules/auth/src/server/password-reset.ts`, `modules/auth/src/server/change-password.ts`, `modules/auth/src/next/session-cookie.ts`, `modules/auth/src/session-cookie.ts`, `modules/security/src/server/identify.ts`, `modules/security/src/client-ip.ts`, `modules/security/src/options.ts`, `modules/auth/src/server/oidc/flow.ts`, `modules/auth/src/next/oidc-route.ts`, `modules/auth/src/next/oidc-cookie.ts`, `modules/auth/src/server/oidc/accounts.ts`, `modules/auth/src/server/oidc/allowlist.ts`, `modules/auth/src/server/oidc/id-token.ts`, `modules/auth/src/server/oidc/github.ts`, `modules/auth/src/next/actions.ts`, `modules/auth/src/server/invitations.ts`, `modules/auth/src/safe-next-path.ts`, `modules/auth/src/redirect-target.ts`, `modules/auth/src/server/reauthenticate.ts`, `modules/privacy/src/server/self-service.ts` | Traced: login, invitation sign-up, password reset, password change, OIDC/GitHub sign-in and account deletion. Every sign-in creates a new session token; cookies are __Host-, HttpOnly and SameSite=Lax. Reset tokens are 32 bytes, stored hashed, used once and expiring, and a reset revokes every session. Every credential path is counted per client and per account, and unknown emails get the same answer. |
| oauth-flow | traced | `modules/mcp-access/src/server/oauth.ts`, `modules/mcp-access/src/server/oauth-http.ts`, `modules/mcp-access/src/server/oauth-validation.ts`, `modules/mcp-access/src/origins.ts`, `modules/mcp-access/src/server/origins.ts`, `modules/mcp-access/src/next/oauth-routes.ts` | Traced: authorization request and consent decision, token endpoint and dynamic client registration. Redirect URIs must match exactly and PKCE S256 is required. A code is burned on first use and a reused code revokes its grant; refresh tokens rotate, and an old one deletes the grant. The client secret is compared in constant time, the resource parameter is checked, and the consent POST is origin-checked and bound to the session user. Registration is rate-limited, its metadata is bounded and dangerous schemes are refused. |
| token-scope | traced | `modules/mcp-access/src/server/endpoint.ts`, `modules/mcp-access/src/server/tokens.ts`, `modules/mcp-access/src/server/server-factory.ts`, `modules/mcp-access/src/server/api-tokens.ts`, `modules/mcp-access/src/server/action-tool.ts`, `modules/mcp-access/src/next/actions.ts`, `examples/next-app/lib/chat/tools.ts` | Traced: the MCP endpoint, API tokens, and the revoke actions for tokens and grants. Each token is looked up by its hash and kind, and the query checks expiry and refuses tokens issued before a password change. Write access needs both the token's write grant and the app's writes switch. API-token scopes must be declared, and write scopes are withheld while writes are off. The revoke actions are filtered by the session's owner. |
| webhook-verification | traced | `modules/security/src/server/webhook.ts`, `modules/security/src/signed-request.ts`, `modules/billing/src/stripe-webhook.ts`, `modules/billing/src/next/route.ts` | Traced: the Stripe route and the generic handleWebhook. Both cap the body and verify an HMAC over the raw bytes in constant time before parsing; Stripe also enforces a 300 s window. handleWebhook records the delivery id and a hash of the signed body in the same transaction as the effect. Errors answer with a code only, never a message. |
| command-injection | traced | `tools/deploy/src/cli/remote-command.ts`, `tools/host/src/ssh/admin-ssh.ts`, `tools/deploy/templates/docker/server/deploy.sh.tmpl` | Traced: the operator CLI calling ssh, and the server-side forced command deploy.sh. ssh gets an argument list with the host, port and arguments validated, and no shell. deploy.sh takes one line, splits it without expansion, checks each command's word count and patterns, and passes the words to docker as quoted arrays. Reports run as a read-only role that is verified first, and release archive entries are validated before unpacking. Admin ssh uses BatchMode against known_hosts. |
| ssrf | traced | `modules/security/src/server/guarded-fetch.ts`, `modules/security/src/server/public-address.ts`, `modules/security/src/server/guarded-request.ts`, `modules/crawler/src/server/http-fetcher.ts`, `modules/crawler/src/server/handler.ts`, `modules/crawler/src/browser/index.ts`, `modules/crawler/src/sources.ts`, `modules/auth/src/server/oidc/github.ts` | Guarded request/fetch/page (address check inside the socket lookup, RFC 6890 ranges, no redirects followed, port allowlist) used by the crawler's HTTP fetcher and files save-from-url; OIDC/GitHub/Stripe/connections call fixed or configured endpoints via requestJson without redirects. One gap: the crawler's Playwright fetcher has no address guard. |
| csrf | traced | `modules/mcp-access/src/server/oauth-http.ts`, `modules/jobs/src/next/job-status-route.ts`, `modules/connections/src/next/route.ts`, `modules/privacy/src/next/route.ts`, `modules/files/src/next/upload-route.ts`, `modules/auth/src/next/actions.ts` | Cookie-authenticated changes are either server actions (Next's own origin check) or the OAuth consent POST, which checks Origin against Host. Job cancel is a DELETE under a SameSite=Lax cookie. The connections callback state is one-time and bound to the session user, and uploads are authorized by a signed URL. The GET routes only read. |
| rate-limit | traced | `modules/security/src/server/rate-limit.ts`, `modules/security/src/server/identify.ts`, `modules/analytics/src/next/route.ts`, `modules/pwa/src/next/share-target-route.ts`, `modules/mailing/src/next/route.ts`, `modules/ops/src/next/route.ts`, `modules/mcp-access/src/server/endpoint.ts`, `modules/mcp-access/src/server/oauth-http.ts`, `modules/mcp-access/src/server/api-tokens.ts`, `modules/files/src/server/serve-upload.ts`, `examples/next-app/app/api/chat/route.ts`, `examples/next-app/app/api/security/ping/route.ts` | The limiter is an atomic fixed window; keys come from identifyClient, which trusts no client header unless the app configures a resolver. Auth, OAuth, the MCP endpoint, API tokens, uploads and the chat route are each counted before any work. The analytics funnel uses an in-memory bucket per step; Stripe and one-click unsubscribe are protected by signatures and skip per-IP limits by design. |
| secrets | traced | `examples/next-app/.env.example`, `tools/host/src/ssh/keys.ts`, `tools/host/src/cli/github-step.ts`, `modules/auth/src/password-reset-sender.ts`, `modules/auth/src/invitation-sender.ts`, `modules/security/src/server/webhook.ts`, `modules/auth/src/server/oidc/flow.ts` | Searched for env and key files and for live-key patterns: only placeholders and test fixtures. The console link senders refuse to run in production, and log labels carry only the error name and SQLSTATE. Deploy keys and passwords reach GitHub through gh on stdin, with only their names printed. No secret has a NEXT_PUBLIC name. |
| runtime-hardening | traced | `tools/deploy/templates/docker/prod/docker-compose.yml.tmpl`, `tools/deploy/templates/Dockerfile.tmpl`, `tools/deploy/templates/.dockerignore.tmpl`, `tools/deploy/templates/.github/workflows/deploy.yml.tmpl`, `tools/deploy/templates/docker/server/deploy.sh.tmpl`, `tools/deploy/src/init/generate.ts`, `tools/host/src/ssh/admin-ssh.ts`, `.github/workflows/quality-review-self.yml` | Generated stack: non-root image user, cap_drop ALL with minimal cap_add, no-new-privileges, read-only Traefik/migrate/cloudflared, Postgres on 127.0.0.1 only, digest-pinned images, secrets from env, .env* excluded from the build context; deploy job secrets passed by name in a protected environment; repo workflows have no pull_request_target and pass inputs via env; incident response documented in tools/deploy/README.md and SECURITY.md. One suggestion: the default workflow ref is master. |

## Critical

None.

## Warnings

### QR-fef36d62: The crawler's browser fetcher navigates to any http(s) URL, with no private-address guard

- Severity: warning
- Category: security
- Rule: ssrf
- Location: `modules/crawler/src/browser/index.ts:91`
- Symbol: `createPlaywrightFetcher`
- Problem: Attack path: a task URL for a `fetcher: "browser"` source (enqueueCrawl in server/tasks.ts only checks the scheme and that there are no credentials, line 114) → runCrawlTask runs the robots check, where fetchGuardedPage refuses the private host as `security.outbound_blocked` and http-fetcher.ts line 112 maps that refusal to ALLOW_ALL → fetchPage checks only isWebUrl (line 79) and calls page.goto(request.url) at line 91. Chromium then connects to loopback, RFC 1918 or 169.254.169.254, follows any redirects and loads subresources. The HTML goes to the snapshot and the app's parser. The HTTP fetcher sends the same URLs through the guarded page fetch.
- Impact: Whoever can get a URL into a browser source (a search result, a link found on a crawled page, a URL a user submits) can make the worker read internal services or cloud metadata and store the response as crawled content.
- Fix: In fetchPage, run findHostReach (or checkGuardedUrl) on the URL before goto. Add a page.route('**/*') handler that aborts any request, redirects and subresources included, whose host does not resolve to only public addresses (isPublicAddress). Treat `security.outbound_blocked` in the robots loader as a refusal, not ALLOW_ALL.

## Suggestions

| ID | Category | Rule | Location | Symbol | Title | Problem | Impact | Fix |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| QR-42f79355 | security | runtime-hardening | `tools/deploy/src/init/generate.ts:23` | `DEFAULT_WORKFLOWS_REF` | Generated deploy workflows run SOFTURE/AI's deploy action at the mutable master branch by default | Attack path: `softure-deploy init` without `--workflows-ref` sets workflowsRef to "master" (generate.ts line 23, used at line 310) → templates/.github/workflows/deploy.yml.tmpl lines 38 and 75 render `uses: SOFTURE/AI/.github/workflows/deploy-app.yml@master` and `uses: SOFTURE/AI/.github/actions/deploy@master` → that step receives DEPLOY_SSH_KEY, DEPLOY_SSH_KNOWN_HOSTS and every production secret by name. Whatever lands on SOFTURE/AI master next runs with them. | One bad or malicious commit on SOFTURE/AI master (a compromised maintainer token, a merged dependency bump) runs code with the production SSH key and secrets of every app that kept the default. | Default workflowsRef to the commit SHA of the `deploy@<cliVersion>` release tag. The CLI knows its version at build time, so it can embed that SHA. Keep `master` only behind an explicit `--workflows-ref=master`. |
