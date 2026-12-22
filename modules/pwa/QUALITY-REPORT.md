# Security report

<!-- softure-quality-review format 1 -->

A read-only security review of `modules/pwa` (@softure-ai/pwa) at one commit (`@softure-ai/quality-review`). Each run replaces this
file; the format is documented in the package README, "Report format".

| Field | Value |
| --- | --- |
| Date | 2026-12-22T06:13:48Z |
| Commit | `26ecc10258a53b825a17fe40f9cc1450976165b5` |
| Focus | security |
| Scope | `modules/pwa` (@softure-ai/pwa) |
| Model | claude-opus-5-5 |
| Cost | 0.8085 USD of a 15.00 USD budget |
| Tokens | input 34, output 8236, cache read 1033681, cache write 87379 |
| Turns | 23 |
| Files read | 13 |
| Status | complete |
| Findings | 0 critical, 1 warning, 1 suggestion |
| Ignored | 0 |

## Coverage

| Scenario | Status | Files | Note |
| --- | --- | --- | --- |
| auth-session | traced | `modules/pwa/src/next/share-target-route.ts`, `modules/pwa/src/share/share-target.ts`, `modules/pwa/src/device-data.ts`, `modules/pwa/README.md` | The package has no sign-in or sessions of its own. Its touch points are the share route's getUser/signInPath redirect, which is limited to same-origin paths by isSameOriginPath and validated at module load, and clearDeviceData at sign-out, which clears the registered parts and posts clear-pages. Nothing beyond the CSRF and no-store findings. |
| oauth-flow | no surface | - | No OAuth or authorization-server code in modules/pwa/src. The only mention is '/oauth/' in DEFAULT_EXCLUDED_PREFIXES (source.ts), which the worker leaves alone. |
| token-scope | no surface | - | No API tokens, API keys or MCP tools in modules/pwa/src (Grep over src for token/scope finds only install-prompt and worker code). The share route's owner is the app's getUser. |
| webhook-verification | no surface | - | No inbound webhook receivers in modules/pwa. The routes are manifest, icons, version, sw.js and share target (routes.ts, share-target-route.ts). |
| command-injection | no surface | `modules/pwa/src/next/build-version.ts` | No child_process, spawn, exec or ssh in modules/pwa/src. build-version.ts only reads .next/BUILD_ID through readFileSync at a fixed path. |
| ssrf | traced | `modules/pwa/src/worker/service-worker.ts`, `modules/pwa/src/kept-files.ts`, `modules/pwa/src/share/shared-url.ts`, `modules/pwa/src/worker/source.ts` | Server side, the package never fetches: findSharedUrl only parses the shared link and hands it to the app's handle. The worker's fetches stay on the page's own origin (offline and start page, same-origin assets that findPageAssets keeps) or go to extra origins the config names. kept-files fetches with credentials 'same-origin' and redirect 'error' in the browser. |
| csrf | traced | `modules/pwa/src/next/share-target-route.ts`, `modules/pwa/src/worker/service-worker.ts`, `modules/pwa/src/next/routes.ts` | The share target's GET and POST are the only state-changing routes. GET runs handle on a cross-site navigation (finding). The manifest, icon, version and sw.js routes are read-only GETs. The worker's message handler only takes same-origin client messages. |
| rate-limit | traced | `modules/pwa/src/next/share-target-route.ts`, `modules/pwa/src/share/multipart.ts`, `modules/pwa/src/next/routes.ts` | The share route caps text fields (maxFieldBytes 16 KiB, 413), header blocks (8 KiB) and files (maxFiles 10), and streams bodies without buffering them. Per-caller rate limiting is left to the app's handle and its getUser gate. The icon route draws only names from the registry (404 otherwise) and is pre-rendered through generateStaticParams. |
| secrets | traced | `modules/pwa/src/next/build-version.ts`, `modules/pwa/src/worker/source.ts`, `modules/pwa/src/launch/script.ts` | The only environment value is SOFTURE_BUILD_VERSION, which is public by design (in sw.js and /pwa/version). Console output carries only error objects from client registration, the write queue and the wake lock. No env files or keys under modules/pwa. The inline launch script escapes '</'. |
| runtime-hardening | no surface | - | modules/pwa ships no Dockerfile, compose file, host config or CI workflow (Glob over modules/pwa finds only src, tests, README, CHANGELOG, package.json and module.json). |

## Critical

None.

## Warnings

### QR-a4d5de62: The share target's GET runs the app's handle on a cross-site navigation, with no check of where the request came from

- Severity: warning
- Category: security
- Rule: csrf
- Location: `modules/pwa/src/next/share-target-route.ts:196`
- Symbol: `createShareTargetRoute`
- Problem: Attack path: an attacker's page sends the victim to https://app/share?url=https://attacker.example&text=… (a link, or location.assign). The auth session cookie is SameSite=Lax (modules/auth/src/session-cookie.ts:30), so it goes along with a top-level GET. GET (line 196) reads the query, getUserOrRedirect finds the user from the cookie, and runHandle (line 206) calls the app's handle, which stores the share; the README example enqueues an import job for the attacker's URL. A signed-out victim, or one hit by a cross-site multipart POST (which carries no Lax cookie), is sent to signInPath with the share kept in `next` (lines 183-185), so the share runs right after they sign in. The route never reads Sec-Fetch-Site, Origin or anything else to tell the system share sheet from another site.
- Impact: Any website can put content and links of its choice into a signed-in user's account and start the app's share work (imports, saved items) under that user, without the user ever sharing anything.
- Fix: Refuse (or send to a confirm page) any request whose Sec-Fetch-Site header is `cross-site`. The system share sheet sends `none`, and the sign-in resume is `same-origin`. Or add an option so handle runs only after a same-origin confirm step, and document that the GET share is a state change that needs this guard.

## Suggestions

| ID | Category | Rule | Location | Symbol | Title | Problem | Impact | Fix |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| QR-27abc0bf | security | other-security | `modules/pwa/src/worker/service-worker.ts:169` | `isWholeAnswer` | The worker keeps authenticated pages on the device even when the server marks them Cache-Control: no-store or private | Attack path: a signed-in user opens a page the app serves with `Cache-Control: no-store` so it never lands on disk. navigate (line 396) passes every 200 HTML answer to keepPage, because isWholeAnswer (lines 169-172) checks only status, type, redirect and content type. keepPage (line 318) writes the page with its personal data into `<app>-pages-<build>`. It stays there until the user signs out explicitly through clearDeviceData or a new build arrives, and it is served offline (line 410) to whoever holds the device next, for example after a session that simply expired. | Pages the server explicitly marked never to store remain readable on a shared or lost device, which goes against the app's own caching policy. | In isWholeAnswer, for pages, refuse to keep an answer whose Cache-Control contains `no-store` (and optionally `private`), so an app can keep sensitive screens out of the worker's cache with the standard header. Document this in README §10. |
