# @softure-ai/security

Rate limits for public entry points, a client-IP resolver that matches the app's hosting, and a
size-capped request body reader. Built from FIRE_TRACKER's limiter (`src/db/auth-attempts.ts`,
`src/lib/read-small-body.ts`); the difference is that a client whose address cannot be resolved is
refused by default instead of sharing one bucket with every other such client (§3, `unidentified`).

## 1. What it provides

Fixed-window rate limits in Postgres with buckets from configuration, pluggable client-IP
resolvers and `readSmallBody`, so every public route and server action can refuse floods before
they cost anything. Webhook-style endpoints read the raw body with `readSmallBodyBytes` and check a
shared-secret signature with `verifySignedRequest`; the sender signs with `signRequestBody` (§4,
"Signed requests"). Webhooks from third-party products (a code host, a shop, a payment provider) are checked in the
provider's own format with `verifyWebhookSignature`, and their retries are skipped with `recordDeliveryOnce` (§4,
"Third-party webhooks"). A request to a URL someone else chose goes through `sendGuardedRequest`, which refuses
private and other non-public targets (§4, "Requests to third-party URLs"); a page behind such a URL is fetched with
`fetchGuardedPage` and turned into plain text with `htmlToReadableText` (§4, "Fetching a page"). Every response gets
the same security headers (frame denial, `nosniff`, a referrer policy, HSTS and a Content Security Policy) from
`buildSecurityHeaderRoute` (§4, "Security headers").
A Next.js app that wants a nonce-based policy instead gets one from its proxy, with a report route and a test
helper (§4, "Content-Security-Policy for a Next.js app").

## 2. Installation

```bash
npm install @softure-ai/security @softure-ai/core @softure-ai/db drizzle-orm
```

## 3. Configuration

```ts
import { defineSoftureConfig } from "@softure-ai/core";
import { cloudflareIp, security } from "@softure-ai/security";

export default defineSoftureConfig({
  // database, locale, timezone, appOrigin …
  modules: [
    security({
      clientIp: cloudflareIp(),
      buckets: {
        login: { limit: 50, windowMinutes: 15, key: "ip" },
        "login-account": { limit: 10, windowMinutes: 15, key: "account" },
        register: { limit: 5, windowMinutes: 15, key: "ip" },
      },
    }),
  ],
});
```

| Option | Type | Default | Meaning |
| --- | --- | --- | --- |
| `clientIp` | `ClientIpResolver \| ClientIpResolver[]` | required | Where the client address comes from; several are tried in order. |
| `buckets` | `Record<string, { limit: number; windowMinutes: number; key?: "ip" \| "account" \| "subject" }>` | required, at least one | Named limits: `limit` attempts per fixed window of `windowMinutes` (1 to 10080). Names are lowercase letters, digits, `_`, `.` and `-`. `key` says what the bucket counts by (below). |
| `unidentified` | `"refuse" \| { key: string }` | `"refuse"` | What happens to a request no resolver identifies: refused with `security.client_unidentified`, or counted under one shared key `unidentified:<key>` (the key follows the bucket name rule). |
| `ipv6Subnet` | `number` (1-128) | `64` | IPv6 clients are keyed by this network; one subscriber usually owns a whole /64. |
| `cleanupProbability` | `number` (0-1) | `0.01` | Chance that a consumed attempt also deletes expired rows. |
| `webhookDeliveries` | `{ retentionDays?: number }` (1-365) | `{ retentionDays: 30 }` | How long a webhook delivery id is kept (`recordDeliveryOnce`); keep it past the provider's retry window. |

**What a bucket counts by.** `key` states the processing; the limiter itself does not read it. `"ip"`:
the client address (`identifyClient`), also when combined with another value; `"account"`: one account
(its user id or its login email); `"subject"`: any other value passed through `subjectKey` (an address
on a waitlist). Every bucket default a package exports (`AUTH_RATE_LIMIT_BUCKETS` and the others)
declares it. `listRateLimitBuckets(config)` from `@softure-ai/security/server` lists the configured
buckets with `name`, `limit`, `windowMinutes` and `key` (`undefined` when a definition leaves it out),
so the privacy policy's list of IP-keyed processing comes from the config instead of a hand-kept copy:

```ts
const ipKeyed = listRateLimitBuckets(config).filter((bucket) => bucket.key === "ip").map((bucket) => bucket.name);
```

**Changing one threshold.** `overrideBuckets(defaults, overrides)` returns a copy of a package's
defaults with the named fields changed; the rest of each bucket, its `key` included, stays. A name the
defaults lack is a type error and throws, so a typo never adds a bucket nothing counts in.

```ts
buckets: { ...overrideBuckets(AUTH_RATE_LIMIT_BUCKETS, { login: { limit: 500 } }), ...WAITLIST_RATE_LIMIT_BUCKETS },
```

**Resolvers.** Pick the one that matches what stands in front of the app; trusting a header the
edge does not set or overwrite lets any client choose its own key.

| Resolver | Reads | Use when |
| --- | --- | --- |
| `cloudflareIp()` | `CF-Connecting-IP` | the origin accepts traffic from Cloudflare only |
| `edgeProofIp({ resolver, secret })` | the proof header (`X-Softure-Edge-Proof`), then `resolver` | the app shares a network with other containers (`softure-deploy init --edge`): see below |
| `forwardedForIp({ trustedProxies: 1 })` | `X-Forwarded-For`, n-th entry from the right | a known number of proxies (Traefik, nginx, a load balancer) append to the header |
| `forwardedForIp({ trustedProxies: ["10.0.0.0/8"] })` | `X-Forwarded-For`, first entry from the right that is not a trusted proxy | the proxies have known addresses or ranges |
| `headerIp("x-real-ip")` | a header holding one address | the edge overwrites that header |
| `(headers) => string \| null` | anything | your own; the result is normalised, and a value that is not an address counts as no match |

**From the environment.** An app that runs behind different edges by configuration (hosted behind Cloudflare,
self-hosted behind its own proxy) reads the choice from `CLIENT_IP_SOURCE`: `clientIpFromEnv(process.env)` gives
`cloudflareIp()` when it is unset or `cloudflare`, `forwardedForIp({ trustedProxies: n })` for `forwarded-for` (with
`TRUSTED_PROXY_HOPS=n`, 1 by default, at most 20) and `headerIp(name)` for `header:<name>`. Any other value throws with
the reason, so a wrong setting stops the app at start instead of falling back. `readClientIpSource(env)` returns the
parsed choice (`{ kind: "invalid", reason }` included) and `createClientIpResolver(source)` builds it, for an app that
checks its settings separately.

