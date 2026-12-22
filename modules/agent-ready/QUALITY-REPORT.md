# Security report

<!-- softure-quality-review format 1 -->

A read-only security review of `modules/agent-ready` (@softure-ai/agent-ready) at one commit (`@softure-ai/quality-review`). Each run replaces this
file; the format is documented in the package README, "Report format".

| Field | Value |
| --- | --- |
| Date | 2026-12-22T06:12:57Z |
| Commit | `26ecc10258a53b825a17fe40f9cc1450976165b5` |
| Focus | security |
| Scope | `modules/agent-ready` (@softure-ai/agent-ready) |
| Model | claude-opus-5-5 |
| Cost | 0.5708 USD of a 15.00 USD budget |
| Tokens | input 22, output 6870, cache read 537291, cache write 65179 |
| Turns | 18 |
| Files read | 10 |
| Status | complete |
| Findings | 0 critical, 0 warning, 3 suggestion |
| Ignored | 0 |

## Coverage

| Scenario | Status | Files | Note |
| --- | --- | --- | --- |
| auth-session | no surface | `modules/agent-ready/src/next/routes.ts`, `modules/agent-ready/src/http.ts` | The package has no sign-in, sessions, cookies or password reset. Every route is a public GET discovery document, and http.ts states none reads a cookie. Sign-in lives in mcp-access and auth modules outside the scope. |
| oauth-flow | traced | `modules/agent-ready/src/oauth.ts`, `modules/agent-ready/src/next/documents.ts`, `modules/agent-ready/src/settings.ts` | agent-ready only adds metadata keys (jwks_uri, agent_auth, resource_documentation) and builds auth.md from the issuer's metadata. readIssuerMetadata refuses an issuer on a foreign origin. There is no authorize, token, consent or registration endpoint in this package. |
| token-scope | traced | `modules/agent-ready/src/server/introspect.ts`, `modules/agent-ready/src/next/documents.ts`, `modules/agent-ready/src/next/routes.ts` | Introspection builds the server with the anonymous discovery identity (nil UUID; canWrite follows mcp-access allowWrites) and only calls initialize and tools/list, never a tool, so no account data reaches the public cards. |
| webhook-verification | no surface | `modules/agent-ready/src/next/routes.ts` | Every handler is a GET discovery document. Grep over src/ found no POST handler, webhook receiver or signature check of inbound payloads (verifyDirectorySignature is only used by the CLI on outbound responses). |
| command-injection | no surface | `modules/agent-ready/src/cli/run.ts` | Grep over src/ for child_process, exec, spawn and ssh found nothing. The CLI only makes fetch calls (DNS-over-HTTPS with encodeURIComponent, and HTTP checks with a 10 s timeout). |
| ssrf | traced | `modules/agent-ready/src/cli/run.ts`, `modules/agent-ready/src/server/web-bot-auth.ts`, `modules/agent-ready/src/server/introspect.ts` | Introspection posts to an in-process handler (discovery.invalid). createSignedFetch only adds headers to the caller's own requests. The WebMCP tools fetch same-site paths with credentials omitted. The CLI check follows skill URLs from the remote index (finding). |
| csrf | no surface | `modules/agent-ready/src/next/routes.ts`, `modules/agent-ready/src/http.ts` | Every route is a read-only GET that reads no cookie and changes no state. CORS * is set on public documents only. |
| rate-limit | traced | `modules/agent-ready/src/next/routes.ts`, `modules/agent-ready/src/next/documents.ts`, `modules/agent-ready/src/server/introspect.ts` | The public discovery routes have no throttle, and five of them build the MCP server and call the metadata provider on every request (finding). There are no credential or token endpoints. |
| secrets | traced | `modules/agent-ready/src/server/web-bot-auth.ts`, `modules/agent-ready/src/cli/run.ts`, `modules/agent-ready/src/next/routes.ts` | Malformed keys are logged by variable name only. The key command refuses a terminal and prints the seed only to redirected stdout. Route failures log errorLogLabel or the package's own messages and answer a generic 500. Test seeds are the public RFC 9421 B.1.4 vector. |
| runtime-hardening | no surface | - | The package ships no Dockerfile, compose file, workflow or env file (Glob over modules/agent-ready for Dockerfile, *.yml, *.yaml and .env*). It is a library plus an operator CLI. |

## Critical

None.

## Warnings

None.

## Suggestions

| ID | Category | Rule | Location | Symbol | Title | Problem | Impact | Fix |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| QR-f6970bf7 | security | ssrf | `modules/agent-ready/src/cli/run.ts:156` | `checkSkills` | `agent-ready check` fetches any skill URL the remote index names, even off-origin and internal ones | Attack path: the site being checked (or anyone who controls its skills index) lists skills with `url` set to http://169.254.169.254/... or an internal host → checkSkills resolves each entry with new URL(skill.url, origin) at line 156 and fetches it from the operator's or CI runner's network. Redirects are followed, the destination is not checked, and the number of entries is not capped. | A tampered index makes the operator's machine or deploy runner send requests to internal or metadata addresses. Each one is blind (only a digest and the HTTP status are printed), and there can be unbounded numbers of them. | Accept only skill URLs whose origin equals the checked origin, use `redirect: "manual"` (or check the final URL), and cap the number of skills read from the index. |
| QR-398d5b5c | security | rate-limit | `modules/agent-ready/src/next/routes.ts:66` | `serve` | Public discovery routes build the app's MCP server on every request with no rate limit | Attack path: an outsider sends many requests for /.well-known/mcp/server-card.json, agent-card.json, agent-skills/index.json, ai-catalog.json or the MCP skill → serve (line 66) → describeServer (documents.ts:49) calls the app's factory, and readServerDescription (introspect.ts:69) runs initialize plus up to 50 pages of tools/list. renderSkills also calls the issuer metadata provider. The handler has no throttle and no in-process cache; only `cache-control: public` at a CDN can absorb the load. | Each anonymous request builds a full MCP server, which may open database clients, and calls the metadata provider. A cheap flood turns this into server work and can starve the app. | Keep the introspected description in memory for a short time (for example the 300 s the response already advertises) and share one in-flight build. Or document that these routes must sit behind the app's rate limiter, as AGENTS.md requires for public endpoints. |
| QR-b6303bd0 | security | other-security | `modules/agent-ready/src/next/routes.ts:168` | `serveSignatureDirectory` | The signature directory signs its key binding for whatever Host the caller sends | Attack path: an outsider sends GET /.well-known/http-message-signatures-directory with `Host: attacker.example` → serveSignatureDirectory calls getDirectorySignatureHeaders(getAuthority(readServedOrigin(request))) at line 168 → readServedOrigin (origins.ts:38) only checks that the raw Host is well-formed. It does not compare it to a configured or trusted origin, unlike core's resolveAppOrigin (foundation/core/src/origins.ts:82) → the app's Ed25519 key signs `"@authority";req: attacker.example` with tag http-message-signatures-directory, valid for 3600 s. | Wherever the proxy passes any Host through, an attacker gets a valid signed directory that claims the app's Web Bot Auth key belongs to an origin the attacker controls. The attacker can republish it there and confuse verifiers about who owns the key. The attacker still cannot sign requests. | Sign the directory only for the configured origins (context.origins.apexOrigin, context.origins.appOrigin or core's getTrustedOrigins). Answer 404 for any other request origin instead of signing for it. |
