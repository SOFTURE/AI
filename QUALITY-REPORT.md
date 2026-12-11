# Security report

<!-- softure-quality-review format 1 -->

A read-only security review of the whole repository at one commit (`@softure-ai/quality-review`). Each run replaces this
file; the format is documented in the package README, "Report format".

| Field | Value |
| --- | --- |
| Date | 2026-12-11T09:15:02Z |
| Commit | `67019673e62d7d54102009105b8d55ba0cf61742` |
| Focus | security |
| Model | claude-opus-5-5 |
| Cost | 3.8632 USD of a 15.00 USD budget |
| Tokens | input 140, output 19903, cache read 11044096, cache write 251155 |
| Turns | 96 |
| Files read | 55 |
| Status | complete |
| Findings | 0 critical, 0 warning, 0 suggestion |
| Ignored | 1 |

No findings: the review found nothing to report at this commit.

## Coverage

| Scenario | Status | Files | Note |
| --- | --- | --- | --- |
| auth-session | traced | `modules/auth/src/server/login.ts`, `modules/auth/src/server/sessions.ts`, `modules/auth/src/server/password-reset.ts`, `modules/auth/src/server/change-password.ts`, `modules/auth/src/next/session-cookie.ts`, `modules/auth/src/session-cookie.ts`, `modules/security/src/server/identify.ts`, `modules/security/src/client-ip.ts`, `modules/auth/src/next/actions.ts`, `modules/auth/src/next/route.ts`, `modules/auth/src/next/oidc-route.ts`, `modules/auth/src/server/oidc/flow.ts`, `modules/auth/src/server/oidc/accounts.ts`, `modules/auth/src/server/oidc/allowlist.ts`, `modules/auth/src/server/oidc/github.ts`, `modules/auth/src/safe-next-path.ts`, `modules/auth/src/server/register.ts` | Login/register/reset/change-password/OIDC sign-in each create a fresh random session (no fixation), cookies are HttpOnly/SameSite=Lax/__Host- with bounded TTL, reset tokens are 32 random bytes stored as sha256, single-use in a transaction that ends all sessions; every credential action counts per-client and per-account buckets keyed by a configured trusted-IP resolver. |
| oauth-flow | traced | `modules/mcp-access/src/server/oauth.ts`, `modules/mcp-access/src/server/oauth-http.ts`, `modules/mcp-access/src/server/oauth-validation.ts`, `modules/mcp-access/src/next/oauth-routes.ts`, `modules/mcp-access/src/origins.ts`, `modules/mcp-access/src/server/origins.ts` | Redirect URI matched exactly against the registered list before any redirect; PKCE S256 required; codes burned by conditional UPDATE with reuse revoking the grant; refresh tokens rotate with reuse detection; consent POST checks Origin/Host; registration is rate-limited, size-capped and stale clients pruned. |
| token-scope | traced | `modules/mcp-access/src/server/tokens.ts`, `modules/mcp-access/src/server/endpoint.ts`, `modules/mcp-access/src/server/tools.ts`, `modules/mcp-access/src/server/api-tokens.ts`, `modules/mcp-access/src/next/actions.ts` | MCP endpoint verifies hashed tokens with expiry and password-change cut-off in the query, passes userId and canWrite (token write flag AND writes switch) to the per-request server factory; API tokens check required scopes; revoke actions scope by session user in the WHERE. |
| webhook-verification | traced | `modules/billing/src/stripe-webhook.ts`, `modules/billing/src/next/route.ts`, `modules/billing/src/server/payments.ts`, `modules/security/src/server/webhook.ts`, `modules/security/src/signed-request.ts` | The Stripe route caps the body, then checks the HMAC over the raw text with timingSafeEqual inside a 300 s window before parsing, and answers with status codes only. recordPayment's insert with onConflictDoNothing, in the same transaction as the grant, makes repeated deliveries no-ops. The generic handleWebhook checks the signature before parsing and records the delivery id (plus a body hash when the id comes from an unsigned header) in the same transaction as the work. |
| command-injection | traced | `tools/deploy/templates/docker/server/deploy.sh.tmpl`, `tools/host/src/cli/process.ts`, `modules/backup/src/offsite/dump.ts` | The server's forced command splits SSH_ORIGINAL_COMMAND without expansion, refuses newlines, allowlists commands and validates hook names, ops script names and --key=value arguments with regexes before passing them to docker as argument arrays; deploy SSH uses StrictHostKeyChecking=yes with a pinned known_hosts; host and backup CLIs spawn without a shell and pass the database URL as libpq environment variables. |
| ssrf | traced | `modules/security/src/server/guarded-fetch.ts`, `modules/security/src/server/public-address.ts`, `modules/agent-ready/src/server/web-bot-auth.ts`, `modules/auth/src/server/oidc/github.ts`, `modules/connections/src/next/actions.ts` | Requests to URLs that someone else chose go through createGuardedFetch. It checks the resolved address inside the socket lookup, so DNS rebinding has no window. It refuses RFC 6890 ranges (link-local metadata addresses and IPv4-mapped IPv6 included) and never follows redirects. OIDC, GitHub and connections fetch only configured provider URLs, through requestJson without redirects. Web Bot Auth only signs outgoing requests and fetches nothing taken from incoming requests. |
| csrf | traced | `modules/auth/src/next/actions.ts`, `modules/mcp-access/src/server/oauth-http.ts`, `modules/jobs/src/next/job-status-route.ts`, `modules/files/src/next/upload-route.ts`, `modules/privacy/src/next/route.ts`, `modules/mailing/src/next/route.ts`, `modules/connections/src/next/actions.ts` | Cookie-based state changes are Next server actions, which carry the framework's Origin check, or the OAuth consent POST, which checks Origin against the app origin or Host itself. The job route reads cookies but changes state only on DELETE, which browsers preflight. The unsubscribe and upload routes are authorized by an HMAC signature, not by cookies. The GET routes only read or redirect. |
| rate-limit | traced | `modules/security/src/server/identify.ts`, `modules/security/src/client-ip.ts`, `modules/auth/src/server/login.ts`, `modules/auth/src/server/password-reset.ts`, `modules/auth/src/server/register.ts`, `modules/waitlist/src/next/actions.ts`, `modules/blog/src/next/refresh.ts`, `modules/mcp-access/src/server/oauth-http.ts`, `modules/mcp-access/src/server/endpoint.ts`, `modules/mcp-access/src/server/api-tokens.ts` | Rate-limited endpoints: sign-in, registration, reset request and confirm, OIDC start and callback, waitlist join (per client and per email), OAuth registration, token and consent decision, the MCP endpoint and API-token routes. Client keys come from resolvers the app chooses, which read only edge-set headers: the rightmost X-Forwarded-For entry, or the edge-proof secret. Unidentified clients are refused rather than counted in one shared bucket, except the blog refresh route, which is secret-protected and does pool them by design. |
| secrets | traced | `examples/next-app/.env.example`, `modules/auth/src/password-reset-sender.ts`, `modules/mcp-access/src/server/tokens.ts`, `modules/agent-ready/src/server/web-bot-auth.ts`, `tools/deploy/templates/.dockerignore.tmpl` | No env files or keys are committed: the only env file is .env.example with empty placeholders, and the key-shaped strings are test fixtures. The generated .dockerignore keeps .env* out of image builds. Errors are logged through errorLogLabel (error name and SQLSTATE only) and answered with safeError codes. The console reset sender refuses to run in production; tokens are stored and logged only as hashes or ids. |
| runtime-hardening | traced | `tools/deploy/templates/docker/prod/docker-compose.yml.tmpl`, `tools/deploy/templates/Dockerfile.tmpl`, `tools/deploy/templates/.dockerignore.tmpl`, `tools/deploy/templates/docker/server/deploy.sh.tmpl`, `.github/workflows/release.yml`, `.github/workflows/quality-review-self.yml` | Generated stack drops all capabilities with no-new-privileges, runs the app as uid 1001, keeps Postgres on loopback, and keeps secrets out of the image via .dockerignore and env-rendered .env.prod; a compromise runbook exists in tools/deploy/README.md; workflows use least-privilege permissions and no pull_request_target. The only gap is the floating image tags (reported). |

## Critical

None.

## Warnings

None.

## Suggestions

None.