```ts
security({ clientIp: clientIpFromEnv(process.env), buckets });
```

Entries left of the trusted proxies' entries came from the client and are never used. A missing,
short or garbled header resolves to nothing. Addresses are normalised: a port and IPv6 brackets are
removed, IPv4-mapped (and the deprecated IPv4-compatible) IPv6 becomes IPv4, IPv6 is written in full lowercase groups.

**Shared edge network.** "Accepts traffic from Cloudflare only" is about who can reach the app, not
only the server's firewall. An app set up with `softure-deploy init --edge=<network>` joins a Traefik
network that other projects' containers share; any of them can call `app:3000` directly and send a new
`CF-Connecting-IP` (or `X-Forwarded-For`) on every request, past the router's own rules. Wrap the
resolver in `edgeProofIp`: the app's router sets a secret header (init writes the middleware and the
`EDGE_PROOF_SECRET` secret), and the inner resolver is trusted only on a request that carries it.

```ts
security({
  clientIp: edgeProofIp({ resolver: cloudflareIp(), secret: process.env.EDGE_PROOF_SECRET }),
  buckets: { ...AUTH_RATE_LIMIT_BUCKETS },
});
```

A request without the proof, or with a wrong one, resolves to nothing and is refused as unidentified
(below). Without a secret (`secret: undefined`: `next dev`, a test stack) the inner resolver is used as
it is; a secret shorter than 16 characters throws, so generate one (`openssl rand -hex 32`). The header
is `EDGE_PROOF_HEADER` (`x-softure-edge-proof`) unless `header` names another. The comparison is
constant-time. The value sits in the router's labels: keep the shared Traefik's API and dashboard off
the network the apps share.

**Unidentified clients.** A request that no resolver identifies is refused by default
(`security.client_unidentified`): in production that means the edge was bypassed, and counting all
such requests in one bucket would let one client lock out all the others. A stack with no edge in
front (`next dev`, an integration stack behind a proxy only) has no header to read, so every request
there is unidentified. For such a stack, choose a shared fallback explicitly with
`unidentified: { key: "local" }`: every unidentified request is then counted under
`unidentified:local`, while a request a resolver does identify keeps its own `ip:` key. That is what a
single developer or a test runner wants, and exactly what production must not do, so keep it out of
the production configuration. A test suite that logs in many times from one stack raises the `login`
bucket (auth README §3).

**One image, several stacks.** `NODE_ENV` cannot tell production from a test stack that runs the
same production image (`NODE_ENV=production` in both). Switch the fallback at deploy time instead:
an environment variable set on the test stack only, read by the app's own config.

```ts
// RATE_LIMIT_SHARED_FALLBACK=1 is set on the integration stack only (no Cloudflare in front).
// `next dev` runs with NODE_ENV=development and needs the fallback as well.
const hasSharedFallback =
  process.env.RATE_LIMIT_SHARED_FALLBACK === "1" || process.env.NODE_ENV !== "production";

security({
  clientIp: cloudflareIp(),
  unidentified: hasSharedFallback ? { key: "test-stack" } : "refuse",
  buckets: { ...AUTH_RATE_LIMIT_BUCKETS },
});
```

Production behind Cloudflare keys every request by `CF-Connecting-IP`; the test stack and `next dev`
send no such header and share one bucket. The module itself reads no environment variable (§6).

**Proxy headers behind Cloudflare.** Behind Cloudflare and a proxy (Cloudflare → Traefik, nginx or a
load balancer), the right end of `X-Forwarded-For` and `X-Real-IP` hold the address of the
Cloudflare edge that forwarded the request, not the client's. A resolver list whose first match is
`forwardedForIp(…)` or `headerIp("x-real-ip")` then puts every visitor of one edge into one bucket.
Behind Cloudflare, `cloudflareIp()` is the resolver that sees the client. Use the proxy resolvers
only on a stack where that proxy is the first thing in front of the app, never in a configuration
that also runs behind Cloudflare.

## 4. Mounting

Nothing to mount: the module has no routes or pages. Call it from your route handlers and server
actions, before the work it guards:

```ts
import { readSmallBody } from "@softure-ai/security";
import { consumeRateLimit, identifyClient } from "@softure-ai/security/server";

export async function POST(request: Request): Promise<Response> {
  const ctx = { db, clock: systemClock, config };
  const client = identifyClient(ctx, request.headers);
  if (!client.ok) return Response.json({ error: client.error }, { status: 400 });

  const limit = await consumeRateLimit(ctx, { bucket: "beacon", key: client.value });
  if (!limit.ok) {
    return Response.json({ error: limit.error }, { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds) } });
  }

  const body = await readSmallBody(request, { maxBytes: 256 });
  if (!body.ok) return Response.json({ error: body.error }, { status: body.error === "security.body_too_large" ? 413 : 400 });
  // … the work
}
```

In a server action, pass `await headers()` from `next/headers` to `identifyClient`.

| Function (`@softure-ai/security/server`) | Returns |
| --- | --- |
| `identifyClient(ctx, headers)` | `Ok<"ip:…">`, `Ok<"unidentified:<key>">` with a shared fallback, or `Err<"security.client_unidentified">` |
| `subjectKey(subject)` | `"subject:<32 hex of sha256>"`, a key for an email or a user id |
| `consumeRateLimit(ctx, { bucket, key })` | `Ok<{ remaining, resetAt }>` or `Err<"security.rate_limited">` with `retryAfterSeconds` and `resetAt` |
| `resetRateLimit(ctx, { bucket, key })` | forgets a key's attempts, e.g. after a successful login |
| `pruneRateLimits(ctx)` | deletes rows two windows after they started |

**Key by address and by subject separately.** A login that should stop both a flood from one
address and a distributed attack on one account consumes two buckets: `login` with the client key
and `login-account` with `subjectKey(email)`. Never glue them into one key (`ip|email`): a flood
then gets a fresh bucket per email.

**Failures.** Rate limits and body errors are values. An unknown bucket, an empty or over-long key
(over 200 characters) and calling the functions when the module is not enabled throw: they are bugs.
Database errors propagate; wrap the call like any query and answer with `safeError` from
`@softure-ai/core`, so no SQL reaches the client.

