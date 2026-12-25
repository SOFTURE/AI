# @softure-ai/core

The contract every SOFTURE module stands on. Standard:
[docs/02-module-standard.md](../../docs/02-module-standard.md).

## 1. What it provides

The app configuration (`defineSoftureConfig`), the module contract (`defineModule`), `Result`
with namespaced error codes, an injectable `Clock`, English messages with partial overrides and app-supplied translations,
and `safeError` with `PublicError`. `@softure-ai/core/cli` loads the app's config for the modules' command-line tools.
`@softure-ai/core/og` (server only) is the OG card font loader the modules share (`createOgFontLoader`,
`loadOgFonts`); an app takes it from `@softure-ai/seo/server`, where it is documented.
`@softure-ai/core/tasks` (Node only) is a worker-thread pool for CPU-heavy tasks (`createTaskPool`, `serveTasks`).

## 2. Installation

```bash
npm install @softure-ai/core
```

Node ≥ 22, ESM only. The only runtime dependency is `zod`.

## 3. Configuration

```ts
interface SoftureConfigInput {
  database?: {                       // required once any module has a dbSchema
    url: string;
    handle?: () => DatabaseHandle | Promise<DatabaseHandle>; // the app's own handle, see below
  } | null;
  locale: string;                    // a BCP 47 tag, e.g. "en" or "de-AT"
  timezone: string;                  // IANA zone, e.g. "Europe/Warsaw"
  appOrigin: string;                 // http(s) origin without a path
  landingOrigin?: string;            // the public landing site beside the app (default: appOrigin)
  origins?: {                        // read by resolveAppOrigin, see "Request origins" below
    trustedOrigins?: string[];       // other origins the app is served under (at most 16)
    trustRequestHost?: boolean;      // trust Host for any host (default false)
  };
  platform?: {                       // where the app runs (default { runtime: "node", host: "vps" })
    runtime?: "node" | "workers";    // default: the host's runtime
    host?: "vps" | "cloudflare";
  };
  modules: SoftureModule[];          // a module is enabled by being listed
}
```

```ts
// softure.config.ts
import { defineSoftureConfig } from "@softure-ai/core";
import { registerSoftureConfig } from "@softure-ai/core/next";
import { notes } from "@softure-ai/notes";

const config = defineSoftureConfig({
  database: { url: process.env.DATABASE_URL ?? "" },
  locale: "en",
  timezone: "Europe/Warsaw",
  appOrigin: process.env.APP_ORIGIN ?? "http://localhost:3000",
  modules: [notes({ limit: 10, routes: { list: "/my-notes" }, messages: { en: { list: { title: "My notes" } } } })],
});

registerSoftureConfig(config);
export default config;
```

`landingOrigin` names the public landing site when the app lives on a subdomain beside it (`https://example.com`
next to `https://app.example.com`); `SoftureConfig.landingOrigin` is always filled, with `appOrigin` when the app names
none. Use it for links from the app to its marketing pages, never for the app's own absolute URLs.

`platform` says where the app runs ([docs/07](../../docs/07-runtime-providers.md)): the runtime its server code
uses (`node` or `workers`) and the host that builds, deploys and schedules it (`vps` or `cloudflare`). Supported pairs
are `vps+node` and `cloudflare+workers`; `{ host: "cloudflare" }` alone means Workers. `SoftureConfig.platform` is
always filled. A module runs on the runtimes its manifest lists in `runtimes` (Node only when it lists none).

`defineSoftureConfig` throws `SoftureConfigError` with every problem listed (`issues`): an
unknown locale or zone, an unsupported `platform` pair, a module that does not run on the chosen runtime, an origin with a path, a module listed twice, two modules on one database
schema, a required dependency missing, a dependency outside its version range (also an optional
one, when listed), a dependency cycle, or a module with a `dbSchema` and no `database`.

An empty `database.url` is not one of those problems. `next build`, a Docker builder stage running
`--export-migrations` and other build steps import the config without `DATABASE_URL`, so
`DATABASE_URL ?? ""` defines a valid config there; the first connection (`createDatabase` and
`getSharedDatabase` in `@softure-ai/db`, `softure migrate`, the module CLIs and the health route)
refuses the empty URL and names the setting. No placeholder URL is needed for a build.

`database.handle` is for an app that already has its own database client: every module, the
health route and the package commands then use that one handle instead of opening a second one on
`url` (with `pglite://`, a second instance on the same directory corrupts it). It is a function,
called on first use and never by `defineSoftureConfig`, and it must return the app's process-wide
handle; wrap a client with `createPostgresHandle(pool)` or `createPgliteHandle(client)`. Details and
the alternative (the app builds on the shared handle): `@softure-ai/db` README §3, "One handle per
process".

A command that never connects loads the config inside `withDatabaseOptional(() => import(...))`:
there a missing, `null` or empty `database.url` gives `database: null` instead of a refusal, also when
a module has a `dbSchema`; a real URL is kept and every other check still runs. The flag is scoped to
that one load, and Node keeps a module's first evaluation, so a process loads the config one way.

`getModule(config, id)` finds an enabled module; `sortModulesByDependencies(modules)` returns the
migration order (dependencies first, listed order otherwise).

**Defining a module** (in a module package):

