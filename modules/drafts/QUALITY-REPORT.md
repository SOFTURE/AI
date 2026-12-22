# Security report

<!-- softure-quality-review format 1 -->

A read-only security review of `modules/drafts` (@softure-ai/drafts) at one commit (`@softure-ai/quality-review`). Each run replaces this
file; the format is documented in the package README, "Report format".

| Field | Value |
| --- | --- |
| Date | 2026-12-22T06:12:55Z |
| Commit | `26ecc10258a53b825a17fe40f9cc1450976165b5` |
| Focus | security |
| Scope | `modules/drafts` (@softure-ai/drafts) |
| Model | claude-opus-5-5 |
| Cost | 0.5312 USD of a 15.00 USD budget |
| Tokens | input 24, output 5133, cache read 569245, cache write 62915 |
| Turns | 25 |
| Files read | 17 |
| Status | complete |
| Findings | 0 critical, 0 warning, 1 suggestion |
| Ignored | 0 |

## Coverage

| Scenario | Status | Files | Note |
| --- | --- | --- | --- |
| auth-session | no surface | `modules/drafts/src/next/actions.ts`, `modules/drafts/src/next/pages.tsx` | The module has no sign-in, session, cookie or password reset code. It leaves identity to the app's panelGuard (requireRole/authorizeRole from @softure-ai/auth/next), which every page, action and the counts route calls first. |
| oauth-flow | no surface | - | No OAuth, authorize, token or client registration code in modules/drafts/src (I read every file in the package and looked for redirects and token handling). |
| token-scope | traced | `modules/drafts/src/next/actions.ts`, `modules/drafts/src/next/counts-route.ts`, `modules/drafts/src/next/pages.tsx`, `modules/drafts/src/server/drafts.ts`, `modules/drafts/src/server/records.ts`, `modules/drafts/src/options.ts` | There are no API tokens. Each of the four server actions, both pages and the counts route checks panelGuard with panelRole before it reads input, and refuses (404 or forbidden) when no guard is configured. The actor id comes from authorizeRole, never from the form. Drafts are app-wide by design, not owned per account, and draft ids are checked as UUIDs before any query. |
| webhook-verification | no surface | - | The package has no inbound webhook receivers. Its only routes are the counts GET, two pages and the server actions; mount entries are in src/index.ts. |
| command-injection | no surface | - | No child_process, exec, spawn or ssh import in modules/drafts/src (searched with Grep). |
| ssrf | traced | `modules/drafts/src/ui/use-draft-counts.ts`, `modules/drafts/src/server/generate.ts` | The only fetch is the client hook that reads the counts URL the app passes in, same-origin with credentials. The model tools are the app's own ToolSet and are passed through unchanged; the module fetches no URL of its own. |
| csrf | traced | `modules/drafts/src/next/actions.ts`, `modules/drafts/src/next/counts-route.ts`, `modules/drafts/src/next/pages.tsx` | Every state change goes through a Next server action, which compares Origin with Host, plus the role check. The GET counts route and the pages only read. |
| rate-limit | traced | `modules/drafts/src/next/actions.ts`, `modules/drafts/src/server/drafts.ts`, `modules/drafts/src/server/generate.ts`, `modules/drafts/src/next/counts-route.ts` | All endpoints need the panel role. The paid LLM call behind reviseDraftAction has no per-caller limit (one finding). The counts route is a cheap grouped count. |
| secrets | traced | `modules/drafts/src/server/send.ts`, `modules/drafts/src/server/reminders.ts`, `modules/drafts/src/next/actions.ts`, `modules/drafts/src/next/counts-route.ts`, `modules/drafts/src/next/context.ts`, `modules/drafts/src/index.ts` | Logs carry only the kind and errorLogLabel (error class plus SQLSTATE), never a draft's text. Actions answer safeError codes. The manifest declares no environment variables, and the package has no committed secrets. |
| runtime-hardening | no surface | - | modules/drafts ships no Dockerfile, compose file, host config or CI workflow. It is a library package with migrations only (Glob over modules/drafts/**). |

## Critical

None.

## Warnings

None.

## Suggestions

| ID | Category | Rule | Location | Symbol | Title | Problem | Impact | Fix |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| QR-f4929110 | security | rate-limit | `modules/drafts/src/next/actions.ts:30` | `reviseDraftAction` | The revise action makes a paid model call on every submit with no per-caller limit | Attack path: a panel-role session (or a stolen one) posts reviseDraftAction over and over. run() at line 58 checks only the role (line 66), then requestRevision (server/drafts.ts line 131) calls generateDraftText, which sends the kind's tools and maxSteps to llm.generateText or generateStructured (server/generate.ts lines 50-64). Nothing counts calls per actor, and the @softure-ai/llm client has no budget of its own. | Anyone who gets a reviewer session can run up the model bill without limit, including multi-step tool calls (web fetches) on every request, and can slow the app down. | Before requestRevision runs, take a per-actor token from a rate limit, such as consumeRateLimit of @softure-ai/security keyed on actor.value.id, or an option-provided limiter. When the bucket is empty, return a drafts.rate_limited code. |