### Signed requests

An endpoint called by a machine you control (an edge worker that forwards mail, a CI callback, a
provider without its own SDK) authenticates the call with a shared secret: the sender sends an
HMAC-SHA256 of `"<unix seconds>.<body>"` in a header, `t=<seconds>,v1=<64 hex>`, and the app checks it
within a freshness window. The header name is the app's choice.

```ts
import { readSmallBodyBytes, verifySignedRequest } from "@softure-ai/security";

export async function POST(request: Request): Promise<Response> {
  const body = await readSmallBodyBytes(request, { maxBytes: 5 * 1024 * 1024 });
  if (!body.ok) return Response.json({ error: body.error }, { status: body.error === "security.body_too_large" ? 413 : 400 });

  const signed = await verifySignedRequest({
    secret: process.env.INBOUND_MAIL_SECRET,
    header: request.headers.get("x-signature"),
    body: body.value,
    now: new Date(),
  });
  if (!signed.ok) return Response.json({ error: signed.error }, { status: 401 });
  // … parse body.value (raw bytes: a MIME message keeps its own charset)
}
```

The sender, for example a Cloudflare Worker, imports the signer from the side-effect-free entry
`@softure-ai/security/signed-request` (Web Crypto only, no module factory):

```ts
import { signRequestBody } from "@softure-ai/security/signed-request";

const raw = new Uint8Array(await new Response(message.raw).arrayBuffer());
const signature = await signRequestBody({ secret: env.INBOUND_MAIL_SECRET, body: raw, now: new Date() });
await fetch(env.APP_INBOUND_URL, { method: "POST", body: raw, headers: { "x-signature": signature } });
```

| Function (`@softure-ai/security`) | Returns |
| --- | --- |
| `readSmallBodyBytes(request, { maxBytes })` | `Ok<Uint8Array>` (the bytes as sent), `Err<"security.body_too_large">` or `Err<"security.body_unreadable">` |
| `signRequestBody({ secret, body, now })` | `t=<seconds>,v1=<hex>`, one `v1` per secret; throws on a secret under `MIN_SIGNING_SECRET_LENGTH` (32) characters |
| `verifySignedRequest({ secret, header, body, now, toleranceSeconds? })` | `Ok<undefined>` or `Err<"security.signature_invalid">` |

**Fails closed.** A missing, empty or short secret, a missing or malformed header (no `t`, a repeated
`t`, no well-formed `v1`), a timestamp more than `toleranceSeconds` (default
`SIGNED_REQUEST_TOLERANCE_SECONDS`, 300) from `now` in either direction, and a wrong MAC all give
`security.signature_invalid`. MACs are compared in constant time. Verify the exact bytes received,
before decoding or parsing them.

**Rotating a secret.** Both sides take one secret or a list. Deploy the receiver with
`[newSecret, oldSecret]`, then switch the sender to `newSecret` (or let it sign with both, which
writes one `v1` per secret), then drop `oldSecret` from the receiver.

### Third-party webhooks

A webhook from a product you do not control is signed in that product's format: an HMAC of the raw request body
under a secret the provider issued, written in hex or base64 in a header of its own, sometimes behind a prefix, with
no timestamp. `verifyWebhookSignature` checks any such format; the format is three values, not a provider SDK.

The route for one sender is a `handleWebhook` call. It takes the web `Request` and returns the `Response`, so on
Next.js it is the route handler body:

```ts
import { WEBHOOK_SENDERS } from "@softure-ai/security";
import { handleWebhook } from "@softure-ai/security/server";

const issueEventSchema = z.object({ action: z.string(), issue: z.object({ id: z.number() }) });

export function POST(request: Request): Promise<Response> {
  return handleWebhook({ db, clock: systemClock, config }, request, {
    source: "github",
    maxBytes: 1024 * 1024,
    sender: WEBHOOK_SENDERS.github,
    secret: process.env.GITHUB_WEBHOOK_SECRET,
    schema: issueEventSchema,
    handle: async (event, { db: tx }) => {
      // The work, with the delivery's transaction: store the event or `enqueueJob({ db: tx, … }, …)`.
    },
  });
}
```

The order is fixed: the size limit, the signature over the raw bytes, then parsing and validating the event, then
the delivery recorded (`recordDeliveryOnce`) and `handle` run in one transaction. Nothing is parsed before the
signature verifies and nothing is recorded before the event validates. Error bodies are `{ "error": "<code>" }`,
never a message:

| Status | Code | When |
| --- | --- | --- |
| 200 | none | the work is done, or the delivery is a replay (the work is skipped) |
| 413 | `security.body_too_large` | the body is over `maxBytes` |
| 400 | `security.body_unreadable` | the body could not be read |
| 401 | `security.signature_invalid` | the signature does not verify, or `secret` is missing or empty |
| 400 | `security.webhook_payload_invalid` | the body is not UTF-8 JSON, or `schema` refuses it |
| 400 | `security.delivery_id_invalid` | the delivery id is missing, empty, over 200 characters or holds control characters |
| 500 | `security.webhook_failed` | `handle` (or the database) threw: logged with the error's kind only (a query error's message carries its parameters), rolled back, so the sender's retry is processed |

A sender without a delivery id header (Lemon Squeezy) gets `deliveryId: (event) => event.meta.webhook_id`, read from
the validated event. A sender the presets lack is any `{ header, algorithm, encoding, prefix?, deliveryIdHeader? }`
(`WebhookSender`). A missing `deliveryIdHeader` without `deliveryId`, and a malformed `source`, throw before the
request is read: both are configuration bugs.

**Testing a route.** `signWebhookRequest({ url, sender, secret, body, deliveryId?, headers? })` builds the POST the
sender would send, signed with `signWebhookBody`:

```ts
const request = await signWebhookRequest({
  url: "https://app.example/api/webhooks/github",
  sender: WEBHOOK_SENDERS.github,
  secret: "test-secret",
  body: JSON.stringify({ action: "opened", issue: { id: 42 } }),
  deliveryId: "d-1",
});
expect((await POST(request)).status).toBe(200);
```

**By hand.** For a flow `handleWebhook` does not fit (a body that is not JSON, work that cannot share the
transaction), the same steps are public: `readSmallBodyBytes` (413/400), `verifyWebhookSignature` (401), a guarded
parse, then `recordDeliveryOnce` in the work's transaction, or `forgetDelivery` when the work fails outside it.