```ts
import { defineModule, resolveMigrationsDir } from "@softure-ai/core";
import { z } from "zod";
import { en } from "./messages/en.js";
import { pl } from "./messages/pl.js";

export const notes = defineModule({
  manifest: {
    id: "notes", version: "0.1.0", dependsOn: { auth: "^0.1.0" }, dbSchema: "notes",
    tables: ["notes"], env: [], switches: ["notes.read_only"], routes: { list: "/notes" },
    mount: [], privacy: { exports: true, deletes: true },
  },
  messages: { en, pl },
  options: z.object({ limit: z.number().int().positive().default(100) }),
  migrations: { dir: resolveMigrationsDir(import.meta.url, "../migrations/") },
  privacy: { exportUserData, deleteUserData },
  health: checkNotesReady, // optional: (context) => Promise<Result<undefined>>
  // switchReader: optional, only for the app's switch provider (section 7)
  // siteUrls: optional, only for the app's site URL provider (section 7)
});
```

- `resolveMigrationsDir(import.meta.url, "../migrations/")` gives the folder's `file:` URL. Do not
  write `new URL("../migrations/", import.meta.url)` in a module: Next.js (Turbopack) treats that
  literal form as an asset import and fails the app's `next build` on a folder, also from
  `node_modules` (measured in identity ID-1).
- The manifest is checked against `moduleManifestSchema` when the package is imported; a
  `dbSchema` needs `migrations`, and each privacy flag needs its function (and only then).
- The returned factory takes the module's options plus two reserved keys: `routes` (new paths
  for known route names) and `messages` (partial copy per locale). It throws
  `SoftureConfigError` naming the module and every invalid field.
- **`module.json`** is the JSON projection of the TS manifest, which is the source of truth at
  runtime. A module's test keeps them equal:
  `expect(JSON.parse(readFileSync("module.json", "utf8"))).toEqual(toModuleJson(notes))`.
- Version ranges in `dependsOn`: `x.y.z`, `^x.y.z`, `~x.y.z`, `*`, each optionally ending in `?`
  (optional dependency). Caret follows npm on `0.x`: `^0.1.0` is `>=0.1.0 <0.2.0`.

### Request origins

Behind a proxy `request.url` names the server's listening address (`http://0.0.0.0:3000`), so a module that builds an
absolute URL for a request (auth's login redirect, agent-ready's documents, mcp-access's OAuth URLs, analytics' channel
redirect) reads the origin from headers, with one rule from core:

```ts
import { getTrustedOrigins, readRequestHost, readRequestOrigin, resolveAppOrigin } from "@softure-ai/core";

readRequestHost(request);                          // first Host value, else the URL's host; lowercased
readRequestHost(request, { forwardedHost: true }); // first X-Forwarded-Host value first
readRequestOrigin(request);                        // X-Forwarded-Proto when http(s), else the URL's scheme; null for a bad host
getTrustedOrigins(config);                         // appOrigin, then origins.trustedOrigins
resolveAppOrigin(config, request);                 // the app origin to build URLs on for this request
```

`resolveAppOrigin` answers, in order:

1. the request's origin read with `X-Forwarded-Host` (a proxy that rewrites `Host` names the public host there), when
   it is one of `getTrustedOrigins(config, extra)`;
2. with `origins.trustRequestHost`, the request's origin read from `Host`, whatever the host: for one image served
   under origins nobody lists (a test stack on another port), behind a proxy that passes `Host` through and refuses
   hosts it does not serve;
3. `appOrigin`.

`X-Forwarded-Host` only ever picks a listed origin: a client can send it through a proxy that keeps it. An app on two
hosts (product on `https://app.example.com`, site on `https://example.com`) lists the second once,
`origins: { trustedOrigins: ["https://example.com"] }`, and every module follows. A response built on the result is
cached per `Host`, `X-Forwarded-Host` and `X-Forwarded-Proto` (`Vary`). `parseOrigin(value)` is the strict origin check
the rule uses: exactly `http(s)://host[:port]`, a trailing `/` allowed.

## 4. Mounting

`@softure-ai/core/next` holds the config registry for server actions and route handlers shipped
in module packages, which cannot import the app's `softure.config.ts`:

- `registerSoftureConfig(config)`: call it in `softure.config.ts`, and import that file from
  `instrumentation.ts` (it runs at server start) and from the root layout (`next build` prerenders
  static pages without running instrumentation);
- `getSoftureConfig()`: read it inside package code; it throws when nothing was registered;
- `clearSoftureConfig()`: for tests.

Confirmed by identity ID-1 (`next-actions-spike`): a server action, a route handler and a server
component page shipped in a package all read the registered config, in `next dev` and in
`next build && next start`, installed as a packed copy or linked from the workspace. The rules for
package-shipped Next code are in docs/02 §8. `createSoftureHandlers` and `softureMiddleware` come
with the first module that mounts routes.

`@softure-ai/core/cli` is how a module's command-line tool (`softure migrate`, `softure-mail`,
`softure-blog`) finds the app's config, so the lookup and its messages live once:

- `takeConfigOption(argv)`: takes `--config <file>` or `--config=<file>` out of the arguments;
- `loadAppConfig({ cwd, configPath, appScript })`: imports the `--config` file, or the first of
  `DEFAULT_CONFIG_FILES` (`softure.config.{ts,mts,js,mjs}`) in `cwd`; when Node cannot import it, the
  problem names `appScript.runner` and the `appScript.packageName` README;
- `findDefaultConfig(cwd)` and `loadConfig(path, appScript, { database })`: the two halves on their own;
- `database: "optional"` (default `"required"`) on both loaders: for a command that never connects
  (`softure-blog check`), the import runs inside `withDatabaseOptional`.

Each returns `{ ok: true, … }` or `{ ok: false, problem }`; the tool prefixes the problem with its name.
Node only: the root entry has no `node:` imports.

