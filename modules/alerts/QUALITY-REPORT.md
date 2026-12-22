# Security report

<!-- softure-quality-review format 1 -->

A read-only security review of `modules/alerts` (@softure-ai/alerts) at one commit (`@softure-ai/quality-review`). Each run replaces this
file; the format is documented in the package README, "Report format".

| Field | Value |
| --- | --- |
| Date | 2026-12-22T06:12:59Z |
| Commit | `26ecc10258a53b825a17fe40f9cc1450976165b5` |
| Focus | security |
| Scope | `modules/alerts` (@softure-ai/alerts) |
| Model | claude-opus-5-5 |
| Cost | 0.5798 USD of a 15.00 USD budget |
| Tokens | input 26, output 6012, cache read 641212, cache write 66241 |
| Turns | 31 |
| Files read | 23 |
| Status | complete |
| Findings | 0 critical, 0 warning, 1 suggestion |
| Ignored | 0 |

## Coverage

| Scenario | Status | Files | Note |
| --- | --- | --- | --- |
| auth-session | traced | `modules/alerts/src/next/page.tsx`, `modules/alerts/src/options.ts`, `modules/alerts/src/server/options.ts` | The module has no sign-in, session or reset flow of its own. Its only sign-in-gated surface is AlertsPage: it returns notFound without panelGuard and calls requireRole(panelRole) before it reads the database. That requireRole comes from @softure-ai/auth/next and calls notFound when the user lacks the role (modules/auth/src/next/current-user.ts:72-76). |
| oauth-flow | no surface | - | I read every file under modules/alerts/src: there is no OAuth, authorize, token endpoint or client registration code. |
| token-scope | traced | `modules/alerts/src/next/page.tsx`, `modules/alerts/src/next/index.ts`, `modules/alerts/module.json` | No API keys, MCP tools or API routes. The only mounted surface is the read-only admin page, gated by the panel role. The /server functions (alert, resolveAlert, listRecentAlerts) are a library that app code calls, not an endpoint. |
| webhook-verification | no surface | - | Nothing receives webhooks: the module only sends them (channels.ts). The manifest mounts a single page and no route handler. |
| command-injection | traced | `modules/alerts/src/cli/bin.ts`, `modules/alerts/src/cli/command.ts`, `modules/alerts/src/cli/run.ts` | The softure-alerts CLI parses its arguments with node:util parseArgs (strict), checks --channel against the configured names and --severity against the enum, and runs no child process. A grep for exec, spawn or ssh in the package found nothing. |
| ssrf | traced | `modules/alerts/src/channels.ts`, `foundation/core/src/http-bytes.ts`, `modules/alerts/src/mailing/index.ts` | Outbound requests go only to channel URLs and tokens the operator sets in the config, never to anything from alert input. requestBytes uses redirect: manual, a timeout and a 64 KiB answer cap, and it never reads error text that could quote the URL. The alert link is validated as http(s) and is only rendered, never fetched. |
| csrf | traced | `modules/alerts/src/next/page.tsx`, `modules/alerts/src/next/index.ts` | The admin page is a read-only server component with no server action or form. State changes happen only in app-called library functions and jobs. |
| rate-limit | traced | `modules/alerts/src/server/alert.ts`, `modules/alerts/src/jobs/index.ts` | There is no public or credential endpoint. Sending is limited by key-level deduplication in a locked transaction, the repeat window and the alerts.deliver queue (concurrency 2, backoff, Retry-After honoured). |
| secrets | traced | `modules/alerts/src/channels.ts`, `modules/alerts/src/jobs/index.ts`, `modules/alerts/src/cli/run.ts`, `modules/alerts/src/mailing/html.ts`, `modules/alerts/src/server/render.ts`, `modules/alerts/src/server/deliver.ts` | Logs and CLI output contain only error codes and channel names, never URLs or the Telegram token. The test fixtures use placeholder webhook URLs. The mail HTML escapes every value, and the admin list renders through React. |
| runtime-hardening | no surface | - | Glob over modules/alerts found no Dockerfile, compose file, workflow or .env file. It is a library package with no deployment stack. |

## Critical

None.

## Warnings

None.

## Suggestions

| ID | Category | Rule | Location | Symbol | Title | Problem | Impact | Fix |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| QR-9aef0f33 | security | other-security | `modules/alerts/src/channels.ts:108` | `slackChannel` | The Slack channel posts alert text unescaped, so mention and link markup in an alert pings the whole workspace | Attack path: any text an app passes into alert() title or details (for example a failure code, a record name or an upstream error it quotes) → renderAlert joins it into delivery.text (src/server/render.ts:14-19) → slackChannel posts it as { text } at line 108 with no escaping of <, > and &. Slack reads `<!channel>`, `<!here>`, `<@U…>` and `<url\|label>` as control sequences. discordChannel guards against the same thing on line 118 with allowed_mentions: { parse: [] }, but the Slack channel has no such guard. | If a value someone else controls reaches an alert, they can @channel the whole operator workspace on every message, or show a misleading link label in the operator's Slack. | Before posting, escape &, < and > in the Slack text as &amp;, &lt; and &gt;, as Slack's formatting docs say. Add a test that a title containing `<!channel>` arrives escaped. |