**Presets.** The formats of a few common senders, from their public documentation, exported as `WEBHOOK_SENDERS`
(`@softure-ai/security` and `/signed-request`); check the provider's current docs when adding one.

| Preset | Signature header | `algorithm` | `encoding` | `prefix` | Delivery id header |
| --- | --- | --- | --- | --- | --- |
| `github` | `X-Hub-Signature-256` | `"sha256"` | `"hex"` | `"sha256="` | `X-GitHub-Delivery` |
| `githubSha1` | `X-Hub-Signature` | `"sha1"` | `"hex"` | `"sha1="` | `X-GitHub-Delivery` |
| `shopify` | `X-Shopify-Hmac-Sha256` | `"sha256"` | `"base64"` | none | `X-Shopify-Webhook-Id` |
| `lemonSqueezy` | `X-Signature` | `"sha256"` | `"hex"` | none | none: deduplicate on an id in the verified payload |

A sender that signs `"<timestamp>.<body>"` and writes `t=<seconds>,v1=<hex>` (Stripe's `Stripe-Signature`) already
matches `verifySignedRequest` (§4, "Signed requests"), which also bounds the timestamp.

| Function | Returns |
| --- | --- |
| `handleWebhook(ctx, request, { source, maxBytes, sender, secret, schema, deliveryId?, eventTime?, handle })` (`/server`) | the `Response` (table above) |
| `signWebhookRequest({ url, sender, secret, body, deliveryId?, headers? })` (`@softure-ai/security` and `/signed-request`) | a signed `Request`, for tests of a route |
| `verifyWebhookSignature({ secret, header, body, algorithm, encoding, prefix? })` (`@softure-ai/security` and `/signed-request`) | `Ok<undefined>` or `Err<"security.signature_invalid">` |
| `signWebhookBody({ secret, body, algorithm, encoding, prefix? })` (same entries) | the header value the provider would send, for tests of a handler |
| `recordDeliveryOnce(ctx, { source, deliveryId })` (`/server`) | `Ok<true>` the first time, `Ok<false>` for a replay, or `Err<"security.delivery_id_invalid">` |
| `forgetDelivery(ctx, { source, deliveryId })` (`/server`) | forgets one delivery, so the next retry is processed |
| `pruneWebhookDeliveries(ctx)` (`/server`) | deletes ids older than `webhookDeliveries.retentionDays` |

**Fails closed.** A missing or empty secret (also one empty entry of a list), a missing header, a missing or
different prefix (matched exactly, case included), a MAC that is not exactly one digest in the encoding (hex in
either case; standard base64, padding optional, no base64url) and a wrong MAC all give `security.signature_invalid`.
MACs are compared as bytes in constant time. The secret is used as its UTF-8 bytes, the way these providers sign;
unlike `verifySignedRequest`, no minimum length is enforced, since the provider chose it. Secret lists rotate as in
"Signed requests". Verify the bytes received: parsed and re-serialised JSON does not match.

**Replays.** These signatures carry no timestamp, so a captured request verifies forever. Providers retry a
delivery with the same id until they get a 2xx, and `recordDeliveryOnce` turns every repeat into `Ok<false>`: answer
200 and skip the work. The record is one `INSERT … ON CONFLICT DO NOTHING`, so of two parallel retries exactly one is
first. Record it in the work's transaction (above): when the work fails, the record rolls back and the provider's
retry is processed. When the work cannot share the transaction, record first and call `forgetDelivery` when the work
fails.

A delivery id read from a header (`deliveryIdHeader`) is not covered by the signature: someone holding one captured
delivery could resend its bytes under a new id. So when the id comes from the header, `handleWebhook` also records a
key of the signed bytes (`sha256:<hex>`, under the same `source`) in the same transaction, and either one seen before
makes the delivery a replay. A provider's own retry carries the same bytes and id, so nothing changes for it. An id
read from the validated event (`deliveryId`) is signed already and is recorded alone. By hand, record such a key
yourself when the provider's id is only in a header.

`source` is the app's constant name for the sender (the bucket name rule; a malformed one throws), so two
providers' ids never collide; a `deliveryId` that is empty, longer than 200 characters or holds control characters
is `security.delivery_id_invalid`. Ids are kept for `webhookDeliveries.retentionDays` (default 30 days, well past
every retry window), then pruned (§11): a replay older than that is accepted again, unless the event carries its
creation time. Pass `eventTime: (event) => new Date(event.created_at)` (the provider's field) and an event older than
`retentionDays` is answered 200 without `handle`; an invalid date counts as old.

### Requests to third-party URLs

Some requests go to a URL the app did not choose: an RFC 8058 one-click unsubscribe address from a received
mail, a webhook target a user typed, a link preview. Sent with plain `fetch`, such a URL can point the server
at itself, the private network or a cloud metadata endpoint (SSRF). `sendGuardedRequest` from
`@softure-ai/security/server` (Node only) sends the request only to public addresses and returns nothing but
the status:

```ts
import { sendGuardedRequest } from "@softure-ai/security/server";

const sent = await sendGuardedRequest(listUnsubscribeUrl, {
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body: "List-Unsubscribe=One-Click",
  timeoutMs: 5000,
});
if (!sent.ok) return markUnsubscribeFailed(sent.error);
const delivered = sent.value.status >= 200 && sent.value.status < 300;
```

| Function (`@softure-ai/security/server`) | Returns |
| --- | --- |
| `sendGuardedRequest(url, { method, headers?, body?, timeoutMs, allowedPorts? }, seam?)` | `Ok<{ status }>`, or `Err` with `security.outbound_invalid_url`, `security.outbound_blocked`, `security.outbound_timeout` or `security.outbound_failed` |
| `isPublicAddress(address)` | `true` for a public IPv4 or IPv6 address; `false` for special-purpose ranges and anything that is not an address |

**What is refused.** `security.outbound_invalid_url`: a URL that does not parse, a scheme other than `http:`
or `https:`, credentials in the URL. `security.outbound_blocked`: a port outside `allowedPorts` (default
`[443]`, so plain `http:` on port 80 needs an explicit `[80, 443]`); an IP literal that is not public (`[::1]`,
`[::ffff:127.0.0.1]`, `0x7f.1`); a host name with **any** resolved address that is not public. Not public are the
RFC 6890 special-purpose ranges: loopback, private, link-local (cloud metadata), carrier-grade NAT,
benchmarking, documentation, multicast and reserved IPv4; for IPv6 everything outside global unicast
`2000::/3` (loopback, ULA, link-local, multicast, NAT64, IPv4-mapped and -compatible) plus Teredo and the IETF
block, 6to4 and documentation.

**How it holds.** The address check runs in the socket's own `lookup`, so the address checked is the address
connected to and a DNS answer cannot change in between (rebinding). It resolves every address and answers in
the shape Node asks for (a list when `autoSelectFamily` is on). `agent: false` keeps a pooled socket from
skipping the lookup. Redirects are not followed (a 3xx comes back as its status), one timer covers the whole
exchange up to the status, and the response is closed as soon as its status arrives.

**On Cloudflare Workers.** The same functions run there (`softure.workers` lists `.`, `./server`, `./signed-request`
and `./readable-text`). Workers' `node:http` wraps `fetch` and refuses a `lookup` option, so the check runs on every
address the host resolves to just before the request instead of inside the socket (`pinLookup`, `false` on Workers,
`true` on Node). The residual risk is a DNS answer that changes between the check and the request; Workers' `fetch`
leaves from Cloudflare's network and reaches no private network of the app, which is what the check protects on a
VPS. The refusals and error codes are the same on both runtimes.

**Testing against a fake server.** The third argument replaces the transport, the address rule and the
resolver, so a test can reach a server on loopback:

```ts
const result = await sendGuardedRequest(`http://unsubscribe.test:${port}/`, { method: "POST", timeoutMs: 2000, allowedPorts: [port] }, {
  isAllowedAddress: (address) => address === "127.0.0.1",
  resolveHost: (_host, _family, done) => done(null, [{ address: "127.0.0.1", family: 4 }]),
});
```

### Fetching a page

A saved link, a link preview or a "summarize this page" feature needs the page itself. `fetchGuardedPage` sends a
GET with the same guard on every hop: the first URL and each redirect's `Location` (resolved against the hop it came
from) pass the URL checks above and are resolved through the guarded lookup again, so a short link cannot redirect
the server to `169.254.169.254` or a host that resolves to the private network. One timer covers every hop and the
body, and the body is cut at `maxBytes` after `content-encoding` (gzip, deflate, brotli) is undone, so a small
compressed answer cannot expand past the cap.

```ts
import { htmlToReadableText } from "@softure-ai/security/readable-text";
import { fetchGuardedPage } from "@softure-ai/security/server";