## 5. Migrations and tables

None. Core owns no database schema. A module points at its SQL folder with
`migrations: { dir: resolveMigrationsDir(import.meta.url, "../migrations/") }`; `@softure-ai/db`
(FD-4) applies the files.

## 6. Environment variables

None of its own; the app passes values into `defineSoftureConfig`. `readTaskPoolSettings()` of
`@softure-ai/core/tasks` reads `TASK_POOL_WORKERS` (1-4, default the cores but one), `TASK_POOL_TIMEOUT_MS` (1 s to
10 min, default 60 s), `TASK_POOL_IDLE_MS` (1 s to 1 h, default 60 s) and `TASK_POOL_MAX_QUEUED_PER_OWNER` (1-100,
default 10) when the app calls it; another prefix is its second argument. A value out of range is clamped, a malformed
one takes the default.

## 7. Switches

None of its own. Modules declare theirs in `manifest.switches`, each prefixed with the module id
(`notes.read_only`); the `feature-switches` module manages them.

Core holds the **switch-reader contract**, so a module can read a switch without importing the
module that stores them (feature-switches depends on auth, so auth could not import it back):

```ts
import { readSwitch } from "@softure-ai/core";

const reading = await readSwitch(ctx, "notes.read_only");
const isReadOnly = reading.kind === "value" ? reading.isEnabled : getNotesOptions(ctx.config).readOnly;
```

- `readSwitch(ctx, name)` asks the enabled module that passed `switchReader` to `defineModule`
  and returns `SwitchReading`: `{ kind: "value", isEnabled }`, or `{ kind: "undeclared" }` when no
  module provides a reader or the app did not define that switch there. On `undeclared` the module
  uses its own default.
- A `SwitchReader` is `(context, name) => Promise<SwitchReading>`. It resolves read failures itself
  (a fail mode) and never throws for an unknown name. `@softure-ai/feature-switches` is the provider.
- `defineSoftureConfig` refuses two enabled modules that provide a reader; `findSwitchReader(config)`
  returns the one there is, or `null`.
- `readSwitch` caches nothing: each call is one read by the provider. Ask once per request.

Core also holds the **site-URL contract**, so a module can declare the absolute URLs of its pages
(canonical, Open Graph, JSON-LD, feeds) by the app's canonical rule without importing the module that
owns it (`@softure-ai/seo` is optional for the blog, and a bundler resolves every `import()`):

```ts
import { getSiteUrls } from "@softure-ai/core";

const urls = getSiteUrls(config);
urls.getCanonicalUrl("/notes/first"); // a page: the provider's host and trailing-slash rule
`${urls.origin}/notes/feed.xml`;      // a file: on the site's origin as it is
```

- `getSiteUrls(config)` asks the enabled module that passed `siteUrls` to `defineModule` (a
  `SiteUrlProvider`, `(config) => SiteUrls`); `@softure-ai/seo` is the provider. Without one, `origin`
  is `appOrigin` and `getCanonicalUrl(path)` appends the path to it unchanged.
- `getCanonicalUrl` takes a path starting with a single `/` and throws for anything else.
- `defineSoftureConfig` refuses two enabled modules that provide site URLs; `findSiteUrlProvider(config)`
  returns the one there is, or `null`.

## 8. Appearance

None. Tokens, slots and styles live in `@softure-ai/ui`.

## 9. Copy

- English is the only built-in language: every module ships one complete `en` dictionary, and
  `DEFAULT_LOCALE` is `"en"`. `Locale` is any BCP 47 tag; `isLocale(value)` says whether a value is a
  well-formed one, and `defineSoftureConfig` refuses a `locale` that is not.
- `Dictionaries<T>` is a complete `en` plus any other locales; `MessageOverrides<T>` partial dictionaries keyed
  by locale. `mergeMessages(defaults, overrides)` returns `en` and every locale the defaults or the overrides
  name; a locale without its own defaults is built on `en`. Unknown keys and a string in place of a group are
  ignored.
- `selectMessages(dictionaries, locale)` picks the exact locale, then its language (`de-AT` reads `de`), then
  `en`. `pickLocalizedText(text, locale, fallback?)` does the same for an app's `LocalizedText`
  (`{ en: "Monthly", de: "Monatlich" }`).
- **Another language is the app's own translation.** The app sets `locale` and passes its dictionary as the
  overrides for that locale, per module; a key it leaves out reads English:

  ```ts
  defineSoftureConfig({
    locale: "de",
    // ...
    modules: [auth({ messages: { de: authDe } })], // authDe: DeepPartial<AuthMessages>, kept in the app
  });
  ```

  The ui and charts components take the same translation through their `messages` prop (or the ui provider).
- `formatMessage("{count} of {total}", { count, total })` fills placeholders; a missing value
  stays visible as `{name}`.
- `selectPlural(locale, count, { one, few, many, other })` uses `Intl.PluralRules`, built once per
  locale and reused. `locale` is any BCP 47 tag; a category the forms leave out falls back to `other`.
- `getMessage(dictionary, "errors.unexpected")` reads a dotted path.
- Core's own keys (`coreMessages`): `errors.database_failed`, `errors.unexpected`, the copy for
  the `core.database_failed` and `core.unexpected` codes, and `errors.http_*` for the codes of `requestJson`, `requestBytes` and `requestText`.

