# Changelog

Newest first. Each version lists what changed for an app that uses `@softure-ai/security`. When an app has run a version in
production, the version gets a line `verified in: <app>@<commit>` ([docs/05](../../docs/05-adoption-playbook.md),
"Definition of done"). Versions before the first one below are described in their GitHub Releases (`security@x.y.z`).

## Unreleased

- **`/csp-client` no longer imports zod.** `CspCompat`'s module set zod's `jitless` flag through zod's `config`, which
  sent zod's core (about 14 KB gzipped) to every page of the app, also to those that parse nothing (a sign-in, an
  offline screen, a 404). It now writes the flag where zod 4.6 keeps it (`globalThis.__zod_globalConfig`), which is
  what `config({ jitless: true })` does; a zod that loads later adopts the settings already there. The effect is the
  same: no `Function` probe on a parse, tested with the real zod.
  - Migrate: nothing.

## 0.2.19

- **A hash-based policy for prerendered pages** (#1968). `@softure-ai/security/csp` gets
  `buildHashContentSecurityPolicy({ hashes, development?, reportUri?, directives?, replace? })`: the same policy as
  `buildContentSecurityPolicy`, except that `script-src` is `'self'` plus the given hash sources (no nonce, no
  `'strict-dynamic'`), and `getInlineScriptHashes(html, algorithm?)`: the `'sha256-…'` sources of a page's inline
  scripts, computed as the browser does. A page served from the prerender cache (static, ISR, the 404) has no nonce, so
  it gets this policy, built from the exact HTML the cache stores. README "Content-Security-Policy for a Next.js app".
  - Migrate: nothing. An app that built the hash policy with a placeholder nonce and `replace: ["script-src"]` switches
    to `buildHashContentSecurityPolicy` and drops its own hashing.

## 0.2.18

- **`strictDynamic: false` for an app whose edge injects a script** (`createCspProxy`, `buildContentSecurityPolicy`).
  Under `'strict-dynamic'` a browser ignores `'self'` and host sources in `script-src`, so a script the edge adds to
  the HTML without the nonce (Cloudflare's Web Analytics beacon, `https://static.cloudflareinsights.com`) is blocked
  whatever `directives` allow. With `strictDynamic: false` the policy keeps `'self'` and the nonce and honours the
  hosts added to `script-src`. Default unchanged (`true`). README "Content-Security-Policy for a Next.js app".
  - Migrate: nothing.

## 0.2.17

- **Zod's JIT probe no longer reports a blocked `eval` under the nonce policy** (#1751). New entry
  `@softure-ai/security/csp-client`: `CspCompat`, a client component that renders nothing; rendered once in the root
  layout, it sets zod's `jitless` in the browser, so zod 4 skips its `Function("")` probe on the first object parse.
  The server keeps the JIT. README "Content-Security-Policy for a Next.js app".
  - Migrate: nothing. To adopt: render `<CspCompat />` in the root layout before enforcing the policy.

## 0.2.16

- **Nonce-based Content-Security-Policy for Next.js apps** (#1726, #1729). New entry `@softure-ai/security/csp`:
  `createCspProxy({ mode, development, reportUri, directives, replace, exclude, includeApi })` for the app's `proxy.ts`
  draws a nonce per request, answers with `Content-Security-Policy-Report-Only` (default) or
  `Content-Security-Policy`, and forwards the policy and `x-nonce` on the request so Next stamps its scripts;
  `buildContentSecurityPolicy`, `createCspNonce`, `getCspNonce(headers)` for an inline script of the app's own
  (`ThemeScript`'s `nonce`). Defaults: `script-src 'self' 'nonce-…' 'strict-dynamic'` (`'unsafe-eval'` only with
  `development`), no nonce in `style-src`, no `form-action`, `frame-ancestors 'none'`. `@softure-ai/security/server` gets
  `createCspReportHandler` (rate-limited, 16 KiB cap, both report formats) and `parseCspReports`; new error code
  `security.csp_report_invalid`. New entry `@softure-ai/security/testing`: `findScriptsWithoutNonce`, `readCspNonce`.
  README "Content-Security-Policy for a Next.js app".
  - Migrate: nothing. To adopt: the proxy piece last in `proxy.ts`, a `csp-report` bucket and route, `getCspNonce`
    for `ThemeScript`; switch `mode` to `"enforce"` once the reports are clean.
- Security (#1728): the package no longer pulls `css-what` 6 (GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942,
  GHSA-9j36-46c5-8qff) into an app. `htmlToReadableText` parses with `htmlparser2` and selects with `css-select` 7
  (`css-what` 8.1); `node-html-parser` is gone. Output unchanged. An app can drop its `css-what` or `css-select` override.

## 0.2.15

- **`buildSecurityHeaders(options?)` and `buildSecurityHeaderRoute(options?)`** in the new entry point
  `@softure-ai/security/headers`: one header set for every response (`Content-Security-Policy`, `X-Frame-Options`,
  `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`), pure, for
  `next.config`'s `headers()` on a VPS and on Workers. README "Security headers".
  - Migrate: an app that sets these headers itself puts `buildSecurityHeaderRoute()` first in `headers()` and drops its
    own copies; a page with a stricter policy keeps its own entry after it.

## 0.2.14

- Dependencies (#1692): `node-html-parser` ^9.0.10.

## 0.2.13

- **`createGuardedFetch(options?, seam?)`: a guarded `fetch` for a client library** that signs and sends its own
  requests (an S3 client against an endpoint a user typed): the caller's headers and body go out, the response body
  streams back, a redirect is returned and never followed. On Node every connection goes through the guarded lookup
  on the fetch's own keep-alive agents, so the address checked is the one connected to (no DNS rebinding window); on
  Cloudflare Workers the host's addresses are checked before the runtime's `fetch`. Only `https:` and port 443 by
  default (`allowHttp`, `allowedPorts`). It rejects with `GuardedFetchError` (now exported, with `code`) or with the
  reason of an aborted `init.signal`. README "A guarded `fetch` for a client library".
- **`findHostReach(hostname)`**: `"public"`, `"private"` or `"unresolved"`, for a screen that names why a typed host
  is refused before any request. New type `HostReach`.
  - Migrate: nothing. An app with its own resolve-then-fetch wrapper takes `createGuardedFetch` and drops it.

## 0.2.12

- **`handleWebhook` can refuse old events:** new option `eventTime(event)`. An event created longer ago than
  `webhookDeliveries.retentionDays` is answered 200 without `handle`, so a captured delivery resent after its ledger
  rows were pruned no longer runs the work again. README §11 now calls subject keys pseudonymous.
  - Migrate: nothing; pass `eventTime` for a provider whose events carry their creation time.
- **`handleWebhook` treats a resent delivery under a new id as a replay:** the delivery id header (`X-GitHub-Delivery`,
  `X-Shopify-Webhook-Id`) is not covered by the signature, so a captured delivery could be resent with a new id and
  run the work again. When the id comes from the header, the route now also records a key of the signed bytes
  (`sha256:<hex>`) in the same transaction; either one seen before skips the work. A provider's own retries are
  unchanged. A sender whose id is read from the event (`deliveryId`) records only that id, as before.
  - Migrate: nothing. Each header-id delivery takes two rows of `security.webhook_deliveries`, pruned as before.
- **`handleWebhook` logs a failure's kind only** (`webhook "github" failed: Error`, plus the SQLSTATE of a query
  error), never the message, which for a query error holds its parameters and so the event's data.
  - Migrate: nothing; log your own details from `handle` when you need them.

## 0.2.11

- `clientIpFromEnv(env)`, `readClientIpSource(env)` and `createClientIpResolver(source)`: the client-IP resolver an
  app's environment names (`CLIENT_IP_SOURCE`: `cloudflare` by default, `forwarded-for` with `TRUSTED_PROXY_HOPS`, or
  `header:<name>`), for an app that runs behind Cloudflare when hosted and behind its own proxy when self-hosted. An
  invalid value throws with the reason. Moved from an adopting app.
  - Migrate: nothing.

## 0.2.10

- **`edgeProofIp({ resolver, secret, header? })` (#1329):** a resolver wrapper for an app on a network it shares with
  other containers (`softure-deploy init --edge`), where any of them could reach the app directly and choose its own
  `CF-Connecting-IP`, and with it its own rate-limit key. The inner resolver is trusted only when the proof header
  (`EDGE_PROOF_HEADER`, `x-softure-edge-proof`) carries the secret the app's router sets (constant-time comparison);
  otherwise the request is unidentified and refused by default. `secret: undefined` returns the inner resolver as it
  is (dev and test stacks); a secret under 16 characters throws. README "Shared edge network".
- Migrate: an app deployed with `--edge` wraps its resolver,
  `clientIp: edgeProofIp({ resolver: cloudflareIp(), secret: process.env.EDGE_PROOF_SECRET })`, and its router sets
  the header (`@softure-ai/deploy` 0.7.2's `init --edge` writes the middleware; an existing compose file adds it as
  that CHANGELOG shows). Other apps: nothing.

## 0.2.9

- `./jobs` is declared Workers-safe (`softure.workers`, runtime-providers RP-4): its handlers run from the
  Workers Cron Trigger of `@softure-ai/jobs/workers` as well as from the Node worker.
  - Migrate: nothing.

## 0.2.8

- Runs on Cloudflare Workers (runtime-providers RP-5): the manifest declares `runtimes: ["node", "workers"]` and
  `softure.workers` lists `.`, `./server`, `./signed-request` and `./readable-text`. Workers' `node:http` refuses a
  `lookup`, so there `sendGuardedRequest`, `fetchGuardedPage` and `downloadGuardedFile` check every resolved address
  just before the request instead of inside the socket; the new seam field `pinLookup` picks the way (`true` on Node,
  `false` on Workers). The time limit covers that check, and the refusals and codes are the same on both runtimes.
  - Migrate: nothing. Node keeps the pinned lookup.

## 0.2.7

- `downloadGuardedFile(url, { timeoutMs, maxBytes, maxRedirects?, accept?, userAgent?, allowedPorts?, requireHttps? },
  consume, seam?)` in `@softure-ai/security/server`: a file at a URL someone else chose, with the SSRF guard of
  `fetchGuardedPage` on every hop, streamed to `consume` chunk by chunk (never held in memory), capped at `maxBytes`
  after decompression (a declared `content-length` over it is refused before `consume` runs), under one time limit.
  `consume` runs only for a 2xx answer; any other status comes back as `consumed: false`. `requireHttps` refuses a hop
  that is not `https:`. README "Downloading a file".
- `fetchGuardedPage` now shares its redirect loop with the download; its behaviour is unchanged.
- Migrate: nothing required.

## 0.2.6

- `node-html-parser` ^9.0.6 (was ^6.1.13). `htmlToReadableText` output is unchanged.

## 0.2.5

- `handleWebhook(ctx, request, { source, maxBytes, sender, secret, schema, deliveryId?, handle })` in
  `@softure-ai/security/server` (#665): the whole route of a third-party webhook in one call, a web `Request` in and a
  `Response` out. The order is fixed: size limit, signature over the raw bytes, JSON parse and zod validation, then
  `recordDeliveryOnce` and `handle` in one transaction. Answers 200 (done or replay), 413, 400, 401 and 500, with
  `{ error: <code> }` bodies only. A body that is not JSON now answers 400 instead of throwing. New codes
  `security.webhook_payload_invalid` and `security.webhook_failed` (English messages added; an app with its own
  translation adds `errors.webhook_payload_invalid` and `errors.webhook_failed`).
- `WEBHOOK_SENDERS` (`github`, `githubSha1`, `shopify`, `lemonSqueezy`) and the `WebhookSender` type in
  `@softure-ai/security` and `/signed-request` (#665): the README's preset table as constants.
- `signWebhookRequest({ url, sender, secret, body, deliveryId?, headers? })` in the same entries (#665): a signed POST
  for tests of a webhook route.
- Migrate: nothing required. An app with a hand-written webhook route (README "Third-party webhooks", before) can
  replace it with `handleWebhook` and a zod schema of the event; the answers stay the same except a body that is not
  JSON or does not match the schema, now 400 `security.webhook_payload_invalid`.

## 0.2.4

- `fetchGuardedPage(url, { timeoutMs, maxBytes, maxRedirects?, accept?, userAgent?, allowedPorts?, allowTruncation? },
  seam?)` in `@softure-ai/security/server` (#636): a GET of a page at a URL someone else chose (saved links, link
  previews, page summaries). Redirects are followed (default 5) and every hop goes through the same checks as
  `sendGuardedRequest`, the guarded lookup included; one time limit covers the whole fetch; the body comes back as a
  `Uint8Array` capped at `maxBytes` after gzip, deflate or brotli is undone, with `status`, `finalUrl`, `contentType`,
  `charset` and `truncated`. Default ports `[80, 443]`. New code `security.outbound_too_large` (with
  `allowTruncation: false`; English message added, an app with its own translation adds `errors.outbound_too_large`).
- `htmlToReadableText(html, { baseUrl })` in the new entry point `@softure-ai/security/readable-text` (#636): the page's `title`, `description`,
  main text and absolute links, with no network and no script. New dependency `node-html-parser`.
- `verifyWebhookSignature({ secret, header, body, algorithm, encoding, prefix? })` and `signWebhookBody(…)` in
  `@softure-ai/security` and `@softure-ai/security/signed-request` (#638): third-party webhook signatures, an HMAC
  (`"sha256"` or `"sha1"`) over the raw body in `"hex"` or `"base64"`, optionally behind a prefix such as `sha256=`, no
  timestamp. Constant-time byte comparison, secret lists for rotation, fails closed with `security.signature_invalid`.
  README "Third-party webhooks" lists GitHub, Shopify and Lemon Squeezy presets.
- A webhook delivery ledger (#638): migration `0002_create_webhook_deliveries.sql` (`security.webhook_deliveries`),
  `recordDeliveryOnce(ctx, { source, deliveryId })` → `Ok<true>` the first time, `Ok<false>` for a replay, and
  `forgetDelivery` / `pruneWebhookDeliveries` in `@softure-ai/security/server`; option
  `webhookDeliveries: { retentionDays }` (default 30); job `security.prune-webhook-deliveries` (daily) in
  `@softure-ai/security/jobs`. New code `security.delivery_id_invalid` (English message added; an app with its own
  translation adds `errors.delivery_id_invalid`).
- Migrate: run `softure migrate` (one new table). An app with `...securityJobSchedules` and `...securityJobHandlers`
  gets the new daily job without changes. An app that verifies a provider's webhook with its own code replaces the
  comparison with `verifyWebhookSignature` and its duplicate check with `recordDeliveryOnce`.
- Nothing else to migrate: `sendGuardedRequest` and `verifySignedRequest` behave as before.

## 0.2.3

- `sendGuardedRequest(url, { method, headers?, body?, timeoutMs, allowedPorts? }, seam?)` and `isPublicAddress(address)`
  in `@softure-ai/security/server` (#479): a request to a URL someone else chose (RFC 8058 one-click unsubscribe,
  webhook targets, link previews) that refuses non-public targets. Every resolved address is checked inside the
  socket's lookup (no DNS rebinding window, `{ all: true }` answered as a list), IP literals are checked before
  connecting, `agent: false`, no redirects, one time limit, the status only. RFC 6890 special-purpose ranges for IPv4
  and IPv6 are refused, IPv4-mapped IPv6 included. New codes `security.outbound_invalid_url`,
  `security.outbound_blocked`, `security.outbound_timeout`, `security.outbound_failed` (English messages added; an app
  with its own translation adds `errors.outbound_*`).
- Migrate an app that keeps its own guard: replace its outbound call with `sendGuardedRequest` (pass
  `allowedPorts` if it accepted ports other than 443), map the four codes onto its own outcomes, and switch its tests
  to the third argument (`isAllowedAddress`, `resolveHost`, `request`) to reach a fake server on loopback; then delete
  the local address list and lookup.

## 0.2.2

- `@softure-ai/security/jobs` (#491): `securityJobHandlers` and `securityJobSchedules` run `pruneRateLimits` hourly
  as a `@softure-ai/jobs` schedule; `@softure-ai/jobs` (^0.1.1) is a new optional peer. Migrate (optional): an app with
  `@softure-ai/jobs` adds `...securityJobSchedules` to `jobs({ schedules })` and `...securityJobHandlers` to its
  worker's handlers, then removes its own cron. Without jobs nothing changes.

## 0.2.1

- `readSmallBodyBytes(request, { maxBytes })`: the body as raw bytes with the same streaming cap as `readSmallBody`,
  for a body that is not UTF-8 (a raw MIME message in ISO-8859-2 or Windows-1250) and for verifying a signature over
  the exact bytes. `readSmallBody` is unchanged.
- `signRequestBody` and `verifySignedRequest` (#469): HMAC-SHA256 over `"<unix seconds>.<body>"`, header
  `t=<seconds>,v1=<hex>`, a freshness window (`toleranceSeconds`, default 300), constant-time comparison, several
  secrets or `v1` values for rotation; fails closed with the new code `security.signature_invalid` (English message
  added; an app with its own translation adds `errors.signature_invalid`). Web Crypto only; the new entry
  `@softure-ai/security/signed-request` imports nothing else, so an edge worker signs with the same code.
- Migrate an app that keeps its own verifier: read the body with `readSmallBodyBytes`, replace the local check with
  `verifySignedRequest({ secret, header, body: bytes, now: new Date() })` and its tests with a round trip through
  `signRequestBody`; on the sending worker, sign the raw bytes with `signRequestBody` from
  `@softure-ai/security/signed-request` and drop a base64-in-JSON envelope. The header format is the same
  `t=,v1=` scheme, so a verifier that already signs `"<t>.<body>"` keeps working during the switch.
## 0.2.0

- **Breaking (#446):** the built-in `pl` dictionary is gone; English is the only built-in copy and the fallback for
  every other locale, which is now any BCP 47 tag. Migrate: an app that shows Polish keeps its own translation and
  passes it as the overrides for its locale, `security({ messages: { pl: myTranslation } })`; a key it leaves out
  reads English.

## 0.1.8

- Bucket definitions take an optional `key: "ip" | "account" | "subject"`: what the bucket counts by
  (`RATE_LIMIT_KEY_KINDS`, `RateLimitKeyKind`). Configs without it parse unchanged; an unknown kind is refused.
- `listRateLimitBuckets(config)` in `@softure-ai/security/server`: the configured buckets with name, limit, window
  and `key`, for the privacy policy's list of IP-keyed processing.
- `overrideBuckets(defaults, overrides)`: a copy of a package's bucket defaults with some thresholds changed, keeping
  the rest of each bucket; an unknown name throws. `RateLimitBucketInput` is exported.

## 0.1.7

- New `unidentified` option: `"refuse"` (the default, as before) or `{ key }`, which counts every request no
  resolver identifies under one shared key `unidentified:<key>`, for a stack with no edge in front (`next dev`, a test
  stack). `identifyClient` then returns `Ok<"unidentified:<key>">`.
- README: the same-image setup (a deploy-time variable switches the fallback on the test stack only) and why proxy
  headers behind Cloudflare carry the edge's address, not the client's.

## 0.1.6

- Described in the GitHub Release `security@0.1.6`.