const fetched = await fetchGuardedPage(savedLink.url, { timeoutMs: 10_000, maxBytes: 2_000_000 });
if (!fetched.ok) return markPreviewFailed(fetched.error);
const { status, finalUrl, contentType, charset, body } = fetched.value;
if (status !== 200 || contentType !== "text/html") return markPreviewFailed("not_a_page");
const html = new TextDecoder(charset ?? "utf-8").decode(body); // an unknown label throws a RangeError
const { title, description, text, links } = htmlToReadableText(html, { baseUrl: finalUrl });
```

| Function | Returns |
| --- | --- |
| `fetchGuardedPage(url, { timeoutMs, maxBytes, maxRedirects?, accept?, userAgent?, allowedPorts?, allowTruncation? }, seam?)` (`@softure-ai/security/server`) | `Ok<{ status, finalUrl, contentType, charset, body: Uint8Array, truncated }>`, or `Err` with the `security.outbound_*` codes above or `security.outbound_too_large` |
| `htmlToReadableText(html, { baseUrl })` (`@softure-ai/security/readable-text`) | `{ title, description, text, links: { text, url }[] }`; no network, no script |

**Options.** `maxRedirects` defaults to 5 (more hops is `security.outbound_failed`; `0` returns a 3xx as the page).
`allowedPorts` defaults to `[80, 443]`, since plain `http:` links are common and the guard holds on any port; every
hop must stay inside it. `accept` defaults to HTML first, `userAgent` to `GUARDED_PAGE_USER_AGENT`. A body longer than
`maxBytes` comes back cut with `truncated: true`, or as `security.outbound_too_large` with `allowTruncation: false`.

**What comes back.** Any status, a 404 or a 500 included, is `Ok` with its body: the caller decides. `contentType`
is the media type in lowercase without parameters; `charset` is the declared label (the `content-type` parameter,
else for HTML a `<meta charset>` or `http-equiv` in the first 1024 bytes) or `null`. Decoding stays with the caller.
An encoding the fetch cannot undo, or a body that does not decode, is `security.outbound_failed`.

**Readable text.** `htmlToReadableText` lives in its own entry point, `@softure-ai/security/readable-text`, so
`/server` does not load the HTML parser for an app that never uses it; it runs anywhere, not only on Node. It parses the HTML into a static tree (`htmlparser2`, queried with `css-select`): no script runs and
nothing is loaded. The title is `<title>`, else `og:title`, else the first `h1`; the description is the meta
description, else `og:description` (a video page often has nothing else). The text is `main` (else `body`), narrowed
to its only `article`, without scripts, styles, navigation, forms, asides, hidden nodes and the page's own header and
footer; blocks become paragraphs, list items `- ` or `1. ` lines, `pre` keeps its lines. Links stay as their text,
and `links` lists the absolute `http:`/`https:` URLs once each (resolved on `<base>`, else `baseUrl`), without
`mailto:`, `javascript:` and links to a place on the same page.

### Downloading a file

A video, an image or a document a user links to can be far larger than a page, so `downloadGuardedFile` never holds
the body in memory: after the same guard as `fetchGuardedPage` on every hop, it hands the body to the caller's
`consume` as an async iterable of chunks, capped at `maxBytes` after decompression, under one timer for the whole
download (`consume` included).

```ts
import { downloadGuardedFile } from "@softure-ai/security/server";