**Errors as values.** `Result<T, E>` is `{ ok: true, value } | { ok: false, error }`, built with
`ok(value)` / `ok()` and `err("module.code")`. Codes are namespaced by module id
(`` `${string}.${string}` ``); the UI translates them through messages.
`safeError(error)` turns a caught error into `core.database_failed` (a Drizzle `Failed query:` or a
bare SQL statement) or `core.unexpected`, so no SQL or parameter reaches a caller.
`errorLogLabel(error)` gives a log line with the error class and SQLSTATE only, never the text.

A message written for the user on purpose ("This plan has ended; pick another one.") travels as a
`PublicError`: `getPublicMessage(error)` returns its message, and `null` for every other error, so the
pass-through is one line and nothing else slips out:

```ts
import { getPublicMessage, PublicError, safeError } from "@softure-ai/core";

// domain code
if (plan.endedAt !== null) throw new PublicError("This plan has ended; pick another one.");

// where the error is caught (an MCP tool, an action)
} catch (error) {
  return { text: getPublicMessage(error) ?? t(safeError(error).error) };
}
```

`isPublicError` recognises one from another copy of core too (a registry symbol, not `instanceof`).
`safeError` itself still answers `core.unexpected` for it, since callers switch on its two codes.

**External JSON APIs.** `requestJson({ url, method?, body? | form?, idempotencyKey?, fetch?, headers?, timeoutMs?, schema?, errorSchema?, readHeaders?, clock? })`
calls a third-party JSON API (a GET by default) and returns `Ok<value>` or an `HttpJsonFailure` (`{ ok: false, error, status }`). It sets the details a hand-written
helper tends to miss:

- a timeout, `AbortSignal.timeout(timeoutMs)` (default 10 000 ms), body included;
- `redirect: "manual"`, so a key in a header or the URL never follows a redirect to another host;
- `Accept: application/json` unless `headers` sets its own;
- every failure is a code plus the status (`null` when no response arrived), never the URL, a header or the caught
  error's text (some APIs put the key in the URL, and a fetch error can quote it).

| Code | When |
|---|---|
| `core.http_unreachable` | network error, timeout, a body that breaks off |
| `core.http_refused` | 3xx, an opaque redirect, 401, 403 |
| `core.http_conflict` | 409, 412 (a stale version or sha: re-read, then retry) |
| `core.http_rate_limited` | 429 |
| `core.http_unavailable` | 5xx |
| `core.http_unexpected_answer` | any other non-2xx status, a body that is not JSON or fails the schema |

Without `schema` the value is `unknown`, to be narrowed at the boundary; with a zod schema it is the schema's
output. `fetch` defaults to the global one; tests pass a fake. `toQueryString(record)` builds the query part
(without `?`) from strings, numbers and booleans, leaving out `null` and `undefined`:

```ts
import { err, requestJson, toQueryString } from "@softure-ai/core";
import { z } from "zod";

const rateSchema = z.object({ rates: z.array(z.object({ mid: z.number() })) });

const result = await requestJson({
  url: `https://api.example.com/rates?${toQueryString({ currency, date, page: undefined })}`,
  headers: { Authorization: `Bearer ${env.RATES_API_KEY}` },
  timeoutMs: 5_000,
  schema: rateSchema,
});
if (!result.ok) {
  return err(result.error === "core.http_rate_limited" ? "rates.busy" : "rates.unavailable"); // the app's own codes
}
```

Writes take `method: "POST" | "PUT" | "PATCH" | "DELETE"` and a `body`, sent as JSON with
`Content-Type: application/json` unless `headers` sets its own; a value JSON cannot represent (a cycle, a BigInt)
throws before anything is sent. `idempotencyKey` is sent as `Idempotency-Key`. A write answered with an empty body
(a 204, or a 200 with nothing) is `ok(undefined)`, schema or not, so a write's value is `T | undefined`; a non-empty
answer still goes through the schema. A GET carries no body, and an empty answer to it stays an unexpected answer.

**Form bodies.** A write to an API that answers JSON but takes a form (an OAuth token endpoint, Stripe, a file upload)
passes `form` instead of `body`; the two exclude each other. A `URLSearchParams` is sent as
`application/x-www-form-urlencoded` (a `Content-Type` in `headers` wins). A `FormData`, with `Blob` or `File` parts, is
sent as `multipart/form-data` with the boundary `fetch` adds; a `Content-Type` in `headers` is dropped, since it could
not carry the boundary. The answer is read like any write's, and the timeout covers the upload. A `FormData`,
`URLSearchParams`, `Blob`, binary buffer or stream passed as `body` throws a `TypeError` before anything is sent, since
JSON would turn it into `{}`.

```ts
const form = new FormData();
form.append("purpose", "invoice");
form.append("file", new Blob([pdfBytes], { type: "application/pdf" }), "invoice-7.pdf");

const uploaded = await requestJson({
  url: "https://api.example.com/v1/files",
  method: "POST",
  form,
  headers: { Authorization: `Bearer ${env.FILES_API_KEY}` },
  timeoutMs: 30_000,
  schema: z.object({ id: z.string() }),
});
```

**Response headers.** A failure with `core.http_rate_limited` (429) or `core.http_unavailable` (5xx) always carries
`retryAfterSeconds`: the `Retry-After` header as seconds (delay-seconds, or an HTTP date measured against `clock`,
default `systemClock`, rounded up), between 0 and 86 400, or `null` when the header is missing or malformed. It goes
straight into `retryJobLater` of `@softure-ai/jobs`. Narrowing on `error` types it; other failures do not carry it.

Any other header is read only when named in `readHeaders` (any letter case; an explicit allow-list, so nothing secret
leaves by accident). The value then becomes `{ body, headers }`, with each requested name as a key and `null` for a
header the answer lacks; a failure that had a response carries the same `headers`. Without `readHeaders` the value is
the body, as before. A name that is not a valid header name throws a `RangeError` before anything is sent.
`parseLinkHeader(value)` reads a `Link` header (RFC 8288) into `{ next?, prev?, first?, last? }`, the URLs as
written (`previous` counts as `prev`; the first link of a relation wins; `null` or garbage gives `{}`):

```ts
import { parseLinkHeader, requestJson } from "@softure-ai/core";