const downloaded = await downloadGuardedFile(
  sourceUrl,
  { timeoutMs: 300_000, maxBytes: 4 * 1024 ** 3, allowedPorts: [443], requireHttps: true },
  ({ body, contentType }) => saveFile(ctx, { ownerId, name, contentType: contentType ?? undefined, body }),
);
if (!downloaded.ok) return refuse(downloaded.error);
if (!downloaded.value.consumed) return refuse(`http_${String(downloaded.value.status)}`);
const saved = downloaded.value.value;
```

| Function (`@softure-ai/security/server`) | Returns |
| --- | --- |
| `downloadGuardedFile(url, { timeoutMs, maxBytes, maxRedirects?, accept?, userAgent?, allowedPorts?, requireHttps? }, consume, seam?)` | `Ok<{ status, finalUrl, contentType, contentLength, consumed: true, value }>` for a 2xx answer, `Ok<{ …, consumed: false }>` for any other status (its body unread), or `Err` with the `security.outbound_*` codes of `fetchGuardedPage` |

**Options.** As `fetchGuardedPage`, with `accept` defaulting to `*/*` and no truncation: a declared `content-length`
over `maxBytes` (without `content-encoding`) is `security.outbound_too_large` before `consume` runs, and a body that
passes `maxBytes` while it streams makes the iteration throw, so the download is `security.outbound_too_large` too.
`requireHttps: true` refuses a first URL or a redirect that is not `https:` (`security.outbound_invalid_url`).

**Errors of `consume`.** A failure of the body (a reset, a body that does not decode, the cap, the time limit) is
returned as its code even when `consume` catches and rethrows it. Any other error `consume` throws (a storage
failure) propagates to the caller. `consume` reads the body to its end or throws; what it leaves unread is discarded
when the download returns.

### A guarded `fetch` for a client library

A client that signs and sends its own requests (an S3 client against an endpoint a user typed, a feed reader) needs a
`fetch`, not a status. `createGuardedFetch` returns a `fetch` (`FetchFunction` of `@softure-ai/core`) with the same
guard: the caller's headers and body go out as they are, the response streams back, and a redirect is returned, never
followed. On Node every connection is opened through the guarded lookup on the fetch's own keep-alive agents, so the
address that was checked is the one connected to, and a pooled connection is always a checked one. On Cloudflare
Workers the host's addresses are checked before the runtime's `fetch`, and a host found public is not resolved again
for `rememberPublicHostMs`.

```ts
import { createGuardedFetch, findHostReach, GuardedFetchError } from "@softure-ai/security/server";

if ((await findHostReach(endpoint.hostname)) === "private") return refuse("endpoint_private");
const s3 = createS3Client({ endpoint, fetch: createGuardedFetch({ knownPublicHosts: [endpoint.hostname] }) });
```

| Function (`@softure-ai/security/server`) | Returns |
| --- | --- |
| `createGuardedFetch({ allowedPorts?, allowHttp?, knownPublicHosts?, rememberPublicHostMs? }, seam?)` | a `fetch` that rejects with `GuardedFetchError` (`code`: `security.outbound_invalid_url` for a URL that does not parse, carries credentials or is plain `http:` without `allowHttp`; `security.outbound_blocked` for a port outside `allowedPorts` (default 443) or a host with an address that is not public; `security.outbound_failed` for a host that does not resolve or any other network failure, the original as `cause`), or with the reason of an aborted `init.signal` |
| `findHostReach(hostname, { resolveHost?, isAllowedAddress? }?)` | `"public"` when every address is public, `"private"` when any is not, `"unresolved"` when the name has none; an IP literal is checked without resolving |

The fetch sets no time limit of its own: pass `init.signal` (`AbortSignal.timeout`), as `requestJson` and
`requestBytes` of `@softure-ai/core` do. `knownPublicHosts` saves the resolution on Workers only; on Node the lookup
checks each new connection anyway.

### Security headers

`@softure-ai/security/headers` builds one header set for every response, pure and runtime-free, so it holds on a VPS
and on Cloudflare Workers alike:

```ts
// next.config.ts
import { buildSecurityHeaderRoute } from "@softure-ai/security/headers";

const nextConfig = {
  // First: a later entry for a narrower path (a page's own stricter policy) wins for that path.
  headers: () => Promise.resolve([buildSecurityHeaderRoute({ contentSecurityPolicy: { development: process.env.NODE_ENV === "development" } })]),
};
```

| Header | Default |
| --- | --- |
| `Content-Security-Policy` | `default-src 'self'`; scripts and styles from `'self'` plus inline; images from `'self'`, `data:`, `blob:`, `https:`; fonts `'self' data:`; `connect-src`/`frame-src 'self'`; `object-src 'none'`; `base-uri 'self'`; `frame-ancestors 'none'` |
| `X-Frame-Options` | `DENY` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=()` |
| `Strict-Transport-Security` | `max-age=63072000` (browsers ignore it over plain HTTP) |

Options: `contentSecurityPolicy` (`false`, or extra sources per directive: `scriptSrc`, `styleSrc`, `imgSrc`,
`fontSrc`, `connectSrc`, `frameSrc`, and `development: true` for `'unsafe-eval'` under `next dev`),
`strictTransportSecurity` (`false`, or `maxAgeSeconds`, `includeSubDomains`, `preload`), `framing`
(`"deny"` or `"sameorigin"`), `referrerPolicy`, `permissionsPolicy`. A source holding `;`, `,` or whitespace throws.
There is no `form-action`: Chrome checks it against the redirect after a form post, which would break an OAuth consent
that sends the browser on to the client. Inline scripts stay allowed because a framework's hydration data and a theme
script are inline; an app that wants nonces passes `contentSecurityPolicy: false` and sets its policy with `createCspProxy` (next
section).

### Content-Security-Policy for a Next.js app

A `script-src` without `'unsafe-inline'` needs a nonce per request: Next's inline scripts (bootstrap, flight data,
`next/script`, JSON-LD) differ per page, so a request-rendered page uses a nonce (a prerendered page uses hashes,
"Prerendered pages" below). Next stamps its own scripts with the nonce it finds in
the **request's** `Content-Security-Policy` (or `…-Report-Only`) header, and a page rendered with a nonce is rendered
dynamically. `createCspProxy` draws the nonce, answers with the policy and forwards it on the request. Like the auth
guard it uses only Web `Request` and `Response`, so it goes last in the app's proxy chain:

```ts
// proxy.ts
import { createCspProxy } from "@softure-ai/security/csp";

const csp = createCspProxy({
  mode: "report-only", // "enforce" once the reports are clean
  development: process.env.NODE_ENV === "development",
  reportUri: "/api/csp-report",
  directives: { "connect-src": ["https://plausible.io"] },
});

export async function proxy(request: NextRequest): Promise<Response> {
  return csp.apply(request, guard(request) ?? channels.tag(request) ?? NextResponse.next());
}
```

```tsx
// app/layout.tsx: an inline script of the app's own takes the forwarded nonce
import { getCspNonce } from "@softure-ai/security/csp";
import { CspCompat } from "@softure-ai/security/csp-client";
import { headers } from "next/headers";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = getCspNonce(await headers());
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <ThemeScript theme={theme} nonce={nonce} /> {/* @softure-ai/ui */}
      </head>
      <body>
        <CspCompat /> {/* zod in the browser without its eval probe, below */}
        {children}
      </body>
    </html>
  );
}
```

```ts
// app/api/csp-report/route.ts, with a bucket in softure.config.ts: buckets: { "csp-report": { limit: 60, windowMinutes: 15 } }
import { createCspReportHandler } from "@softure-ai/security/server";

export const POST = createCspReportHandler(getSecurityContext, {
  bucket: "csp-report",
  onViolation: (violation) => logger.warn("csp violation", violation),
});
```

The default policy is `default-src 'self'; script-src 'self' 'nonce-…' 'strict-dynamic'; style-src 'self'
'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri
'self'; frame-ancestors 'none'`. `development` adds `'unsafe-eval'` to `script-src` (React refresh and the error overlay
need it), and `reportUri` adds `report-uri` and `report-to` (with the `Reporting-Endpoints` header). Three choices are
deliberate:

- **No nonce in `style-src`.** A nonce switches `'unsafe-inline'` off, and components (Radix, the sidebar) set
  inline `style` attributes.
- **No `form-action`.** Chrome applies it to the redirect after a form, and the OAuth consent form of
  `@softure-ai/mcp-access` redirects to the client's callback on another origin.
- **`frame-ancestors 'none'` stays.** The proxy's header takes the place of the consent page's own anti-framing
  policy (`buildOAuthConsentHeaders`) on the same path.

**Zod in the browser.** Zod 4 probes `Function("")` on its first object parse to see whether it may compile parsers.
The policy blocks it, zod falls back to its interpreter and nothing breaks, but the browser reports a `script-src`
violation with `blockedURL: "eval"` on every page that parses a form, which floods the report route and fails an e2e
that fails on any violation. `CspCompat` from `@softure-ai/security/csp-client` (a client component that renders
nothing) sets zod's `jitless` when it loads in the browser, so the probe never runs; render it once in the root
layout. Zod keeps the setting on `globalThis`, so it covers the app's own zod; the server keeps the JIT. The module
writes the setting there itself and imports no zod, so a page that parses nothing loads none. An app that
renders no shared layout calls `config({ jitless: true })` from `zod` in a client module that loads before any parse.

`directives` adds sources to a directive (or a new directive), `replace` drops a directive's defaults first, and
`null` drops a directive. `strictDynamic: false` leaves `'strict-dynamic'` out of `script-src`: a browser ignores
`'self'` and host sources under it, so a script the edge injects without the nonce (Cloudflare's Web Analytics beacon)
is blocked whatever `directives` add. An app behind such an edge passes `strictDynamic: false` and adds the host:
`directives: { "script-src": ["https://static.cloudflareinsights.com"] }`. Next's chunks stay covered by `'self'` and
its inline scripts by the nonce. The other headers (`X-Frame-Options`, `Permissions-Policy`, HSTS, …) still come from
`buildSecurityHeaderRoute({ contentSecurityPolicy: false })` in `next.config` ("Security headers" above): without
`false` the browser gets that static policy as well, and its `'unsafe-inline'` would hide what the reports show.

`apply` leaves a redirect, a prefetch (`next-router-prefetch`, `purpose: prefetch`), `/_next/static/`,
`/_next/image`, `/favicon.ico` and `/api/` unchanged (`exclude` adds prefixes, `includeApi: true` keeps `/api/`). On
a response that lets the request go on (`NextResponse.next()`, a rewrite) it forwards `content-security-policy` (or
`content-security-policy-report-only`) and `x-nonce`, extending the headers another piece already forwarded; any
other response gets only the response header.

**Prerendered pages: the hash policy.** A page served from the prerender cache (static, ISR, the 404) is built without
a request, so it has no nonce, and the proxy's per-request policy would block its inline scripts once enforced. For such
a page, build the same policy with the hashes of its inline scripts, computed from the exact HTML when the cache stores
it, and serve that policy with the cached page:

```ts
// where the app stores a prerendered page (its Next cache handler, a build step over the exported HTML)
import { buildHashContentSecurityPolicy, getInlineScriptHashes } from "@softure-ai/security/csp";

const policy = buildHashContentSecurityPolicy({
  hashes: await getInlineScriptHashes(html),
  reportUri: "/api/csp-report",
  directives: { "connect-src": ["https://plausible.io"] },
});
```

It takes the same `development`, `reportUri`, `directives` and `replace` as the nonce policy and differs from it only
in `script-src`: `'self'` plus the hashes, with no nonce and no `'strict-dynamic'` (the chunk `<script src>` tags in
prerendered HTML carry neither, so `'self'` covers them). `getInlineScriptHashes(html, algorithm?)` hashes every
inline `<script>` without `src` and with text (`sha256` by default, `sha384`, `sha512`), from the raw text with line
breaks normalised as the browser does, in document order, each once; scripts inside comments and `<textarea>` are left
out. One changed byte in a script changes its hash, so hash the HTML that is served, after any rewrite. Use the nonce
policy for request-rendered pages and the hash policy for prerendered ones; both reach the same report route.

| Function | Returns |
| --- | --- |
| `createCspProxy({ mode?, development?, strictDynamic?, reportUri?, directives?, replace?, exclude?, includeApi? })` (`/csp`) | `{ apply(request, response), headerName }`; throws on a bad option when created |
| `buildContentSecurityPolicy({ nonce, development?, strictDynamic?, reportUri?, directives?, replace? })` (`/csp`) | the header value; throws on a nonce, directive or source with whitespace, `;`, `,` or `"` |
| `buildHashContentSecurityPolicy({ hashes, development?, reportUri?, directives?, replace? })` (`/csp`) | the header value with `script-src 'self' <hashes>`; throws on a hash that is not a `'sha256-…'`, `'sha384-…'` or `'sha512-…'` source, and as above |
| `getInlineScriptHashes(html, algorithm?)` (`/csp`) | a promise of the hash sources of the page's inline scripts |
| `createCspNonce()` (`/csp`) | 16 random bytes, base64 |
| `getCspNonce(headers)` (`/csp`) | the forwarded nonce, or `undefined` |
| `CspCompat` (`/csp-client`) | a client component that renders nothing; loading it in the browser sets zod's `jitless` |
| `createCspReportHandler(getContext, { bucket, onViolation, maxBytes? })` (`/server`) | a `POST` handler: 204, 400 (`security.client_unidentified`, `security.csp_report_invalid`), 413 (`security.body_too_large`, over 16 KiB by default), 429 with `Retry-After` |
| `parseCspReports(text)` (`/server`) | `CspViolation[]` from an `application/csp-report` or `application/reports+json` body (at most 20, fields cut to 512 characters), or null |
| `findScriptsWithoutNonce(html, nonce)` (`/testing`) | the inline `<script>` tags without the nonce (scripts with `src` and JSON data blocks left out) |
| `readCspNonce(policy)` (`/testing`) | the nonce of a policy header value, as Next reads it |