const page = await requestJson({
  url,
  headers: { Authorization: `Bearer ${env.REPORTS_API_KEY}` },
  schema: z.array(rowSchema),
  readHeaders: ["link", "x-ratelimit-remaining"],
});
if (!page.ok) {
  if (page.error === "core.http_rate_limited") return retryJobLater("app.reports_busy", page.retryAfterSeconds ?? 60);
  return page;
}
const { next } = parseLinkHeader(page.value.headers.link);
// page.value.body: the rows; next: the URL of the next page, or undefined on the last one
```

```ts
const saved = await requestJson({
  url: `https://api.example.com/tasks/${task.id}`,
  method: "PUT",
  body: { title: task.title, version: task.version },
  headers: { Authorization: `Bearer ${env.TASKS_API_KEY}` },
  schema: z.object({ version: z.number() }),
});
if (!saved.ok && saved.error === "core.http_conflict") {
  // someone else changed the task: read it again and retry the write
}
```

The body of an error answer is cancelled unread, unless the call passes `errorSchema`: then every failure carries
`errorBody`, the schema's output for a 4xx, 429 or 5xx whose body is JSON that passes it, and `null` otherwise (an
empty, non-JSON or invalid body, a redirect, no response, a body that broke off or timed out, a 2xx that failed
`schema`). Only what the schema names leaves; its issues never do. The read is bounded by `timeoutMs`. A call without
`errorSchema` keeps `HttpJsonFailure` and no `errorBody`.

```ts
const token = await requestJson({
  url: provider.tokenUrl,
  method: "POST",
  form: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken }),
  schema: z.object({ access_token: z.string() }),
  errorSchema: z.object({ error: z.string() }), // RFC 6749 §5.2
});
if (!token.ok && token.errorBody?.error === "invalid_grant") {
  // the grant expired or was revoked: ask the user to reconnect
}
```

**External files.** `requestBytes({ url, method?, body?, accept?, maxBytes?, idempotencyKey?, fetch?, headers?, timeoutMs?, readHeaders?, clock? })`
downloads a binary body (a PDF, an image) with the same timeout, redirect and status rules and the same codes as
`requestJson`, and answers `Ok<{ bytes: Uint8Array, contentType: string | null }>`. `accept` sets `Accept` (default
`*/*`); a JSON `body` goes with a write only. The body is read in chunks under `maxBytes` (default 25 MiB,
`DEFAULT_MAX_BYTES`): a `Content-Length` above it, or a body that grows past it, is `core.http_too_large` (with the
status) and the rest is not read. `readHeaders` works as in `requestJson`: the value gains `headers` (each requested
name, `null` when the answer lacks it), and a failure that had a response (a refused or failed status,
`core.http_too_large`, a body that broke off) carries the same `headers`, so a 403 that is a rate limit can be told
apart from a lost permission.

```ts
const pdf = await requestBytes({ url: invoicePdfUrl, headers: { authorization: `Bearer ${key}` }, accept: "application/pdf" });
if (!pdf.ok) return pdf;
await saveFile(pdf.value.bytes, pdf.value.contentType);

const asset = await requestBytes({ url: assetUrl, headers: { authorization: `Bearer ${token}` }, readHeaders: ["etag", "x-ratelimit-remaining", "x-ratelimit-reset"] });
if (!asset.ok && asset.status === 403 && asset.headers?.["x-ratelimit-remaining"] === "0") {
  // rate limited, not forbidden: retry after x-ratelimit-reset
}
```

**Text pages.** `requestText({ url, accept?, maxBytes?, followRedirects?, notFoundAsNull?, fetch?, headers?, timeoutMs?, readHeaders?, clock? })`
reads a text body (an HTML page, a CSV export) with the same timeout, status rules, `Retry-After` parsing, size cap and
codes as `requestBytes`, and answers `Ok<{ text, url, status, contentType }>`. The body is decoded with the `charset` of
`Content-Type` (UTF-8 when it has none or an unknown one). `accept` sets `Accept` (default HTML first). Redirects are
refused (`core.http_refused`) unless `followRedirects: true`, which follows them and answers the final `url`; use it
for public pages only, since the headers follow the redirect. With `notFoundAsNull: true`, 404 and 410 answer
`ok(null)` instead of `core.http_unexpected_answer`. `readHeaders` adds `headers` as in `requestBytes`; `ok(null)` stays
`null`.

```ts
const page = await requestText({ url: listingUrl, followRedirects: true, notFoundAsNull: true });
if (!page.ok) return page; // core.http_rate_limited carries retryAfterSeconds, like a JSON call
if (page.value === null) return ok(null); // the listing is gone
const id = /window\.__ID__ = "([^"]+)"/.exec(page.value.text)?.[1];
```

**Time.** Server code receives a `Clock` (`ModuleContext.clock`) instead of calling `new Date()`.
`systemClock` is the real one; `createTestClock(start)` has `advance(ms)` and `set(date)`.
A whole test run can also move to another day without code changes: `TEST_TODAY=YYYY-MM-DD` with the
`@softure-ai/testing/vitest-setup` setup file shifts the global `Date` (and so `systemClock`) to that
day while time keeps running ([`@softure-ai/testing`](../testing/README.md)). The same setup file pins
the tests to a zone with a negative offset, so a date computed without an explicit zone fails there.

**Calendar days.** "Today" is a day in a zone, never in the process zone: on a server in UTC an evening
in New York is already tomorrow. `toCalendarDay(instant, timeZone)` returns the `YYYY-MM-DD` day of an
instant in an IANA zone, and `getCalendarDay(clock, timeZone)` today's day from a `Clock`; pass the
app's `timezone` from the config. Both throw a `RangeError` for an invalid date or an unknown zone.

```ts
getCalendarDay(context.clock, config.timezone); // "2026-10-08"
```

**Day arithmetic.** Work on the `YYYY-MM-DD` strings themselves, never on `Date`s at local midnight: a day
is a calendar day, whatever DST makes of its hours. Every function throws a `RangeError` for a malformed day
or a fractional count.

| Function | Semantics |
| --- | --- |
| `isCalendarDay(value)` | A real day written `YYYY-MM-DD` (`2026-02-29` and `2026-1-1` are not). |
| `addCalendarDays(day, days)` | `day` moved by whole days, negative goes back. |
| `addCalendarMonths(day, months, { endOfMonth })` | `"clamp"` (default): a day the month lacks becomes its last day, Jan 31 + 1 = Feb 28/29. `"overflow"`: it runs on, Jan 31 + 1 = Mar 3 (2026). |
| `calendarDaysBetween(from, to)` | `to - from` in days; negative when `to` comes first. |
| `wholeMonthsBetween(from, to)` | The most months `n` with `addCalendarMonths(from, n)` (clamped) not after `to`: Jan 31 to Feb 28 is 1. Swapping the days turns the sign. |

`calendarDaySchema` is `isCalendarDay` as a zod schema, for tool and form inputs that take a day.

**Calendar periods.** A `CalendarPeriod` is `{ from, to }`, two calendar days with **both ends included**:
one day is `{ from: d, to: d }`. `calendarPeriodSchema` parses one from input and refuses `to` before `from`
with the message `must not come before from` on the path `["to"]`, so a form shows it next to the end field;
a malformed day gets only its own `calendarDaySchema` issue.

| Function | Semantics |
| --- | --- |
| `isDayInPeriod(day, period)` | `day` lies in `period`, either end included. |
| `doPeriodsOverlap(a, b)` | The periods share at least one day: `12-01..12-31` and `12-31..01-05` overlap, `12-01..12-31` and `01-01..01-31` do not. |
| `countPeriodDays(period)` | Days in the period, both ends counted: 1 for a single day, 31 for December. |

They throw a `RangeError` for a malformed day or a period that ends before it starts.

```ts
const input = z.object({ stay: calendarPeriodSchema }).parse(body);
countPeriodDays(input.stay); // 7
```

**Local date-times.** A `LocalDateTime` is `YYYY-MM-DDTHH:mm` with no time zone: a time that is local at a
place, such as a departure or a booking slot, read the same whatever the server's zone. The day part must be a
real calendar day (`2026-02-30T10:00` is refused), the hour 00-23 and the minute 00-59; no seconds, no offset.
It is a branded string, so only `localDateTimeSchema` (input) or `isLocalDateTime(value)` (a guard) make one,
and it sorts as text in time order. `getLocalDay(value)` returns its `YYYY-MM-DD` day.

```ts
const departure = localDateTimeSchema.parse("2026-12-01T06:45"); // LocalDateTime
isDayInPeriod(getLocalDay(departure), trip); // true when the departure falls on a day of the trip
```

**Back to instants.** An external API that takes a range of instants (a calendar API's `timeMin`/`timeMax` in
RFC 3339) needs the instant a day, or a local date-time, starts in a zone. These helpers use the runtime's `Intl`
data and handle DST: a time a change repeats gives its first occurrence, a time a change skips gives the instant
the same distance after it (02:30 on a day that jumps from 02:00 to 03:00 gives 03:30).

| Function | Semantics |
| --- | --- |
| `getDayStartInstant(day, timeZone)` | The first instant of `day` in the zone (its midnight). A skipped midnight gives the instant after the change. The inverse of `toCalendarDay`. |
| `getLocalDateTimeInstant(value, timeZone)` | The instant a clock in the zone shows the `LocalDateTime`. |
| `getWallClock(instant, timeZone)` | The `WallClock` (`{ year, month, day, hour, minute }`, month from 1) of an instant in the zone. |
| `getZonedInstant(wallClock, timeZone)` | The instant a clock in the zone shows `wallClock`. |
| `isTimeZone(timeZone)` | An IANA zone the runtime knows (`Europe/Warsaw`, `UTC`); `""` is not one. |

They return `Date`s and throw a `RangeError` that names the function for a malformed day or date-time, an invalid
date or an unknown zone.

```ts
const day = getCalendarDay(context.clock, config.timezone);
const timeMin = getDayStartInstant(day, config.timezone).toISOString();
const timeMax = getDayStartInstant(addCalendarDays(day, 7), config.timezone).toISOString();
```

**Display.** One way to show days, money and percentages in every module and app, in `config.locale`:

```ts
formatCalendarDay("2026-10-04", "en"); // "October 4, 2026"; "medium": "Oct 4, 2026"; "numeric": "10/04/2026"
formatCalendarDay(toCalendarDay(instant, config.timezone), config.locale); // an instant's day in the app's zone
formatMoney(123456, "PLN", "en"); // "PLN 1,234.56"; thousands always grouped, also where a locale would not
formatMoney(-123456, "PLN", "en", { rounded: true, signed: true }); // "-PLN 1,235"; { compact: true }: "PLN 1.2K"
formatPercent(1250, "en"); // "12.5%" (basis points, at most two fraction digits)
formatPercent(-50, "en", { signed: true, tight: true }); // "-0.5%"; 1250 signed: "+12.5%"
formatPercent(1900, "en", { fractionDigits: 2 }); // "19.00%"; 300 at one digit, signed: "+3.0%"
formatCalendarMonth("2026-10", "en"); // "October 2026"; "roman": "X 2026"
formatDuration(38); // "3 years and 2 months" (whole months, as wholeMonthsBetween returns them)
```

Every formatter takes any BCP 47 locale tag (an invalid tag throws `Intl`'s `RangeError`), and
writes it as `Intl` does. A day is formatted at UTC midnight in UTC, so no zone moves it. `formatMoney` takes the amount in the currency's minor unit, read from the pinned ISO 4217
table `CURRENCY_MINOR_UNIT_DIGITS` (a code outside it gets `Intl`'s digits), and always groups thousands.
Zero never carries a sign: a negative zero (`Math.round(-0.4)`) or an amount that rounds to zero shows as `PLN 0.00`,
and a percentage that rounds to zero as `0%`. `signed` puts a `+` before a positive amount or percentage; the minus is
the one `Intl` writes (a hyphen-minus in en). `tight` drops any space a locale's pattern puts before `%`.
`fractionDigits` fixes the number of fraction digits (an integer from 0 to 20) so a column reads equally precise; a
value that rounds to zero at that precision is still unsigned (`0.0%`).

`formatCalendarMonth(month, locale, style)` takes `YYYY-MM` (`isCalendarMonth`) or a `YYYY-MM-DD` day. `long` is the
month as written alone, `roman` the month in Roman numerals for compact tables.

`formatDuration(months, { locale, messages })` writes years and months; a part that is zero is left out, and zero
itself is "0 months". Its only built-in words are English (`DEFAULT_DURATION_MESSAGES`). An app that shows another
language passes its own `DurationMessages` and the locale whose plural rules pick among them; a locale alone keeps the
English words:

```ts
const durationDe: DurationMessages = {
  years: { one: "{count} Jahr", other: "{count} Jahre" },
  months: { one: "{count} Monat", other: "{count} Monate" },
  both: "{years} und {months}",
};
formatDuration(13, { locale: "de", messages: durationDe }); // "1 Jahr und 1 Monat"
```

Give every plural category the locale uses (`Intl.PluralRules`: `one`, `few`, `many`, `other`, ...); a missing one
falls back to `other`.

**Memoization.** `memoizeByContent(fn, { max })` caches a pure function of plain data by the content of its arguments:
two equal objects built apart (key order aside) hit the same entry. The least recently used entry goes beyond `max`;
nothing expires by time, and `clear()` empties the cache. Arguments may hold primitives, arrays, `Date`s and plain
objects; anything else (a function, a `Map`, a class instance, a cycle) throws a `TypeError`. A promise that rejects
is dropped, so the next call tries again.

```ts
const getProjection = memoizeByContent((input: ProjectionInput) => simulate(input), { max: 100 });
```

**Content hash.** `contentHash(value)` is the SHA-256 (64 hex digits) of the same canonical form: one name for one
content, so the request process, a worker and a table can address the same state. It accepts what `memoizeByContent`
accepts and throws the same `TypeError` on anything else. It runs everywhere the root entry runs (no Node import);
the hash equals `createHash("sha256")` over the canonical string, so keys an app computed that way stay valid.

**State cache.** `createStateCache({ maxStates, maxResultsPerState, store?, onStoreError? })` caches results by a
*state* the app names (for example `contentHash([ownerId, day, input])`) and, within it, by *part*. The key is the whole
invalidation: a write changes the input, so the old state is never asked for again and nothing is purged.

- `cache.getParts(state, { ledger: () => buildLedger(input), forecast: () => buildForecast(input) })` returns
  `{ ledger, forecast }`, computing only the parts the state lacks; `cache.getPart(state, name, compute)` takes one.
- A part is a promise from the moment it is asked for: concurrent requests share one computation, and a rejection is
  dropped, so the next request tries again.
- The least recently used state goes beyond `maxStates`, the least recently used part of a state beyond
  `maxResultsPerState` (one visitor trying variants cannot grow a state without bound). `clear()` empties memory.
- `state` is a key or `{ key, owner?, day? }`: two owners never share an entry, and the store receives the address
  to file and prune rows by.
- A second level: `{ read(state, parts), write(state, entries) }`, one call per request each way. `read` answers a
  map; a part absent from it is a miss, a present `null` is a hit. `write` gets the parts the request computed. Install
  it once per process with `setStateCacheStore(store)` (in `instrumentation.ts` for a Next app): it is kept on
  `globalThis`, so every route sees it even when the server hands routes their own copy of a module. The `store`
  option overrides it, `store: null` turns it off. A failed store call never fails a request: a failed read counts
  as misses, a failed write keeps the memory entries, and both go to `onStoreError` (default `console.error`).

```ts
const overview = createStateCache({ maxStates: 50, maxResultsPerState: 20 });
const state = { key: contentHash([ownerId, day, input]), owner: ownerId, day };
const { totals } = await overview.getParts(state, { totals: () => computeTotals(input) });
```

What stays in the app: the names of the parts, what a state's input is, and which readers exist.

**Folding text for search.** `foldText(text)` lowers case and drops accents (NFKD, plus the letters it leaves whole:
l, o and d with stroke, sharp s → `ss`, the ae and oe ligatures), keeping every other character; `foldWords(text)` also turns
everything but letters and digits into single spaces and trims. Use them to match a typed query against written text
("zurich" finds "Zürich", "ete" finds "ÉTÉ") and to fill a stored search column: the result is the same on
every runtime, unlike Postgres `unaccent`.

```ts
const matches = foldWords(title).includes(foldWords(query));
```

**Task pool** (`@softure-ai/core/tasks`, Node only). A CPU-heavy computation on the request thread stops every page,
static file and health check behind it. `createTaskPool` runs such tasks on a few `worker_threads`, so the request
thread only waits for a message. The app owns the task registry; the worker script serves it, and `workerScript: null`
runs the same functions in-process (development, unit tests, CLIs):

```ts
// src/lib/engine-tasks.ts: plain data in, plain data out; no database client in its import graph.
export const engineTasks = { "plan.build": buildPlan, "plan.compare": comparePlans };

// scripts/engine-worker.ts, bundled to dist/engine-worker.js
import { serveTasks } from "@softure-ai/core/tasks";
serveTasks(engineTasks);

// src/lib/engine-pool.ts
import { createTaskPool, readTaskPoolSettings } from "@softure-ai/core/tasks";
const settings = readTaskPoolSettings();
export const enginePool = process.env.NODE_ENV === "production"
  ? createTaskPool<typeof engineTasks>({ workerScript: new URL("../../dist/engine-worker.js", import.meta.url), ...settings })
  : createTaskPool({ workerScript: null, tasks: engineTasks, ...settings });

// stateKey names what the task builds (for example a hash of its input); equal keys reuse a warm worker.
const answer = await enginePool.runForState(accountId, stateKey, "plan.build", input);
if (!answer.ok) return answer; // core.task_queue_full | core.task_timeout | core.task_worker_exited | core.task_pool_closed
```

The pool's rules:

- **Fairness per owner.** Every task names its owner (an account). One owner runs on all workers but one (a pool of
  one worker still serves it), and owners served longer ago go first. An owner queues at most `maxQueuedPerOwner`
  tasks (default 10); past that the call answers `core.task_queue_full` and nothing is computed.
- **State affinity.** `runForState` names the state a task builds or reads. A worker is taken to hold the last
  `statesPerWorker` states it served (default 4); among the tasks fairness allows, a free worker takes one whose state
  it holds. One state never runs on two workers at once: the second task waits, and other owners pass meanwhile.
- **Timeout.** A task running past `timeoutMs` answers `core.task_timeout` and its worker is terminated; the next task
  gets a new one. It never answers late. In-process a synchronous task cannot be stopped: the caller still gets the
  timeout on time and the late result is dropped.
- **Idle.** A worker idle for `idleMs` is stopped, so an idle app gives the memory back. Idle workers do not keep the
  process alive.
- **Errors.** A task that throws is a bug: the call rejects with a `TaskError` (`task`, `errorName`, the worker's stack)
  and the worker stays; in-process the original error propagates. A worker that dies mid-task answers
  `core.task_worker_exited` and is replaced. `close()` answers `core.task_pool_closed` to everything waiting.
- **Observability.** `traceTask(spanName, run)` wraps each call in the caller's context; the span is
  `<spanPrefix>.<task>` (prefix `task` by default) and `run(record)` records `task.queue_ms`, `task.warm` and
  `task.outcome` (`ok`, `error`, `queue_full`, `timeout`, `worker_exited`, `pool_closed`). The owner is never recorded.
  With `@softure-ai/observability`: `traceTask: (name, run) => traceStage(name, () => run((a) => trace.getActiveSpan()?.setAttributes(a)))`.

Arguments and values cross the thread by structured clone: plain data, `Date`, `Map`, typed arrays; no functions or
class instances. A fairness test needs no worker: the in-process pool runs the same scheduler.

## 10. Hooks

`ModuleContext` is what every server function of a module receives: `{ db, clock, config }`
(`db` is typed by `@softure-ai/db`). Request scope (cookies, headers) stays in `next/`.

`health` (optional) is the module's readiness probe, a `HealthCheck`:
`(context: ModuleContext) => Promise<Result<undefined>>`. `GET /api/health` of `@softure-ai/ops`
runs it for every enabled module that has one; `ok()` is healthy, an `Err` or a throw is not.
Keep it to one cheap query.

## 11. GDPR

Core collects nothing. It defines the contributor contract a module implements:
`exportUserData(context, userId)` returning `Result<unknown>` and
`deleteUserData(context, userId)` returning `Result<undefined>`, present exactly when the
manifest's `privacy.exports` / `privacy.deletes` flag is true. The `privacy` module runs them.

## 12. Limitations

- The registry in `next/` is provisional until ID-1.
- Versions are plain `x.y.z`; pre-release versions and range forms beyond `^`, `~`, exact and `*`
  are rejected.
- Route maps mix mounted paths and redirect targets, so two modules may share a path; mount
  collisions are left to `softure doctor`.
- Formatting covers days, money and percentages; times of day and other numbers use `Intl` with `config.locale` and
  `config.timezone`.