A test of a rendered page reads the nonce from the response and checks every inline script:

```ts
import { findScriptsWithoutNonce, readCspNonce } from "@softure-ai/security/testing";

const response = await page.goto("/account");
const nonce = readCspNonce((await response.headerValue("content-security-policy-report-only")) ?? "");
expect(findScriptsWithoutNonce(await response.text(), nonce ?? "")).toEqual([]);
```

## 5. Migrations and tables

Schema `security`, two migrations:

| Migration | Creates |
| --- | --- |
| `0001_create_rate_limits.sql` | `security.rate_limits(bucket, identifier, attempts, window_started_at)`, primary key `(bucket, identifier)`, an index on `window_started_at` |
| `0002_create_webhook_deliveries.sql` | `security.webhook_deliveries(source, delivery_id, received_at)`, primary key `(source, delivery_id)`, an index on `received_at` |

Constraints: the bucket name format, an identifier of 1 to 200 characters, `attempts >= 1`. Each
attempt is one `INSERT … ON CONFLICT DO UPDATE`, so parallel requests cannot both slip under the
limit; the counter stops at `limit + 1`. The table holds one row per bucket and key, whatever the
number of attempts. `webhook_deliveries` checks the source name format and a delivery id of 1 to 200 characters
without control characters. Run `softure migrate` after enabling the module and after upgrading to a version with a
new migration.

## 6. Environment variables

None. A deploy-time switch for the shared fallback (§3) is the app's own variable.

## 7. Switches

None.

## 8. Appearance

No UI. Show the error codes through your own forms with the copy below.

## 9. Copy

`errors.rate_limited`, `errors.client_unidentified`, `errors.body_too_large`,
`errors.body_unreadable`, `errors.signature_invalid`, `errors.delivery_id_invalid`,
`errors.webhook_payload_invalid`, `errors.webhook_failed` and the `errors.outbound_*` keys in
`src/messages/en.ts`, one per error code
(`security.<key>`). Override them per locale: `security({ …, messages: { en: { errors: { rate_limited: "…" } } } })`.

## 10. Hooks

None. Custom client-IP resolvers are plain functions (section 3).

## 11. GDPR

The table holds rate limit keys only: client addresses (personal data) and unsalted SHA-256 prefixes of
subjects, never an email in clear text. Those prefixes are pseudonymous, not anonymous: whoever holds a dump and a list
of candidate emails can confirm which of them were counted (`listRateLimitBuckets` names the buckets keyed by address). Nothing is
exported per user. Cleanup deletes a row two windows after its window started; it runs on a share
of consumed attempts (`cleanupProbability`), so with little traffic a row can stay longer. Schedule
`pruneRateLimits` (for example hourly) when the retention period must be guaranteed.

`webhook_deliveries` holds a provider's delivery ids and when they arrived, no request content and no personal data.
Rows older than `webhookDeliveries.retentionDays` are deleted by `pruneWebhookDeliveries`; nothing calls it on its
own, so schedule it (daily is enough).

**With `@softure-ai/jobs`.** `@softure-ai/security/jobs` ships the handler and the schedule, so the worker runs the
cleanups instead of an app cron (`security.prune-rate-limits` hourly, `security.prune-webhook-deliveries` daily; jobs
README, "Schedules"):

```ts
// softure.config.ts
jobs({ schedules: { ...securityJobSchedules } }),
// src/jobs/handlers.ts (the worker's handlers)
export const handlers: JobHandlers = { ...securityJobHandlers /* , the app's own */ };
```

`@softure-ai/jobs` is an optional peer: an app without it calls `pruneRateLimits` and `pruneWebhookDeliveries` from
its own cron.

## 12. Limitations

- Fixed windows: a client can make up to twice the limit across a window boundary. Good enough to
  stop floods, not to share capacity fairly.
- Postgres only; there is no in-memory or Redis backend.
- No Next.js adapter yet: the route handler and server action shapes come with identity ID-1.
- Cleanup is probabilistic; a deployment with very little traffic may keep expired rows until the
  next cleanup or a scheduled `pruneRateLimits`.
- Signed requests stop forgery and replay outside the window, not a replay inside it: an endpoint
  whose effect must happen once also deduplicates by a message id (`recordDeliveryOnce`).
- `verifyWebhookSignature` covers HMACs over the raw body. Formats that sign more than the body (a URL and form
  fields, an id and a timestamp joined with the body) or use public-key signatures need the provider's own check.
- The delivery ledger remembers ids for `webhookDeliveries.retentionDays`; a replay older than that is processed
  again, unless `handleWebhook` gets `eventTime` for a provider whose events carry their creation time.
- `sendGuardedRequest` returns the status only: no response body and no redirect following
  (`fetchGuardedPage` reads the body and follows redirects, GET only; `createGuardedFetch` streams any response and
  never follows a redirect). Neither supports an outbound proxy: a request
  that must go through one needs its own client.
- On Cloudflare Workers the guarded requests check the resolved addresses before the request, not inside the socket
  (no DNS pinning; see "Requests to third-party URLs").
- `htmlToReadableText` reads the HTML as served; a page that renders its content with JavaScript has little text
  beyond its title and description.

## Build

`npm run build -w modules/security` runs `tsc -p tsconfig.build.json`. Tests: `npm test` at the
repository root (PGlite, no server needed).
